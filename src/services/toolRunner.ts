import type { Tool } from '../constants/tools';
import { postToServer, type RemoteStatus } from './apiConverter';
import { errorMessage } from './dialog';
import { recordConversion } from './history';
import { convertImage, imagesToPdf, type ImageTarget } from './localConverter';
import { baseName, type StoredFile } from './storage';

export type CompressLevel = 'low' | 'balanced' | 'strong';
export type RotateAngle = 90 | 180 | 270;
export type NumberPosition = 'bottom-center' | 'bottom-right' | 'bottom-left' | 'top-center' | 'top-right' | 'top-left';
export type NumberFormat = 'n' | 'page-n' | 'n-of-total' | 'page-n-of-total';
export type CropEdge = 'cropTop' | 'cropRight' | 'cropBottom' | 'cropLeft';
export type SignPages = 'last' | 'first' | 'all' | 'page';
/** A preset corner, or "custom" = placed by hand on the page (see `signSpot`). */
export type SignPosition = 'bottom-right' | 'bottom-center' | 'bottom-left' | 'custom';
/** One pen stroke: points in signature-pad pixels. */
export type Stroke = [number, number][];
/** Centre of a hand-placed signature, as fractions (0..1) of the visible page from its top-left. */
export type SignSpot = { x: number; y: number };
/** One hand-placed signature: page (1-based), centre, and width in px (PDF points). */
export type SignPlacement = SignSpot & { page: number; width: number };
/** The server's limit on signatures in one request. */
export const MAX_SIGN_PLACEMENTS = 200;

export const MAX_CROP_PERCENT = 45;
export const MAX_SIGNATURE_TEXT = 60;
/**
 * Signature width in px, where 1 px = 1 PDF point (72 per inch; an A4 page is 595 x 842).
 * The server accepts 10..5000 and shrinks a signature that would not fit the page.
 */
export const SIGN_WIDTH_MIN = 10;
export const SIGN_WIDTH_MAX = 5000;
export const SIGN_WIDTH_DEFAULT = 190;

export type ToolOptions = {
  splitMode: 'range' | 'all';
  ranges: string;
  compressLevel: CompressLevel;
  angle: RotateAngle;
  /** 0.05..1 for lossy image output. */
  quality: number;
  /** Page for PDF → JPG, and for Sign PDF when signPages is "page". */
  pdfPage: number;
  pdfAllPages: boolean;
  removeRanges: string;
  cropMode: 'auto' | 'margins';
  /** Percent of the visible page trimmed from each edge (0..MAX_CROP_PERCENT). */
  cropTop: number;
  cropRight: number;
  cropBottom: number;
  cropLeft: number;
  numberPosition: NumberPosition;
  numberFormat: NumberFormat;
  password: string;
  signMode: 'draw' | 'type';
  signStrokes: Stroke[];
  signText: string;
  signColor: 'black' | 'blue';
  signPages: SignPages;
  signPosition: SignPosition;
  /** Signature width in px (PDF points); its height follows the signature's shape. */
  signWidth: number;
  /** Signatures placed by hand, any number per page; used when signPosition is "custom". */
  signPlacements: SignPlacement[];
};

export const DEFAULT_OPTIONS: ToolOptions = {
  splitMode: 'range',
  ranges: '',
  compressLevel: 'balanced',
  angle: 90,
  quality: 0.8,
  pdfPage: 1,
  pdfAllPages: false,
  removeRanges: '',
  cropMode: 'auto',
  cropTop: 0,
  cropRight: 0,
  cropBottom: 0,
  cropLeft: 0,
  numberPosition: 'bottom-center',
  numberFormat: 'n',
  password: '',
  signMode: 'draw',
  signStrokes: [],
  signText: '',
  signColor: 'blue',
  signPages: 'last',
  signPosition: 'bottom-right',
  signWidth: SIGN_WIDTH_DEFAULT,
  signPlacements: [],
};

const RANGES_RE = /^\s*\d+(\s*-\s*\d+)?(\s*,\s*\d+(\s*-\s*\d+)?)*\s*$/;

function validateRanges(value: string, emptyMessage: string): string | null {
  const ranges = value.trim();
  if (!ranges) return emptyMessage;
  if (!RANGES_RE.test(ranges)) return 'Use page numbers and ranges separated by commas, e.g. 1-3, 5.';
  for (const part of ranges.split(',')) {
    const [a, b] = part.split('-').map((n) => parseInt(n, 10));
    if (a < 1 || (b !== undefined && b < a)) return `"${part.trim()}" is not a valid range.`;
  }
  return null;
}

export type ToolProgress = {
  /** Index of the file being processed (combine tools always report 0). */
  index: number;
  total: number;
  label: string;
};

export type ToolOutput = { file: StoredFile; sourceBytes: number };

export type ToolRunResult = {
  outputs: ToolOutput[];
  failures: { name: string; error: string }[];
  inputBytes: number;
  outputBytes: number;
};

const STATUS_LABELS: Record<RemoteStatus, string> = {
  uploading: 'Uploading',
  converting: 'Processing on server',
  saving: 'Saving',
  done: 'Done',
};

const SIGN_WIDTH_MESSAGE = `Enter a signature width of ${SIGN_WIDTH_MIN} to ${SIGN_WIDTH_MAX} px.`;
const validWidth = (n: number) => Number.isFinite(n) && n >= SIGN_WIDTH_MIN && n <= SIGN_WIDTH_MAX;

/** Validates options before running; returns a user-facing message or null. */
export function validateOptions(tool: Tool, options: ToolOptions): string | null {
  const badPage = !Number.isInteger(options.pdfPage) || options.pdfPage < 1;
  switch (tool.id) {
    case 'split-pdf':
      return options.splitMode === 'range' ? validateRanges(options.ranges, 'Enter the pages to extract, e.g. 1-3, 5.') : null;
    case 'pdf-to-jpg':
      return !options.pdfAllPages && badPage ? 'Enter a page number of 1 or more.' : null;
    case 'remove-pages':
      return validateRanges(options.removeRanges, 'Enter the pages to remove, e.g. 2, 5-7.');
    case 'crop-pdf': {
      if (options.cropMode === 'auto') return null;
      const edges = [options.cropTop, options.cropRight, options.cropBottom, options.cropLeft];
      if (edges.some((e) => !Number.isFinite(e) || e < 0 || e > MAX_CROP_PERCENT)) {
        return `Each edge can be trimmed by 0 to ${MAX_CROP_PERCENT}% of the page.`;
      }
      if (edges.every((e) => e === 0)) return 'Enter how much to trim from at least one edge.';
      return null;
    }
    case 'sign-pdf':
      if (options.signMode === 'draw' && !options.signStrokes.some((s) => s.length > 0)) {
        return 'Draw your signature in the box.';
      }
      if (options.signMode === 'type') {
        const text = options.signText.trim();
        if (!text) return 'Type your name to sign with.';
        if (text.length > MAX_SIGNATURE_TEXT) return `Keep the typed signature under ${MAX_SIGNATURE_TEXT} characters.`;
      }
      if (options.signPosition === 'custom') {
        if (options.signPlacements.length === 0) return 'Tap “Select on PDF” and place your signature on the pages.';
        if (options.signPlacements.length > MAX_SIGN_PLACEMENTS) {
          return `You can place up to ${MAX_SIGN_PLACEMENTS} signatures at once.`;
        }
        if (options.signPlacements.some((p) => !validWidth(p.width))) return SIGN_WIDTH_MESSAGE;
        return null;
      }
      if (options.signPages === 'page' && badPage) return 'Enter the page number to sign.';
      if (!validWidth(options.signWidth)) return SIGN_WIDTH_MESSAGE;
      return null;
    default:
      return null;
  }
}

async function runOne(
  tool: Tool,
  files: StoredFile[],
  options: ToolOptions,
  onStatus: (status: RemoteStatus) => void,
): Promise<StoredFile> {
  const first = files[0];
  const stem = baseName(first.name);
  const remote = (path: string, fields: Record<string, string>, fallbackName: string, many = false) =>
    postToServer({ path, files, fileField: many ? 'files' : 'file', fields, fallbackName, onStatus });

  switch (tool.id) {
    // Organize PDF
    case 'merge-pdf':
      return remote('/pdf/merge', {}, `${stem}_merged.pdf`, true);
    case 'split-pdf':
      return options.splitMode === 'all'
        ? remote('/pdf/split', { mode: 'all' }, `${stem}_pages.zip`)
        : remote('/pdf/split', { mode: 'range', ranges: options.ranges.trim() }, `${stem}_pages.pdf`);
    case 'compress-pdf':
      return remote('/pdf/compress', { level: options.compressLevel }, `${stem}_compressed.pdf`);
    case 'rotate-pdf':
      return remote('/pdf/rotate', { angle: String(options.angle) }, `${stem}_rotated.pdf`);
    case 'remove-pages':
      return remote('/pdf/remove-pages', { pages: options.removeRanges.trim() }, `${stem}_pages_removed.pdf`);
    case 'crop-pdf':
      return remote(
        '/pdf/crop',
        options.cropMode === 'auto'
          ? { mode: 'auto' }
          : {
              mode: 'margins',
              top: String(options.cropTop),
              right: String(options.cropRight),
              bottom: String(options.cropBottom),
              left: String(options.cropLeft),
            },
        `${stem}_cropped.pdf`,
      );

    // Edit & secure PDF
    case 'sign-pdf': {
      const fraction = (n: number) => String(Math.round(Math.min(Math.max(n, 0), 1) * 10000) / 10000);
      const px = (n: number) => Math.round(Math.min(Math.max(n, SIGN_WIDTH_MIN), SIGN_WIDTH_MAX) * 10) / 10;
      const placement: Record<string, string> = {
        pages: options.signPages === 'page' ? String(options.pdfPage) : options.signPages,
        position: options.signPosition,
        color: options.signColor,
        width: String(px(options.signWidth)),
      };
      if (options.signPosition === 'custom') {
        const round = (n: number) => Number(fraction(n));
        placement.placements = JSON.stringify(
          options.signPlacements.map((p) => ({ page: p.page, x: round(p.x), y: round(p.y), width: px(p.width) })),
        );
      }
      const signature: Record<string, string> =
        options.signMode === 'draw'
          ? {
              mode: 'draw',
              strokes: JSON.stringify(
                options.signStrokes
                  .filter((s) => s.length > 0)
                  .map((s) => s.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10])),
              ),
            }
          : { mode: 'type', text: options.signText.trim() };
      return remote('/pdf/sign', { ...signature, ...placement }, `${stem}_signed.pdf`);
    }
    case 'page-numbers':
      return remote(
        '/pdf/page-numbers',
        { position: options.numberPosition, format: options.numberFormat },
        `${stem}_numbered.pdf`,
      );
    case 'unlock-pdf':
      return remote('/pdf/unlock', { password: options.password }, `${stem}_unlocked.pdf`);

    // Convert to PDF
    case 'jpg-to-pdf':
      return imagesToPdf(files, files.length === 1 ? `${stem}.pdf` : `${stem}_and_${files.length - 1}_more.pdf`);
    case 'word-to-pdf':
    case 'powerpoint-to-pdf':
    case 'excel-to-pdf':
    case 'html-to-pdf':
    case 'text-to-pdf':
      return remote('/convert', { target_format: 'pdf' }, `${stem}.pdf`);

    // Convert from PDF
    case 'pdf-to-jpg':
      return options.pdfAllPages
        ? remote('/convert', { target_format: 'jpg', all_pages: 'true' }, `${stem}_pages.zip`)
        : remote('/convert', { target_format: 'jpg', page: String(options.pdfPage) }, `${stem}_page${options.pdfPage}.jpg`);
    case 'pdf-to-word':
      return remote('/convert', { target_format: 'docx' }, `${stem}.docx`);
    case 'pdf-to-powerpoint':
      return remote('/convert', { target_format: 'pptx' }, `${stem}.pptx`);
    case 'pdf-to-excel':
      return remote('/convert', { target_format: 'xlsx' }, `${stem}.xlsx`);
    case 'pdf-to-pdfa':
      return remote('/convert', { target_format: 'pdfa' }, `${stem}_pdfa.pdf`);
    case 'pdf-to-text':
      return remote('/convert', { target_format: 'txt' }, `${stem}.txt`);

    // Image tools (on-device)
    case 'png-to-jpg':
      return convertImage(first, 'jpg', options.quality);
    case 'jpg-to-png':
      return convertImage(first, 'png', 1);
    case 'image-to-webp':
      return convertImage(first, 'webp', options.quality);
    case 'compress-image': {
      // PNG is lossless, so compressed PNGs become JPG; WebP stays WebP.
      const target: ImageTarget = first.format === 'webp' ? 'webp' : 'jpg';
      return convertImage(first, target, options.quality, `${stem}_compressed.${target}`);
    }
    default:
      throw new Error(`${tool.title} is not available yet.`);
  }
}

/**
 * Runs a tool. Combine tools (merge, images → PDF) make one output from all
 * files; the rest process each file in turn so one failure doesn't stop the batch.
 */
export async function runTool(
  tool: Tool,
  files: StoredFile[],
  options: ToolOptions,
  onProgress: (progress: ToolProgress) => void,
): Promise<ToolRunResult> {
  const outputs: ToolOutput[] = [];
  const failures: ToolRunResult['failures'] = [];
  const local = tool.processingMode === 'local';

  if (tool.combine) {
    onProgress({ index: 0, total: 1, label: local ? 'Working on your device' : 'Uploading' });
    const output = await runOne(tool, files, options, (s) =>
      onProgress({ index: 0, total: 1, label: STATUS_LABELS[s] }),
    );
    await recordConversion(files, output, tool.id);
    outputs.push({ file: output, sourceBytes: files.reduce((sum, f) => sum + f.size, 0) });
  } else {
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      onProgress({ index: i, total: files.length, label: local ? 'Working on your device' : 'Uploading' });
      try {
        const output = await runOne(tool, [file], options, (s) =>
          onProgress({ index: i, total: files.length, label: STATUS_LABELS[s] }),
        );
        await recordConversion([file], output, tool.id);
        outputs.push({ file: output, sourceBytes: file.size });
      } catch (error) {
        if (files.length === 1) throw error;
        failures.push({ name: file.name, error: errorMessage(error) });
      }
    }
  }

  return {
    outputs,
    failures,
    inputBytes: outputs.reduce((sum, o) => sum + o.sourceBytes, 0),
    outputBytes: outputs.reduce((sum, o) => sum + o.file.size, 0),
  };
}
