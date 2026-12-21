import { Directory, File, Paths } from 'expo-file-system';

import { detectFormat, getExtension, type FileFormat } from './formats';

export type FolderKind = 'requested' | 'output';

export type StoredFile = {
  uri: string;
  name: string;
  size: number;
  modifiedAt: number;
  format: FileFormat;
};

export const FOLDER_LABELS: Record<FolderKind, string> = {
  requested: 'Requested Files',
  output: 'Output Files',
};

/** Returns `documentDirectory/<kind>/`, creating it on first use. */
export function getFolder(kind: FolderKind): Directory {
  const dir = new Directory(Paths.document, kind);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

export function ensureFolders(): void {
  getFolder('requested');
  getFolder('output');
}

function toMillis(value: number | null | undefined): number {
  if (!value) return Date.now();
  // Guard against platforms that report seconds instead of milliseconds.
  return value < 1e12 ? value * 1000 : value;
}

export function toStoredFile(file: File): StoredFile {
  return {
    uri: file.uri,
    name: file.name,
    size: file.size ?? 0,
    modifiedAt: toMillis(file.modificationTime),
    format: detectFormat(file.name, file.type),
  };
}

export function listFiles(kind: FolderKind): StoredFile[] {
  return getFolder(kind)
    .list()
    .filter((entry): entry is File => entry instanceof File)
    .map(toStoredFile)
    .sort((a, b) => b.modifiedAt - a.modifiedAt);
}

export function folderStats(kind: FolderKind): { count: number; bytes: number } {
  const files = listFiles(kind);
  return { count: files.length, bytes: files.reduce((sum, f) => sum + f.size, 0) };
}

/** Deletes every file in a folder; returns how many were removed. */
export function clearFolder(kind: FolderKind): number {
  const files = listFiles(kind);
  for (const f of files) deleteFile(f.uri);
  return files.length;
}

/** Size of the app's temporary cache (picker copies, camera shots, print output). */
export function cacheSize(): number {
  try {
    return new Directory(Paths.cache).size ?? 0;
  } catch {
    return 0;
  }
}

/** Empties the temporary cache. Requested/Output files are untouched. Returns bytes freed. */
export function clearCache(): number {
  const before = cacheSize();
  for (const entry of new Directory(Paths.cache).list()) {
    try {
      entry.delete();
    } catch {
      // In use or owned by the system — skip it.
    }
  }
  return Math.max(0, before - cacheSize());
}

export function sanitizeName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned.length > 0 ? cleaned : `file_${Date.now()}`;
}

export function baseName(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(0, idx) : name;
}

/** A non-existent File in the folder, appending " (n)" on name collisions. */
export function uniqueFile(kind: FolderKind, desiredName: string): File {
  const dir = getFolder(kind);
  const safe = sanitizeName(desiredName);
  const ext = getExtension(safe);
  const stem = baseName(safe);
  let candidate = new File(dir, safe);
  let n = 1;
  while (candidate.exists) {
    candidate = new File(dir, ext ? `${stem}_${n}.${ext}` : `${stem}_${n}`);
    n += 1;
  }
  return candidate;
}

/**
 * Reads any file:// or content:// URI through React Native's networking layer.
 * Used when expo-file-system refuses to read a path outside the app's sandbox
 * (e.g. picker/cache files in Expo Go, which scopes file access per project).
 */
async function readAsBase64ViaFetch(uri: string): Promise<string> {
  const response = await fetch(uri);
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      resolve(dataUrl.slice(dataUrl.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error(`Could not read ${uri}`));
    reader.readAsDataURL(blob);
  });
}

/** Copies `sourceUri` into `destination`, falling back to a byte copy when direct access is denied. */
async function copyInto(sourceUri: string, destination: File): Promise<void> {
  try {
    await new File(sourceUri).copy(destination);
    return;
  } catch (error) {
    console.warn('Direct copy failed, falling back to byte copy:', error);
  }
  const base64 = await readAsBase64ViaFetch(sourceUri);
  destination.create({ overwrite: true });
  await destination.write(base64, { encoding: 'base64' });
}

/** Copies a picked/captured file (cache URI) into persistent storage. */
export async function importFile(sourceUri: string, name: string, kind: FolderKind = 'requested'): Promise<StoredFile> {
  const destination = uniqueFile(kind, name);
  await copyInto(sourceUri, destination);
  return toStoredFile(new File(destination.uri));
}

/** Moves a freshly produced file (e.g. in cache) into the output folder. */
export async function moveToOutput(sourceUri: string, name: string): Promise<StoredFile> {
  const destination = uniqueFile('output', name);
  try {
    await new File(sourceUri).move(destination);
  } catch {
    await copyInto(sourceUri, destination);
    try {
      new File(sourceUri).delete();
    } catch {
      // Temp file outside our sandbox; the OS clears the cache eventually.
    }
  }
  return toStoredFile(new File(destination.uri));
}

/**
 * Renames a stored file, keeping its extension (so it still opens and runs the
 * same tools). `newStem` is the name without the extension. Throws a
 * user-facing message when the name is empty or already taken.
 */
export function renameFile(file: StoredFile, newStem: string): StoredFile {
  const lower = getExtension(file.name);
  const ext = lower ? file.name.slice(-lower.length) : ''; // keep the original casing, e.g. "PDF"
  const typed = newStem.trim();
  // Accept "report.pdf" typed for a PDF without doubling the extension.
  const stem = lower && typed.toLowerCase().endsWith(`.${lower}`) ? typed.slice(0, -(lower.length + 1)) : typed;
  if (!stem.trim()) throw new Error('Enter a name for the file.');
  if (/^\.+$/.test(stem.trim())) throw new Error('Choose a name with letters or numbers.');
  const cleaned = stem.replace(/[\\/:*?"<>|\r\n\t]+/g, '_').trim().replace(/^\.+/, '');
  if (cleaned.length > 150) throw new Error('That name is too long — keep it under 150 characters.');
  const name = ext ? `${cleaned}.${ext}` : cleaned;
  if (name === file.name) return file;
  const source = new File(file.uri);
  if (!source.exists) throw new Error('This file no longer exists.');
  const parent = source.parentDirectory;
  const target = new File(parent, name);
  // Case-only renames ("report" → "Report") are fine; anything else must be free.
  if (target.exists && name.toLowerCase() !== file.name.toLowerCase()) {
    throw new Error(`There's already a file called “${name}” here. Choose another name.`);
  }
  source.rename(name);
  return toStoredFile(new File(parent, name));
}

export function deleteFile(uri: string): void {
  const file = new File(uri);
  if (file.exists) file.delete();
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[i]}`;
}

export function formatDate(ms: number): string {
  const d = new Date(ms);
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}
