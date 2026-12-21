import { File, Paths } from 'expo-file-system';

import type { FileFormat } from './formats';
import { getFolder, toStoredFile, type StoredFile } from './storage';

/** One finished conversion, used for Recent Activity, size deltas and storage savings. */
export type HistoryEntry = {
  id: string;
  /** File name inside the Output folder (unique there). */
  outputName: string;
  outputFormat: FileFormat;
  outputBytes: number;
  sourceNames: string[];
  sourceFormat: FileFormat | 'mixed';
  sourceBytes: number;
  createdAt: number;
  /** Id of the tool that made the file (see constants/tools). Missing on entries from older versions. */
  toolId?: string;
};

const MAX_ENTRIES = 500;

let cache: HistoryEntry[] | null = null;
let writeChain: Promise<void> = Promise.resolve();

function historyFile(): File {
  return new File(Paths.document, 'history.json');
}

function readAll(): HistoryEntry[] {
  if (cache) return cache;
  try {
    const file = historyFile();
    const parsed: unknown = file.exists ? JSON.parse(file.textSync()) : [];
    cache = Array.isArray(parsed) ? (parsed as HistoryEntry[]) : [];
  } catch (error) {
    console.warn('Could not read conversion history', error);
    cache = [];
  }
  return cache;
}

function persist(entries: HistoryEntry[]): Promise<void> {
  cache = entries;
  const json = JSON.stringify(entries);
  // Serialise writes so batch conversions never interleave.
  writeChain = writeChain
    .then(async () => {
      const file = historyFile();
      if (!file.exists) file.create();
      await file.write(json);
    })
    .catch((error) => console.warn('Could not save conversion history', error));
  return writeChain;
}

/** Records a conversion. Never throws: history is a nice-to-have. */
export async function recordConversion(sources: StoredFile[], output: StoredFile, toolId?: string): Promise<void> {
  const formats = new Set(sources.map((s) => s.format));
  const entry: HistoryEntry = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    outputName: output.name,
    outputFormat: output.format,
    outputBytes: output.size,
    sourceNames: sources.map((s) => s.name),
    sourceFormat: formats.size === 1 ? sources[0].format : 'mixed',
    sourceBytes: sources.reduce((sum, s) => sum + s.size, 0),
    createdAt: Date.now(),
    ...(toolId ? { toolId } : null),
  };
  const rest = readAll().filter((e) => e.outputName !== output.name);
  await persist([entry, ...rest].slice(0, MAX_ENTRIES));
}

/** Keeps an output's history (tool, sizes) attached after the file is renamed. */
export async function renameHistoryEntry(oldName: string, newName: string): Promise<void> {
  const entries = readAll();
  if (!entries.some((e) => e.outputName === oldName)) return;
  await persist(
    entries
      .filter((e) => e.outputName !== newName)
      .map((e) => (e.outputName === oldName ? { ...e, outputName: newName } : e)),
  );
}

/** History entries whose output file still exists, newest first. */
export function listHistory(): HistoryEntry[] {
  const dir = getFolder('output');
  return readAll()
    .filter((e) => new File(dir, e.outputName).exists)
    .sort((a, b) => b.createdAt - a.createdAt);
}

/** Map of output file name → history entry, for showing size deltas. */
export function historyByOutputName(): Map<string, HistoryEntry> {
  return new Map(listHistory().map((e) => [e.outputName, e]));
}

export type RecentItem = { entry: HistoryEntry; file: StoredFile };

export function recentConversions(limit = 3): RecentItem[] {
  const dir = getFolder('output');
  return listHistory()
    .slice(0, limit)
    .map((entry) => ({ entry, file: toStoredFile(new File(dir, entry.outputName)) }));
}

/** Bytes saved by outputs that came out smaller than their sources. */
export function compressionSavings(): { savedBytes: number; percent: number | null } {
  let source = 0;
  let output = 0;
  for (const e of listHistory()) {
    if (e.sourceBytes > 0 && e.outputBytes < e.sourceBytes) {
      source += e.sourceBytes;
      output += e.outputBytes;
    }
  }
  if (source === 0) return { savedBytes: 0, percent: null };
  return { savedBytes: source - output, percent: Math.round(((source - output) / source) * 100) };
}

export async function clearHistory(): Promise<void> {
  await persist([]);
}
