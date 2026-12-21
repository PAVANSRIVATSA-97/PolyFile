import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

import { showDialog } from './dialog';
import { MIME_TYPES, detectFormat, formatLabel, getExtension, isImage, type FileFormat } from './formats';
import { ensurePermission } from './permissions';
import { importFile, type StoredFile } from './storage';

const PHOTOS_REASON = 'PolyFile needs access to your photos so you can choose images to convert.';

function nameWithExtension(name: string | null | undefined, mimeType: string | undefined, fallbackStem: string): string {
  if (name && getExtension(name)) return name;
  const format = detectFormat('', mimeType);
  const ext = format === 'unknown' ? 'bin' : format;
  return `${name ?? fallbackStem}.${ext}`;
}

type Candidate = { uri: string; name: string; format: FileFormat };

/** Imports the accepted candidates into Requested Files and explains any that were skipped. */
async function importAccepted(candidates: Candidate[], accept?: FileFormat[]): Promise<StoredFile[]> {
  const ok = accept ? candidates.filter((c) => accept.includes(c.format)) : candidates.filter((c) => c.format !== 'unknown');
  const skipped = candidates.filter((c) => !ok.includes(c));
  if (skipped.length > 0) {
    const allowed = accept ? [...new Set(accept.map(formatLabel))].join(', ') : 'supported';
    await showDialog({
      title: skipped.length === 1 ? 'File skipped' : `${skipped.length} files skipped`,
      message: `${skipped.map((s) => s.name).join('\n')}\n\nOnly ${allowed} files can be used here.`,
      tone: 'warning',
    });
  }
  return Promise.all(ok.map((c) => importFile(c.uri, c.name)));
}

/** Opens the gallery (multi-select) and copies picked images into Requested Files. */
export async function pickFromGallery(options: { multiple?: boolean; accept?: FileFormat[] } = {}): Promise<StoredFile[]> {
  const allowed = await ensurePermission(
    'Photos',
    PHOTOS_REASON,
    () => ImagePicker.getMediaLibraryPermissionsAsync(),
    () => ImagePicker.requestMediaLibraryPermissionsAsync(),
  );
  if (!allowed) return [];

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: options.multiple ?? true,
    quality: 1,
  });
  if (result.canceled) return [];

  const candidates = result.assets.map((asset, i) => {
    const name = nameWithExtension(asset.fileName, asset.mimeType, `image_${Date.now()}_${i}`);
    return { uri: asset.uri, name, format: detectFormat(name, asset.mimeType) };
  });
  return importAccepted(candidates, options.accept);
}

/** Opens the system document picker, filtered to `accept`, and copies the files into Requested Files. */
export async function pickDocuments(options: { multiple?: boolean; accept?: FileFormat[] } = {}): Promise<StoredFile[]> {
  const accept = options.accept;
  const mimeTypes = accept
    ? [...new Set(accept.filter((f) => f !== 'unknown').map((f) => MIME_TYPES[f as keyof typeof MIME_TYPES]))]
    : Object.values(MIME_TYPES);

  const result = await DocumentPicker.getDocumentAsync({
    type: mimeTypes,
    multiple: options.multiple ?? true,
    copyToCacheDirectory: true,
  });
  if (result.canceled) return [];

  const candidates = result.assets.map((asset, i) => {
    const name = nameWithExtension(asset.name, asset.mimeType, `document_${Date.now()}_${i}`);
    return { uri: asset.uri, name, format: detectFormat(name, asset.mimeType) };
  });
  return importAccepted(candidates, accept);
}

/** Saves a photo captured by the in-app camera into Requested Files. */
export function importCapturedPhoto(uri: string): Promise<StoredFile> {
  return importFile(uri, `photo_${Date.now()}.${getExtension(uri) || 'jpg'}`);
}

export function acceptsImages(accept: FileFormat[]): boolean {
  return accept.some(isImage);
}
