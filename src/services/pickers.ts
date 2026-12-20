import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

import { MIME_TYPES, detectFormat, getExtension } from './formats';
import { ensurePermission } from './permissions';
import { importFile, type StoredFile } from './storage';

const PHOTOS_REASON = 'PolyFile needs access to your photos so you can choose images to convert.';

function nameWithExtension(name: string | null | undefined, mimeType: string | undefined, fallbackStem: string): string {
  if (name && getExtension(name)) return name;
  const format = detectFormat('', mimeType);
  const ext = format === 'unknown' ? 'bin' : format;
  return `${name ?? fallbackStem}.${ext}`;
}

/** Opens the gallery (multi-select) and copies picked images into Requested Files. */
export async function pickFromGallery(): Promise<StoredFile[]> {
  const allowed = await ensurePermission(
    'Photos',
    PHOTOS_REASON,
    () => ImagePicker.getMediaLibraryPermissionsAsync(),
    () => ImagePicker.requestMediaLibraryPermissionsAsync(),
  );
  if (!allowed) return [];

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    quality: 1,
  });
  if (result.canceled) return [];

  return Promise.all(
    result.assets.map((asset, i) =>
      importFile(asset.uri, nameWithExtension(asset.fileName, asset.mimeType, `image_${Date.now()}_${i}`)),
    ),
  );
}

/** Opens the system document picker and copies picked files into Requested Files. */
export async function pickDocuments(): Promise<StoredFile[]> {
  const result = await DocumentPicker.getDocumentAsync({
    type: Object.values(MIME_TYPES),
    multiple: true,
    copyToCacheDirectory: true,
  });
  if (result.canceled) return [];

  return Promise.all(
    result.assets.map((asset, i) =>
      importFile(asset.uri, nameWithExtension(asset.name, asset.mimeType, `document_${Date.now()}_${i}`)),
    ),
  );
}

/** Saves a photo captured by the in-app camera into Requested Files. */
export function importCapturedPhoto(uri: string): Promise<StoredFile> {
  return importFile(uri, `photo_${Date.now()}.${getExtension(uri) || 'jpg'}`);
}
