const ALLOWED: Record<string, { mime: string[]; kind: 'pdf' | 'ole' | 'zip' | 'rtf' | 'text' | 'jpeg' | 'png' | 'webp' }> = {
  pdf: { mime: ['application/pdf'], kind: 'pdf' },
  doc: { mime: ['application/msword'], kind: 'ole' },
  docx: { mime: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'], kind: 'zip' },
  txt: { mime: ['text/plain'], kind: 'text' },
  rtf: { mime: ['application/rtf', 'text/rtf'], kind: 'rtf' },
  xls: { mime: ['application/vnd.ms-excel'], kind: 'ole' },
  xlsx: { mime: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], kind: 'zip' },
  csv: { mime: ['text/csv', 'application/csv', 'text/plain'], kind: 'text' },
  ppt: { mime: ['application/vnd.ms-powerpoint'], kind: 'ole' },
  pptx: { mime: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'], kind: 'zip' },
  jpg: { mime: ['image/jpeg'], kind: 'jpeg' },
  jpeg: { mime: ['image/jpeg'], kind: 'jpeg' },
  png: { mime: ['image/png'], kind: 'png' },
  webp: { mime: ['image/webp'], kind: 'webp' },
  zip: { mime: ['application/zip', 'application/x-zip-compressed'], kind: 'zip' },
  odt: { mime: ['application/vnd.oasis.opendocument.text'], kind: 'zip' },
  ods: { mime: ['application/vnd.oasis.opendocument.spreadsheet'], kind: 'zip' },
  odp: { mime: ['application/vnd.oasis.opendocument.presentation'], kind: 'zip' },
};

const BLOCKED_EXT = new Set([
  'exe', 'dll', 'bat', 'cmd', 'ps1', 'sh', 'js', 'mjs', 'vbs', 'msi', 'jar', 'com', 'scr',
  'docm', 'xlsm', 'pptm', 'dotm', 'xltm', 'potm', 'hta', 'lnk', 'iso', 'img',
]);

export type ValidatedLibraryFile = {
  extension: string;
  mimeType: string;
};

export function libraryExtension(filename: string): string {
  const base = String(filename || '').split(/[/\\]/).pop() || '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0 || dot === base.length - 1) return '';
  return base.slice(dot + 1).toLowerCase();
}

export function validateLibraryFile(
  filename: string,
  declaredMime: string,
  buffer: Buffer,
  allowedExtensions?: string[],
): ValidatedLibraryFile {
  const extension = libraryExtension(filename);
  if (!extension || BLOCKED_EXT.has(extension) || !ALLOWED[extension]) {
    throw new Error('This file type is not allowed');
  }
  if (allowedExtensions && !allowedExtensions.includes(extension)) {
    throw new Error('This file type is not allowed');
  }
  if (!buffer?.length) {
    throw new Error('The file is empty');
  }
  const rule = ALLOWED[extension];
  const mime = String(declaredMime || '').toLowerCase().split(';')[0].trim();
  if (mime && mime !== 'application/octet-stream' && !rule.mime.includes(mime)) {
    throw new Error('The file type does not match the file name');
  }
  if (!matchesKind(rule.kind, buffer)) {
    throw new Error('The file contents do not match the file type');
  }
  if (rule.kind === 'zip') {
    inspectZip(buffer, extension === 'zip');
  }
  return { extension, mimeType: rule.mime[0] };
}

function matchesKind(kind: string, buffer: Buffer): boolean {
  if (kind === 'pdf') return buffer.slice(0, 5).toString('latin1') === '%PDF-';
  if (kind === 'jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (kind === 'png') {
    return buffer.length > 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (kind === 'webp') {
    return buffer.slice(0, 4).toString('latin1') === 'RIFF' && buffer.slice(8, 12).toString('latin1') === 'WEBP';
  }
  if (kind === 'ole') {
    return buffer.length > 8 && buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0;
  }
  if (kind === 'zip') return buffer[0] === 0x50 && buffer[1] === 0x4b;
  if (kind === 'rtf') return buffer.slice(0, 5).toString('latin1').toLowerCase().startsWith('{\\rtf');
  if (kind === 'text') {
    if (buffer.includes(0)) return false;
    const sample = buffer.slice(0, Math.min(buffer.length, 512)).toString('utf8');
    if (sample.startsWith('MZ') || sample.startsWith('#!')) return false;
    return true;
  }
  return false;
}

export function inspectZip(buffer: Buffer, strictArchive: boolean): void {
  const entries = readZipEntries(buffer);
  if (!entries.length) throw new Error('The archive is empty or unreadable');
  if (entries.length > 400) throw new Error('The archive contains too many files');
  let uncompressed = 0;
  for (const entry of entries) {
    const name = entry.name.replace(/\\/g, '/');
    if (!name || name.startsWith('/') || name.includes('..') || /^[a-zA-Z]:/.test(name)) {
      throw new Error('The archive contains an unsafe path');
    }
    const ext = libraryExtension(name);
    if (BLOCKED_EXT.has(ext) || name.toLowerCase().includes('vbaproject.bin')) {
      throw new Error('The archive contains a blocked file');
    }
    if (strictArchive && ext === 'zip') {
      throw new Error('Nested archives are not allowed');
    }
    uncompressed += entry.uncompressedSize;
    if (uncompressed > 200 * 1024 * 1024) {
      throw new Error('The archive expands beyond the allowed size');
    }
    if (entry.compressedSize > 0 && entry.uncompressedSize / entry.compressedSize > 100) {
      throw new Error('The archive compression ratio is not allowed');
    }
  }
}

type ZipEntry = { name: string; compressedSize: number; uncompressedSize: number };

function readZipEntries(buffer: Buffer): ZipEntry[] {
  const eocd = findEocd(buffer);
  if (eocd < 0) throw new Error('The archive is unreadable');
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error('The archive is unreadable');
    }
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const name = buffer.slice(offset + 46, offset + 46 + nameLen).toString('utf8');
    entries.push({ name, compressedSize, uncompressedSize });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function findEocd(buffer: Buffer): number {
  const min = Math.max(0, buffer.length - 22 - 65535);
  for (let i = buffer.length - 22; i >= min; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) return i;
  }
  return -1;
}
