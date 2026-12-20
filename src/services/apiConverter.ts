import { File } from 'expo-file-system';

import { getExtension, mimeFor } from './formats';
import { baseName, toStoredFile, uniqueFile, type StoredFile } from './storage';

export type RemoteTarget = 'pdf' | 'docx' | 'txt' | 'png';

export type RemoteStatus = 'uploading' | 'converting' | 'saving' | 'done';

const REQUEST_TIMEOUT_MS = 180_000;

export function getApiUrl(): string | null {
  const url = process.env.EXPO_PUBLIC_API_URL;
  return url ? url.replace(/\/+$/, '') : null;
}

function requireApiUrl(): string {
  const url = getApiUrl();
  if (!url) {
    throw new Error('EXPO_PUBLIC_API_URL is not set. Add it to your .env file and restart Expo.');
  }
  return url;
}

export async function checkHealth(): Promise<boolean> {
  const url = getApiUrl();
  if (!url) return false;
  try {
    const res = await fetch(`${url}/health`);
    return res.ok;
  } catch {
    return false;
  }
}

function filenameFromHeaders(headers: Headers, fallback: string): string {
  const disposition = headers.get('content-disposition') ?? '';
  const star = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  if (star?.[1]) return decodeURIComponent(star[1]);
  const plain = /filename="?([^";]+)"?/i.exec(disposition);
  return plain?.[1] ?? fallback;
}

async function readError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { detail?: unknown };
    if (typeof body.detail === 'string') return body.detail;
  } catch {
    // fall through
  }
  return `Server responded with ${res.status}`;
}

/**
 * Uploads a file to `EXPO_PUBLIC_API_URL/convert` and writes the returned binary
 * straight into `documentDirectory/output/`.
 */
export async function convertRemote(
  source: StoredFile,
  target: RemoteTarget,
  onStatus?: (status: RemoteStatus) => void,
): Promise<StoredFile> {
  const apiUrl = requireApiUrl();

  const form = new FormData();
  // React Native's FormData streams a local file when given { uri, name, type }.
  form.append('file', {
    uri: source.uri,
    name: source.name,
    type: mimeFor(source.format),
  } as unknown as Blob);
  form.append('target_format', target);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    onStatus?.('uploading');
    const res = await fetch(`${apiUrl}/convert`, {
      method: 'POST',
      body: form,
      headers: { Accept: '*/*' },
      signal: controller.signal,
    });
    onStatus?.('converting');

    if (!res.ok) throw new Error(await readError(res));

    const buffer = await res.arrayBuffer();
    onStatus?.('saving');

    let name = filenameFromHeaders(res.headers, `${baseName(source.name)}.${target}`);
    if (getExtension(name) !== target) name = `${baseName(name)}.${target}`;

    const destination = uniqueFile('output', name);
    destination.create();
    await destination.write(new Uint8Array(buffer));

    onStatus?.('done');
    return toStoredFile(new File(destination.uri));
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Conversion timed out. Please try again.');
    }
    if (error instanceof TypeError) {
      throw new Error(`Could not reach the conversion server at ${apiUrl}.`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
