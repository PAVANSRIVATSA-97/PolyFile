/**
 * Copies files out of PolyFile's private storage so they live on the phone:
 * images into the Gallery (Photos), any file into a folder the user picks
 * (e.g. Downloads) through Android's system folder picker.
 */
import { Directory, File } from 'expo-file-system';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import { Platform } from 'react-native';

import { shareFile } from './converter';
import { showDialog, showError } from './dialog';
import { isImage, mimeFor } from './formats';
import type { StoredFile } from './storage';

export function canSaveToGallery(file: StoredFile): boolean {
  return isImage(file.format);
}

/** Adds the images to the phone's Gallery. Throws a user-facing message on failure. */
export async function saveToGallery(files: StoredFile[]): Promise<number> {
  const images = files.filter(canSaveToGallery);
  if (images.length === 0) throw new Error('Only images (PNG, JPG, WEBP) can be saved to the Gallery.');
  const permission = await requestPermissionsAsync(true, ['photo']);
  if (!permission.granted) {
    throw new Error(
      permission.canAskAgain
        ? 'PolyFile needs permission to add photos to your Gallery.'
        : 'Photo access is turned off for PolyFile. Allow it in your phone’s Settings, or use “Save to folder” instead.',
    );
  }
  for (const image of images) {
    try {
      await Asset.create(image.uri);
    } catch (error) {
      throw new Error(
        `Couldn’t add “${image.name}” to the Gallery${error instanceof Error && error.message ? ` (${error.message})` : ''}. Try “Save to folder” instead.`,
      );
    }
  }
  return images.length;
}

export type FolderSaveResult = { folder: string; names: string[] };

function isCancel(error: unknown): boolean {
  return error instanceof Error && /cancel/i.test(`${error.message} ${(error as { code?: string }).code ?? ''}`);
}

let lastFolderUri: string | undefined;

/**
 * Lets the user pick a folder and copies the files into it. Returns null when
 * the picker is cancelled. On iOS this opens the share sheet ("Save to Files").
 */
export async function saveToFolder(files: StoredFile[]): Promise<FolderSaveResult | null> {
  if (files.length === 0) return null;
  if (Platform.OS !== 'android') {
    for (const file of files) await shareFile(file);
    return null;
  }

  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync(lastFolderUri);
  } catch (error) {
    if (isCancel(error)) return null;
    throw error;
  }
  lastFolderUri = folder.uri;

  const names: string[] = [];
  for (const file of files) {
    try {
      const bytes = await new File(file.uri).bytes();
      // The folder picks a free name itself ("report (1).pdf") if this one is taken.
      const target = folder.createFile(file.name, mimeFor(file.format));
      await target.write(bytes);
      names.push(target.name || file.name);
    } catch (error) {
      const done = names.length > 0 ? ` ${names.length} other file${names.length === 1 ? ' was' : 's were'} saved.` : '';
      throw new Error(
        `Couldn’t save “${file.name}” there${error instanceof Error && error.message ? ` (${error.message})` : ''}. Pick another folder, such as Downloads.${done}`,
      );
    }
  }
  return { folder: folderLabel(folder), names };
}

/**
 * The "Save" button: images ask Gallery or folder; other files go straight to
 * the folder picker. Reports the outcome with a toast or an error dialog.
 */
export async function saveToPhone(files: StoredFile[]): Promise<void> {
  if (files.length === 0) return;
  const many = files.length > 1;
  const allImages = files.every(canSaveToGallery);

  const choice: { where: 'gallery' | 'folder' | null } = { where: allImages ? null : 'folder' };
  if (allImages) {
    await showDialog({
      title: many ? `Save ${files.length} images` : 'Save image',
      message: 'Add to your Gallery, or save the file into a folder such as Downloads.',
      tone: 'info',
      actions: [
        { label: 'Cancel', style: 'cancel' },
        { label: 'Folder', onPress: () => (choice.where = 'folder') },
        { label: 'Gallery', style: 'primary', onPress: () => (choice.where = 'gallery') },
      ],
    });
  }
  const { where } = choice;
  if (!where) return;

  try {
    if (where === 'gallery') {
      const count = await saveToGallery(files);
      await showDialog({
        title: count === 1 ? 'Saved to Gallery' : `${count} images saved to Gallery`,
        message:
          count === 1
            ? `“${files.find(canSaveToGallery)?.name}” is now in your phone’s Gallery (Photos app).`
            : 'You’ll find them in your phone’s Gallery (Photos app).',
        tone: 'success',
      });
      return;
    }
    const result = await saveToFolder(files);
    if (!result) return;
    await showDialog({
      title: result.names.length === 1 ? 'File saved' : `${result.names.length} files saved`,
      message:
        result.names.length === 1
          ? `“${result.names[0]}” was saved to the “${result.folder}” folder on your phone. Open it from the Files app.`
          : `Saved to the “${result.folder}” folder on your phone:\n${result.names
              .slice(0, 6)
              .map((n) => `• ${n}`)
              .join('\n')}${result.names.length > 6 ? `\n…and ${result.names.length - 6} more` : ''}`,
      tone: 'success',
    });
  } catch (error) {
    await showError(where === 'gallery' ? 'Couldn’t save to Gallery' : 'Couldn’t save the file', error);
  }
}

function folderLabel(folder: Directory): string {
  try {
    if (folder.name) return decodeURIComponent(folder.name);
  } catch {
    // Fall through to the URI.
  }
  const tail = decodeURIComponent(folder.uri).split(/[/:]/).filter(Boolean).pop();
  return tail || 'the folder you chose';
}
