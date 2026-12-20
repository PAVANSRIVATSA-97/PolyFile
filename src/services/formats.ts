export type FileFormat = 'png' | 'jpg' | 'jpeg' | 'webp' | 'pdf' | 'docx' | 'txt' | 'unknown';

export type ConversionEngine = 'local' | 'remote';

export type ConversionTarget = {
  format: Exclude<FileFormat, 'unknown'>;
  engine: ConversionEngine;
  /** Whether a quality slider makes sense for this target. */
  supportsQuality: boolean;
};

export const IMAGE_FORMATS: FileFormat[] = ['png', 'jpg', 'jpeg', 'webp'];

export const MIME_TYPES: Record<Exclude<FileFormat, 'unknown'>, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
};

export function getExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
}

export function detectFormat(name: string, mimeType?: string | null): FileFormat {
  const ext = getExtension(name);
  if ((['png', 'jpg', 'jpeg', 'webp', 'pdf', 'docx', 'txt'] as string[]).includes(ext)) {
    return ext as FileFormat;
  }
  switch (mimeType) {
    case 'image/png':
      return 'png';
    case 'image/jpeg':
      return 'jpg';
    case 'image/webp':
      return 'webp';
    case 'application/pdf':
      return 'pdf';
    case MIME_TYPES.docx:
      return 'docx';
    case 'text/plain':
      return 'txt';
    default:
      return 'unknown';
  }
}

export function isImage(format: FileFormat): boolean {
  return IMAGE_FORMATS.includes(format);
}

export function mimeFor(format: FileFormat): string {
  return format === 'unknown' ? 'application/octet-stream' : MIME_TYPES[format];
}

/** All conversions PolyFile supports for a given source format. */
export function getTargets(source: FileFormat): ConversionTarget[] {
  if (isImage(source)) {
    const imageTargets: ConversionTarget[] = (['png', 'jpg', 'jpeg', 'webp'] as const)
      .filter((f) => f !== source)
      .map((format) => ({ format, engine: 'local', supportsQuality: format !== 'png' }));
    return [...imageTargets, { format: 'pdf', engine: 'local', supportsQuality: false }];
  }
  switch (source) {
    case 'pdf':
      return [
        { format: 'docx', engine: 'remote', supportsQuality: false },
        { format: 'txt', engine: 'remote', supportsQuality: false },
        { format: 'png', engine: 'remote', supportsQuality: false },
      ];
    case 'docx':
      return [{ format: 'pdf', engine: 'remote', supportsQuality: false }];
    case 'txt':
      return [{ format: 'pdf', engine: 'remote', supportsQuality: false }];
    default:
      return [];
  }
}

export function iconFor(format: FileFormat): 'file-image-outline' | 'file-pdf-box' | 'file-word-outline' | 'file-document-outline' | 'file-outline' {
  if (isImage(format)) return 'file-image-outline';
  if (format === 'pdf') return 'file-pdf-box';
  if (format === 'docx') return 'file-word-outline';
  if (format === 'txt') return 'file-document-outline';
  return 'file-outline';
}
