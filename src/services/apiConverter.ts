import { fetch as expoFetch } from 'expo/fetch';
import { File, Paths } from 'expo-file-system';

import { getExtension, mimeFor } from './formats';
import { toStoredFile, uniqueFile, type StoredFile } from './storage';

export type RemoteStatus = 'uploading' | 'converting' | 'saving' | 'done';

const REQUEST_TIMEOUT_MS = 240_000;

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

export type HealthResult =
  | { state: 'unset' }
  | { state: 'online'; latencyMs: number; libreoffice: boolean }
  | { state: 'offline'; latencyMs: number | null; error: string };

/** Pings `/health` and measures the round-trip time. */
export async function pingServer(timeoutMs = 8000): Promise<HealthResult> {
  const url = getApiUrl();
  if (!url) return { state: 'unset' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const res = await fetch(`${url}/health`, { signal: controller.signal, headers: { 'Cache-Control': 'no-cache' } });
    const latencyMs = Date.now() - started;
    if (!res.ok) return { state: 'offline', latencyMs, error: `Server responded with HTTP ${res.status}` };
    const body = (await res.json().catch(() => ({}))) as { libreoffice?: boolean };
    return { state: 'online', latencyMs, libreoffice: Boolean(body.libreoffice) };
  } catch (error) {
    const aborted = controller.signal.aborted;
    return {
      state: 'offline',
      latencyMs: null,
      error: aborted ? `No response within ${timeoutMs / 1000}s` : error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkHealth(): Promise<boolean> {
  return (await pingServer()).state === 'online';
}

function filenameFromHeaders(headers: Headers, fallback: string): string {
  const disposition = headers.get('content-disposition') ?? '';
  const star = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  if (star?.[1]) return decodeURIComponent(star[1]);
  const plain = /filename="?([^";]+)"?/i.exec(disposition);
  return plain?.[1] ?? fallback;
}

type Part = { field: string; name: string; type: string; bytes: Uint8Array };

/**
 * Builds a multipart/form-data body by hand. This avoids differences between
 * React Native's FormData and Expo's WinterCG fetch (which rejects `{ uri }` parts).
 */
function buildMultipart(fields: Record<string, string>, parts: Part[]): { body: Uint8Array; contentType: string } {
  const boundary = `----PolyFile${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];

  for (const [key, value] of Object.entries(fields)) {
    chunks.push(encoder.encode(`--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`));
  }
  for (const part of parts) {
    const safeName = part.name.replace(/["\r\n]/g, '_');
    chunks.push(
      encoder.encode(
        `--${boundary}\r\nContent-Disposition: form-data; name="${part.field}"; filename="${safeName}"\r\n` +
          `Content-Type: ${part.type}\r\n\r\n`,
      ),
    );
    chunks.push(part.bytes);
    chunks.push(encoder.encode('\r\n'));
  }
  chunks.push(encoder.encode(`--${boundary}--\r\n`));

  const body = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
  let offset = 0;
  for (const c of chunks) {
    body.set(c, offset);
    offset += c.length;
  }
  return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}

async function readError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { detail?: unknown };
    if (typeof body.detail === 'string') return body.detail;
    if (Array.isArray(body.detail)) return 'The server rejected the request (missing or invalid options).';
  } catch {
    // fall through
  }
  if (res.status === 413) return 'That file is too large for the server.';
  if (res.status === 503) return 'The server is missing a component needed for this tool.';
  return `Server responded with ${res.status}.`;
}

export type RemoteRequest = {
  /** Endpoint path, e.g. "/convert" or "/pdf/merge". */
  path: string;
  files: StoredFile[];
  /** Multipart field for the files: "file" for one, "files" for several. */
  fileField: 'file' | 'files';
  fields?: Record<string, string>;
  /** Used when the server sends no filename. */
  fallbackName: string;
  onStatus?: (status: RemoteStatus) => void;
};

/**
 * Uploads files to the PolyFile API and writes the returned binary straight
 * into `documentDirectory/output/`.
 */
export async function postToServer(request: RemoteRequest): Promise<StoredFile> {
  const apiUrl = requireApiUrl();

  const parts: Part[] = [];
  for (const source of request.files) {
    parts.push({
      field: request.fileField,
      name: source.name,
      type: mimeFor(source.format),
      bytes: await new File(source.uri).bytes(),
    });
  }
  const { body, contentType } = buildMultipart(request.fields ?? {}, parts);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    request.onStatus?.('uploading');
    const res = await expoFetch(`${apiUrl}${request.path}`, {
      method: 'POST',
      // expo/fetch accepts typed arrays at runtime; the DOM BodyInit typing just doesn't list them.
      body: body as unknown as BodyInit,
      headers: { Accept: '*/*', 'Content-Type': contentType },
      signal: controller.signal,
    });
    request.onStatus?.('converting');

    if (!res.ok) throw new Error(await readError(res));

    const buffer = await res.arrayBuffer();
    request.onStatus?.('saving');

    let name = filenameFromHeaders(res.headers, request.fallbackName);
    if (!getExtension(name)) name = `${name}.${getExtension(request.fallbackName) || 'bin'}`;

    const destination = uniqueFile('output', name);
    destination.create();
    await destination.write(new Uint8Array(buffer));

    request.onStatus?.('done');
    return toStoredFile(new File(destination.uri));
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('The server took too long to respond. Please try again.');
    }
    if (error instanceof TypeError) {
      throw new Error(`Could not reach the conversion server at ${apiUrl}. Check that it is running and on the same Wi-Fi.`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export type PagePreview = {
  /** file:// URI of a PNG of the page as it is displayed (rotation and crop applied). */
  uri: string;
  page: number;
  pageCount: number;
  /** Visible page size in PDF points. */
  width: number;
  height: number;
};

const PREVIEW_TIMEOUT_MS = 60_000;
const previewCache = new Map<string, Promise<PagePreview>>();

async function loadPagePreview(file: StoredFile, page: string): Promise<PagePreview> {
  const apiUrl = requireApiUrl();
  const { body, contentType } = buildMultipart({ page }, [
    { field: 'file', name: file.name, type: mimeFor(file.format), bytes: await new File(file.uri).bytes() },
  ]);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PREVIEW_TIMEOUT_MS);
  try {
    const res = await expoFetch(`${apiUrl}/pdf/preview`, {
      method: 'POST',
      body: body as unknown as BodyInit,
      headers: { Accept: 'image/png', 'Content-Type': contentType },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(await readError(res));
    const bytes = new Uint8Array(await res.arrayBuffer());
    const number = (name: string) => Number(res.headers.get(name));
    const preview = {
      page: number('x-page-number'),
      pageCount: number('x-page-count'),
      width: number('x-page-width'),
      height: number('x-page-height'),
    };
    if (![preview.page, preview.pageCount, preview.width, preview.height].every((n) => Number.isFinite(n) && n > 0)) {
      throw new Error('The server sent an incomplete page preview. Rebuild the backend and try again.');
    }
    const image = new File(Paths.cache, `page-preview-${Date.now().toString(36)}-${preview.page}.png`);
    image.create({ overwrite: true });
    image.write(bytes);
    return { ...preview, uri: image.uri };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('The server took too long to show this page. Please try again.');
    }
    if (error instanceof TypeError) {
      throw new Error(`Could not reach the conversion server at ${apiUrl}. Check that it is running and on the same Wi-Fi.`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Renders one page of a PDF on the server, for placing a signature.
 * `page` is a page number, "first", "last" or "all" (shows the first page).
 * Results are kept for the session, so flipping back to a page is instant.
 */
export async function fetchPagePreview(file: StoredFile, page: string): Promise<PagePreview> {
  const key = `${file.uri}|${file.size}|${page}`;
  const cached = previewCache.get(key);
  if (cached) {
    try {
      const preview = await cached;
      // "Clear cache" in Settings deletes the PNG; fetch it again if so.
      if (new File(preview.uri).exists) return preview;
    } catch {
      // fetch again below
    }
    if (previewCache.get(key) === cached) previewCache.delete(key);
  }
  const pending = loadPagePreview(file, page);
  previewCache.set(key, pending);
  pending.catch(() => {
    if (previewCache.get(key) === pending) previewCache.delete(key);
  });
  return pending;
}
