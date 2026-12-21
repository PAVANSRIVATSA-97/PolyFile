import { Platform } from 'react-native';

import type { SignSpot, Stroke } from '../services/toolRunner';

/** Ink colours shown in the app; the server uses matching PDF colours. */
export const INK = { black: '#111827', blue: '#0D3B9E' } as const;
export const SIGNATURE_FONT = Platform.select({ ios: 'Georgia', default: 'serif' });

/** Bounding box of the drawn strokes; spans are at least 1 so dots and straight lines work. */
export function strokesExtent(strokes: Stroke[]) {
  const points = strokes.flat();
  if (points.length === 0) return { minX: 0, minY: 0, spanX: 1, spanY: 1 };
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return { minX, minY, spanX: Math.max(Math.max(...xs) - minX, 1), spanY: Math.max(Math.max(...ys) - minY, 1) };
}

export type PlacedBox = { left: number; top: number; width: number; height: number };

/**
 * Where a hand-placed signature lands on a page of `pageW` x `pageH` (any unit).
 * Mirrors `_custom_box` in backend/pdf_tools.py, so the preview matches the PDF.
 */
export function placedBox(spot: SignSpot, size: number, aspect: number, pageW: number, pageH: number): PlacedBox {
  let width = pageW * size;
  let height = width / aspect;
  if (height > pageH * 0.9) {
    height = pageH * 0.9;
    width = height * aspect;
  }
  width = Math.min(width, pageW);
  const left = Math.min(Math.max(spot.x * pageW - width / 2, 0), pageW - width);
  const top = Math.min(Math.max(spot.y * pageH - height / 2, 0), pageH - height);
  return { left, top, width, height };
}
