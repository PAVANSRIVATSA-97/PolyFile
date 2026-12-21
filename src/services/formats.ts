export type FileFormat =
  | 'png'
  | 'jpg'
  | 'jpeg'
  | 'webp'
  | 'pdf'
  | 'doc'
  | 'docx'
  | 'ppt'
  | 'pptx'
  | 'xls'
  | 'xlsx'
  | 'html'
  | 'txt'
  | 'zip'
  | 'unknown';

export type KnownFormat = Exclude<FileFormat, 'unknown'>;

export const IMAGE_FORMATS: FileFormat[] = ['png', 'jpg', 'jpeg', 'webp'];

export const MIME_TYPES: Record<KnownFormat, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  html: 'text/html',
  txt: 'text/plain',
  zip: 'application/zip',
};

const KNOWN = Object.keys(MIME_TYPES) as KnownFormat[];

export function getExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
}

export function detectFormat(name: string, mimeType?: string | null): FileFormat {
  const ext = getExtension(name);
  if (ext === 'htm') return 'html';
  if ((KNOWN as string[]).includes(ext)) return ext as FileFormat;
  if (!mimeType) return 'unknown';
  if (mimeType === 'image/jpeg') return 'jpg';
  const match = KNOWN.find((f) => MIME_TYPES[f] === mimeType);
  return match ?? 'unknown';
}

export function isImage(format: FileFormat): boolean {
  return IMAGE_FORMATS.includes(format);
}

export function mimeFor(format: FileFormat): string {
  return format === 'unknown' ? 'application/octet-stream' : MIME_TYPES[format];
}

/** Human label for a badge, e.g. "DOCX". JPEG and JPG read the same to users. */
export function formatLabel(format: FileFormat | 'mixed'): string {
  if (format === 'jpeg') return 'JPG';
  return format.toUpperCase();
}

export type FormatFilter = 'all' | 'pdf' | 'word' | 'office' | 'images' | 'html';

export const FORMAT_FILTERS: { key: FormatFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'pdf', label: 'PDF' },
  { key: 'word', label: 'Word' },
  { key: 'office', label: 'Office' },
  { key: 'images', label: 'Images' },
  { key: 'html', label: 'HTML' },
];

export function matchesFilter(format: FileFormat, filter: FormatFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'pdf':
      return format === 'pdf';
    case 'word':
      return format === 'doc' || format === 'docx' || format === 'txt';
    case 'office':
      return format === 'ppt' || format === 'pptx' || format === 'xls' || format === 'xlsx';
    case 'images':
      return isImage(format);
    case 'html':
      return format === 'html';
  }
}

export type FormatIcon =
  | 'file-image-outline'
  | 'file-pdf-box'
  | 'file-word-outline'
  | 'file-powerpoint-outline'
  | 'file-excel-outline'
  | 'language-html5'
  | 'file-document-outline'
  | 'folder-zip-outline'
  | 'file-outline';

export function iconFor(format: FileFormat): FormatIcon {
  if (isImage(format)) return 'file-image-outline';
  switch (format) {
    case 'pdf':
      return 'file-pdf-box';
    case 'doc':
    case 'docx':
      return 'file-word-outline';
    case 'ppt':
    case 'pptx':
      return 'file-powerpoint-outline';
    case 'xls':
    case 'xlsx':
      return 'file-excel-outline';
    case 'html':
      return 'language-html5';
    case 'txt':
      return 'file-document-outline';
    case 'zip':
      return 'folder-zip-outline';
    default:
      return 'file-outline';
  }
}
