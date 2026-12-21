import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { mimeFor } from './formats';
import type { StoredFile } from './storage';

/** Opens the file in a system viewer, or the share sheet ("Open with…") when none exists. */
export async function previewFile(file: StoredFile): Promise<void> {
  const handle = new File(file.uri);
  const mimeType = mimeFor(file.format);
  if (await handle.canPreview({ mimeType })) {
    await handle.preview({ title: file.name, mimeType });
    return;
  }
  await shareFile(file);
}

export async function shareFile(file: StoredFile): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(file.uri, { mimeType: mimeFor(file.format), dialogTitle: file.name });
}
