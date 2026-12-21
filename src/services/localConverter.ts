import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as Print from 'expo-print';

import { detectFormat, isImage, mimeFor } from './formats';
import { baseName, moveToOutput, type StoredFile } from './storage';

export type ImageTarget = 'png' | 'jpg' | 'jpeg' | 'webp';

const SAVE_FORMAT: Record<ImageTarget, SaveFormat> = {
  png: SaveFormat.PNG,
  jpg: SaveFormat.JPEG,
  jpeg: SaveFormat.JPEG,
  webp: SaveFormat.WEBP,
};

function clampQuality(quality: number): number {
  if (Number.isNaN(quality)) return 0.9;
  return Math.min(1, Math.max(0.05, quality));
}

/**
 * Converts an image to PNG / JPG / JPEG / WebP fully on-device.
 * @param quality 0..1 compression (ignored by PNG, which is lossless).
 */
export async function convertImage(
  source: StoredFile,
  target: ImageTarget,
  quality = 0.9,
  outputName?: string,
): Promise<StoredFile> {
  if (!isImage(source.format)) {
    throw new Error(`${source.name} is not a supported image.`);
  }
  const context = ImageManipulator.manipulate(source.uri);
  try {
    const rendered = await context.renderAsync();
    const result = await rendered.saveAsync({
      format: SAVE_FORMAT[target],
      compress: target === 'png' ? 1 : clampQuality(quality),
    });
    return await moveToOutput(result.uri, outputName ?? `${baseName(source.name)}.${target}`);
  } finally {
    context.release();
  }
}

/**
 * Combines one or more images into a single PDF (one image per page) using expo-print.
 */
export async function imagesToPdf(sources: StoredFile[], outputName?: string): Promise<StoredFile> {
  if (sources.length === 0) throw new Error('Select at least one image.');

  const pages = await Promise.all(
    sources.map(async (src) => {
      if (!isImage(src.format)) throw new Error(`${src.name} is not an image.`);
      const base64 = await new File(src.uri).base64();
      const mime = mimeFor(detectFormat(src.name));
      return `<div class="page"><img src="data:${mime};base64,${base64}" /></div>`;
    }),
  );

  const html = `<!DOCTYPE html>
<html>
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      @page { margin: 0; }
      html, body { margin: 0; padding: 0; }
      .page { width: 100vw; height: 100vh; display: flex; align-items: center; justify-content: center; page-break-after: always; }
      .page:last-child { page-break-after: auto; }
      img { max-width: 100%; max-height: 100%; object-fit: contain; }
    </style>
  </head>
  <body>${pages.join('')}</body>
</html>`;

  const { uri } = await Print.printToFileAsync({ html });
  const name = outputName ?? (sources.length === 1 ? `${baseName(sources[0].name)}.pdf` : `images_${Date.now()}.pdf`);
  return moveToOutput(uri, name);
}
