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

/** Copies a picked/captured file (cache URI) into persistent storage. */
export async function importFile(sourceUri: string, name: string, kind: FolderKind = 'requested'): Promise<StoredFile> {
  const source = new File(sourceUri);
  const destination = uniqueFile(kind, name);
  await source.copy(destination);
  return toStoredFile(new File(destination.uri));
}

/** Moves a freshly produced file (e.g. in cache) into the output folder. */
export async function moveToOutput(sourceUri: string, name: string): Promise<StoredFile> {
  const source = new File(sourceUri);
  const destination = uniqueFile('output', name);
  await source.move(destination);
  return toStoredFile(new File(destination.uri));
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
