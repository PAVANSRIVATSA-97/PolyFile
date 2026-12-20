import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { convertRemote, type RemoteStatus, type RemoteTarget } from './apiConverter';
import { mimeFor, type ConversionTarget } from './formats';
import { convertImage, imagesToPdf, type ImageTarget } from './localConverter';
import type { StoredFile } from './storage';

export type ConvertOptions = {
  quality?: number;
  onStatus?: (status: RemoteStatus) => void;
};

/** Routes a conversion to the on-device engine or the remote API. */
export async function convertFile(
  source: StoredFile,
  target: ConversionTarget,
  options: ConvertOptions = {},
): Promise<StoredFile> {
  if (target.engine === 'local') {
    if (target.format === 'pdf') return imagesToPdf([source]);
    return convertImage(source, target.format as ImageTarget, options.quality);
  }
  return convertRemote(source, target.format as RemoteTarget, options.onStatus);
}

export async function previewFile(file: StoredFile): Promise<void> {
  const handle = new File(file.uri);
  const mimeType = mimeFor(file.format);
  if (await handle.canPreview({ mimeType })) {
    await handle.preview({ title: file.name, mimeType });
    return;
  }
  // No viewer app installed: fall back to the share sheet ("Open with…").
  await shareFile(file);
}

export async function shareFile(file: StoredFile): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(file.uri, { mimeType: mimeFor(file.format), dialogTitle: file.name });
}
