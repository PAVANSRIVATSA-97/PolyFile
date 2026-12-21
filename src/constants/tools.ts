import type { ComponentProps } from 'react';
import type { MaterialCommunityIcons } from '@expo/vector-icons';

import type { FileFormat } from '../services/formats';

export type ToolCategory = 'organize' | 'edit' | 'to-pdf' | 'from-pdf' | 'image';
export type ProcessingMode = 'local' | 'remote';
export type ToolOptionKind =
  | 'splitRange'
  | 'compressLevel'
  | 'rotate'
  | 'quality'
  | 'pdfPages'
  | 'removePages'
  | 'crop'
  | 'signature'
  | 'pageNumbers'
  | 'password';
type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export type Tool = {
  id: string;
  title: string;
  description: string;
  category: ToolCategory;
  icon: IconName;
  accentColor: string;
  keywords: string[];
  inputTypes: FileFormat[];
  minFiles: number;
  maxFiles: number;
  processingMode: ProcessingMode;
  /** Primary output type. Split / PDF→JPG may return a ZIP when several files are produced. */
  outputFormat: FileFormat;
  options: ToolOptionKind[];
  /** Several inputs produce ONE output (merge, images → PDF); order matters. */
  combine: boolean;
};

export const CATEGORIES: { key: ToolCategory; title: string; subtitle: string }[] = [
  { key: 'organize', title: 'Organize PDF', subtitle: 'Merge, split, remove pages, compress, rotate and crop' },
  { key: 'edit', title: 'Edit & Secure PDF', subtitle: 'Sign, number pages and unlock' },
  { key: 'to-pdf', title: 'Convert to PDF', subtitle: 'Images and Office files into PDF' },
  { key: 'from-pdf', title: 'Convert from PDF', subtitle: 'Turn PDFs into editable files' },
  { key: 'image', title: 'Image Tools', subtitle: 'On-device, works offline' },
];

const PDF_RED = '#E03131';
const WORD_BLUE = '#1C7ED6';
const PPT_ORANGE = '#E8590C';
const EXCEL_GREEN = '#2F9E44';
const HTML_AMBER = '#F08C00';
const IMAGE_VIOLET = '#7950F2';
const ARCHIVE_TEAL = '#0C8599';
const SIGN_INDIGO = '#4263EB';
const SECURE_GREEN = '#2B8A3E';

const IMAGES: FileFormat[] = ['jpg', 'jpeg', 'png', 'webp'];

export const TOOLS: Tool[] = [
  // ── Organize PDF ────────────────────────────────────────────────
  {
    id: 'merge-pdf',
    title: 'Merge PDF',
    description: 'Combine several PDFs into one, in the order you choose.',
    category: 'organize',
    icon: 'call-merge',
    accentColor: PDF_RED,
    keywords: ['combine', 'join', 'append', 'pdf'],
    inputTypes: ['pdf'],
    minFiles: 2,
    maxFiles: 20,
    processingMode: 'remote',
    outputFormat: 'pdf',
    options: [],
    combine: true,
  },
  {
    id: 'split-pdf',
    title: 'Split PDF',
    description: 'Extract a page range, or every page as its own PDF.',
    category: 'organize',
    icon: 'call-split',
    accentColor: PDF_RED,
    keywords: ['extract', 'pages', 'separate', 'range', 'cut', 'pdf'],
    inputTypes: ['pdf'],
    minFiles: 1,
    maxFiles: 1,
    processingMode: 'remote',
    outputFormat: 'pdf',
    options: ['splitRange'],
    combine: false,
  },
  {
    id: 'compress-pdf',
    title: 'Compress PDF',
    description: 'Shrink PDFs for email and upload.',
    category: 'organize',
    icon: 'arrow-collapse-vertical',
    accentColor: PDF_RED,
    keywords: ['reduce', 'size', 'smaller', 'optimize', 'shrink', 'pdf'],
    inputTypes: ['pdf'],
    minFiles: 1,
    maxFiles: 10,
    processingMode: 'remote',
    outputFormat: 'pdf',
    options: ['compressLevel'],
    combine: false,
  },
  {
    id: 'rotate-pdf',
    title: 'Rotate PDF',
    description: 'Turn pages 90°, 180° or 270°.',
    category: 'organize',
    icon: 'rotate-right',
    accentColor: PDF_RED,
    keywords: ['turn', 'orientation', 'landscape', 'portrait', 'pdf'],
    inputTypes: ['pdf'],
    minFiles: 1,
    maxFiles: 10,
    processingMode: 'remote',
    outputFormat: 'pdf',
    options: ['rotate'],
    combine: false,
  },
  {
    id: 'remove-pages',
    title: 'Remove Pages',
    description: 'Delete the pages you don’t need from a PDF.',
    category: 'organize',
    icon: 'file-remove-outline',
    accentColor: PDF_RED,
    keywords: ['delete', 'remove', 'drop', 'erase', 'pages', 'pdf'],
    inputTypes: ['pdf'],
    minFiles: 1,
    maxFiles: 1,
    processingMode: 'remote',
    outputFormat: 'pdf',
    options: ['removePages'],
    combine: false,
  },
  {
    id: 'crop-pdf',
    title: 'Crop PDF',
    description: 'Trim blank margins automatically, or cut a set amount from each edge.',
    category: 'organize',
    icon: 'crop',
    accentColor: PDF_RED,
    keywords: ['trim', 'margins', 'edges', 'whitespace', 'border', 'crop', 'pdf'],
    inputTypes: ['pdf'],
    minFiles: 1,
    maxFiles: 10,
    processingMode: 'remote',
    outputFormat: 'pdf',
    options: ['crop'],
    combine: false,
  },

  // ── Edit & secure PDF ───────────────────────────────────────────
  {
    id: 'sign-pdf',
    title: 'Sign PDF',
    description: 'Draw or type your signature and place it on the page.',
    category: 'edit',
    icon: 'signature-freehand',
    accentColor: SIGN_INDIGO,
    keywords: ['signature', 'esign', 'autograph', 'initials', 'sign', 'pdf'],
    inputTypes: ['pdf'],
    minFiles: 1,
    maxFiles: 1,
    processingMode: 'remote',
    outputFormat: 'pdf',
    options: ['signature'],
    combine: false,
  },
  {
    id: 'page-numbers',
    title: 'Add Page Numbers',
    description: 'Number every page, in the position and style you pick.',
    category: 'edit',
    icon: 'format-list-numbered',
    accentColor: SIGN_INDIGO,
    keywords: ['numbering', 'number', 'paginate', 'footer', 'header', 'pages', 'pdf'],
    inputTypes: ['pdf'],
    minFiles: 1,
    maxFiles: 10,
    processingMode: 'remote',
    outputFormat: 'pdf',
    options: ['pageNumbers'],
    combine: false,
  },
  {
    id: 'unlock-pdf',
    title: 'Unlock PDF',
    description: 'Remove the password and restrictions from a PDF you can open.',
    category: 'edit',
    icon: 'lock-open-variant-outline',
    accentColor: SECURE_GREEN,
    keywords: ['password', 'decrypt', 'unprotect', 'unlock', 'security', 'restrictions', 'pdf'],
    inputTypes: ['pdf'],
    minFiles: 1,
    maxFiles: 1,
    processingMode: 'remote',
    outputFormat: 'pdf',
    options: ['password'],
    combine: false,
  },

  // ── Convert to PDF ──────────────────────────────────────────────
  {
    id: 'jpg-to-pdf',
    title: 'JPG to PDF',
    description: 'Turn one or more photos into a PDF, on your device.',
    category: 'to-pdf',
    icon: 'image-move',
    accentColor: IMAGE_VIOLET,
    keywords: ['image', 'photo', 'picture', 'png', 'jpeg', 'scan', 'pdf'],
    inputTypes: IMAGES,
    minFiles: 1,
    maxFiles: 30,
    processingMode: 'local',
    outputFormat: 'pdf',
    options: [],
    combine: true,
  },
  {
    id: 'word-to-pdf',
    title: 'Word to PDF',
    description: 'Convert DOC and DOCX documents to PDF.',
    category: 'to-pdf',
    icon: 'file-word-outline',
    accentColor: WORD_BLUE,
    keywords: ['doc', 'docx', 'document', 'word', 'pdf'],
    inputTypes: ['doc', 'docx'],
    minFiles: 1,
    maxFiles: 10,
    processingMode: 'remote',
    outputFormat: 'pdf',
    options: [],
    combine: false,
  },
  {
    id: 'powerpoint-to-pdf',
    title: 'PowerPoint to PDF',
    description: 'Convert PPT and PPTX slides to PDF.',
    category: 'to-pdf',
    icon: 'file-powerpoint-outline',
    accentColor: PPT_ORANGE,
    keywords: ['ppt', 'pptx', 'slides', 'presentation', 'deck', 'powerpoint', 'pdf'],
    inputTypes: ['ppt', 'pptx'],
    minFiles: 1,
    maxFiles: 10,
    processingMode: 'remote',
    outputFormat: 'pdf',
    options: [],
    combine: false,
  },
  {
    id: 'excel-to-pdf',
    title: 'Excel to PDF',
    description: 'Convert XLS and XLSX spreadsheets to PDF.',
    category: 'to-pdf',
    icon: 'file-excel-outline',
    accentColor: EXCEL_GREEN,
    keywords: ['xls', 'xlsx', 'spreadsheet', 'sheet', 'table', 'excel', 'pdf'],
    inputTypes: ['xls', 'xlsx'],
    minFiles: 1,
    maxFiles: 10,
    processingMode: 'remote',
    outputFormat: 'pdf',
    options: [],
    combine: false,
  },
  {
    id: 'html-to-pdf',
    title: 'HTML to PDF',
    description: 'Render an HTML page as a PDF.',
    category: 'to-pdf',
    icon: 'language-html5',
    accentColor: HTML_AMBER,
    keywords: ['web', 'page', 'htm', 'website', 'html', 'pdf'],
    inputTypes: ['html'],
    minFiles: 1,
    maxFiles: 10,
    processingMode: 'remote',
    outputFormat: 'pdf',
    options: [],
    combine: false,
  },
  {
    id: 'text-to-pdf',
    title: 'Text to PDF',
    description: 'Turn plain .txt files into PDF.',
    category: 'to-pdf',
    icon: 'file-document-outline',
    accentColor: WORD_BLUE,
    keywords: ['txt', 'plain', 'notes', 'text', 'pdf'],
    inputTypes: ['txt'],
    minFiles: 1,
    maxFiles: 10,
    processingMode: 'remote',
    outputFormat: 'pdf',
    options: [],
    combine: false,
  },

  // ── Convert from PDF ────────────────────────────────────────────
  {
    id: 'pdf-to-jpg',
    title: 'PDF to JPG',
    description: 'Save a page, or every page, as images.',
    category: 'from-pdf',
    icon: 'file-image-outline',
    accentColor: IMAGE_VIOLET,
    keywords: ['image', 'picture', 'jpeg', 'png', 'photo', 'pages', 'pdf'],
    inputTypes: ['pdf'],
    minFiles: 1,
    maxFiles: 1,
    processingMode: 'remote',
    outputFormat: 'jpg',
    options: ['pdfPages'],
    combine: false,
  },
  {
    id: 'pdf-to-word',
    title: 'PDF to Word',
    description: 'Make PDFs editable as DOCX documents.',
    category: 'from-pdf',
    icon: 'file-word-outline',
    accentColor: WORD_BLUE,
    keywords: ['docx', 'doc', 'document', 'editable', 'word', 'pdf'],
    inputTypes: ['pdf'],
    minFiles: 1,
    maxFiles: 10,
    processingMode: 'remote',
    outputFormat: 'docx',
    options: [],
    combine: false,
  },
  {
    id: 'pdf-to-powerpoint',
    title: 'PDF to PowerPoint',
    description: 'Turn each page into a PPTX slide.',
    category: 'from-pdf',
    icon: 'file-powerpoint-outline',
    accentColor: PPT_ORANGE,
    keywords: ['ppt', 'pptx', 'slides', 'presentation', 'powerpoint', 'pdf'],
    inputTypes: ['pdf'],
    minFiles: 1,
    maxFiles: 10,
    processingMode: 'remote',
    outputFormat: 'pptx',
    options: [],
    combine: false,
  },
  {
    id: 'pdf-to-excel',
    title: 'PDF to Excel',
    description: 'Pull tables out of PDFs into XLSX.',
    category: 'from-pdf',
    icon: 'file-excel-outline',
    accentColor: EXCEL_GREEN,
    keywords: ['xls', 'xlsx', 'spreadsheet', 'table', 'excel', 'pdf'],
    inputTypes: ['pdf'],
    minFiles: 1,
    maxFiles: 10,
    processingMode: 'remote',
    outputFormat: 'xlsx',
    options: [],
    combine: false,
  },
  {
    id: 'pdf-to-pdfa',
    title: 'PDF to PDF/A',
    description: 'Archive-ready PDF/A for long-term storage.',
    category: 'from-pdf',
    icon: 'archive-outline',
    accentColor: ARCHIVE_TEAL,
    keywords: ['pdfa', 'archive', 'iso', 'long term', 'pdf'],
    inputTypes: ['pdf'],
    minFiles: 1,
    maxFiles: 10,
    processingMode: 'remote',
    outputFormat: 'pdf',
    options: [],
    combine: false,
  },
  {
    id: 'pdf-to-text',
    title: 'PDF to Text',
    description: 'Extract the plain text from PDFs.',
    category: 'from-pdf',
    icon: 'format-text',
    accentColor: ARCHIVE_TEAL,
    keywords: ['txt', 'extract', 'copy', 'text', 'pdf'],
    inputTypes: ['pdf'],
    minFiles: 1,
    maxFiles: 10,
    processingMode: 'remote',
    outputFormat: 'txt',
    options: [],
    combine: false,
  },

  // ── Image tools (on-device) ─────────────────────────────────────
  {
    id: 'png-to-jpg',
    title: 'PNG to JPG',
    description: 'Convert PNG images to JPG / JPEG.',
    category: 'image',
    icon: 'image-sync-outline',
    accentColor: IMAGE_VIOLET,
    keywords: ['jpeg', 'convert', 'photo', 'png', 'jpg', 'image'],
    inputTypes: ['png', 'webp'],
    minFiles: 1,
    maxFiles: 30,
    processingMode: 'local',
    outputFormat: 'jpg',
    options: ['quality'],
    combine: false,
  },
  {
    id: 'jpg-to-png',
    title: 'JPG to PNG',
    description: 'Lossless PNG copies of your photos.',
    category: 'image',
    icon: 'image-sync-outline',
    accentColor: IMAGE_VIOLET,
    keywords: ['jpeg', 'convert', 'lossless', 'transparent', 'png', 'jpg', 'image'],
    inputTypes: ['jpg', 'jpeg', 'webp'],
    minFiles: 1,
    maxFiles: 30,
    processingMode: 'local',
    outputFormat: 'png',
    options: [],
    combine: false,
  },
  {
    id: 'image-to-webp',
    title: 'Image to WebP',
    description: 'Modern, compact WebP images.',
    category: 'image',
    icon: 'image-auto-adjust',
    accentColor: IMAGE_VIOLET,
    keywords: ['webp', 'web', 'jpg', 'png', 'jpeg', 'convert', 'image'],
    inputTypes: ['jpg', 'jpeg', 'png'],
    minFiles: 1,
    maxFiles: 30,
    processingMode: 'local',
    outputFormat: 'webp',
    options: ['quality'],
    combine: false,
  },
  {
    id: 'compress-image',
    title: 'Compress Image',
    description: 'Reduce photo file size with a quality slider.',
    category: 'image',
    icon: 'image-size-select-small',
    accentColor: IMAGE_VIOLET,
    keywords: ['reduce', 'size', 'smaller', 'shrink', 'optimize', 'jpg', 'png', 'photo', 'image'],
    inputTypes: IMAGES,
    minFiles: 1,
    maxFiles: 30,
    processingMode: 'local',
    outputFormat: 'jpg',
    options: ['quality'],
    combine: false,
  },
];

export const POPULAR_TOOL_IDS = ['merge-pdf', 'split-pdf', 'pdf-to-word', 'jpg-to-pdf', 'word-to-pdf', 'compress-pdf'];

const BY_ID = new Map(TOOLS.map((t) => [t.id, t]));

export function getTool(id: string | undefined | null): Tool | undefined {
  return id ? BY_ID.get(id) : undefined;
}

export function popularTools(): Tool[] {
  return POPULAR_TOOL_IDS.map((id) => BY_ID.get(id)).filter((t): t is Tool => !!t);
}

export function toolsInCategory(category: ToolCategory): Tool[] {
  return TOOLS.filter((t) => t.category === category);
}

/** Tools that accept every one of these formats, and this many files. */
export function toolsForFiles(formats: FileFormat[]): Tool[] {
  if (formats.length === 0) return [];
  return TOOLS.filter(
    (t) =>
      formats.every((f) => t.inputTypes.includes(f)) &&
      // A single file can still start a multi-file tool (e.g. Merge) — the user adds the rest there.
      (formats.length <= t.maxFiles || t.combine),
  );
}

// ── Search ────────────────────────────────────────────────────────

const STOP_WORDS = new Set(['to', 'a', 'an', 'the', 'and', 'into', 'from', 'my', 'file', 'files', 'convert']);
const SYNONYMS: Record<string, string> = {
  jpeg: 'jpg',
  docx: 'word',
  doc: 'word',
  pptx: 'powerpoint',
  ppt: 'powerpoint',
  xlsx: 'excel',
  xls: 'excel',
  htm: 'html',
  photo: 'image',
  picture: 'image',
  combine: 'merge',
  join: 'merge',
};

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9/ ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function haystack(tool: Tool): string {
  return normalize(
    [tool.title, tool.description, tool.outputFormat, ...tool.inputTypes, ...tool.keywords, tool.category].join(' '),
  );
}

const HAYSTACKS = new Map(TOOLS.map((t) => [t.id, haystack(t)]));

export type SearchResult = { tool: Tool; score: number };

/** Live search across title, description, formats and keywords. Best matches first. */
export function searchTools(query: string): SearchResult[] {
  const phrase = normalize(query);
  if (!phrase) return [];
  const tokens = phrase
    .split(' ')
    .filter((t) => !STOP_WORDS.has(t))
    .map((t) => SYNONYMS[t] ?? t);
  if (tokens.length === 0) return [];

  const results: SearchResult[] = [];
  for (const tool of TOOLS) {
    const hay = HAYSTACKS.get(tool.id) ?? '';
    const title = normalize(tool.title);
    // Every meaningful word must appear somewhere (prefix match, so "comp" finds "compress").
    const words = hay.split(' ');
    // Word-start matches only, so "word" doesn't match "password".
    const allFound = tokens.every((tok) => words.some((w) => w.startsWith(tok)));
    if (!allFound) continue;

    let score = 10;
    if (title === phrase) score += 100;
    else if (title.startsWith(phrase)) score += 60;
    else if (title.includes(phrase)) score += 40;
    // Reward word order matching the title ("pdf word" → PDF to Word above Word to PDF).
    const titleWords = title.split(' ').filter((w) => !STOP_WORDS.has(w)).map((w) => SYNONYMS[w] ?? w);
    let lastIdx = -1;
    let inOrder = 0;
    for (const tok of tokens) {
      const idx = titleWords.findIndex((w, i) => i > lastIdx && w.startsWith(tok));
      if (idx >= 0) {
        inOrder += 1;
        lastIdx = idx;
      }
    }
    score += inOrder * 8;
    if (tokens.every((tok) => titleWords.some((w) => w.startsWith(tok)))) score += 15;
    results.push({ tool, score });
  }
  return results.sort((a, b) => b.score - a.score || a.tool.title.localeCompare(b.tool.title));
}
