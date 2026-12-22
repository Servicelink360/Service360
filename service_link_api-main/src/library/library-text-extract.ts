import { inflateRawSync, inflateSync } from 'zlib';

const MAX_TEXT = 400_000;
const MAX_ENTRY = 8 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 80;

export function extractLibraryText(fileName: string, buffer: Buffer): string {
  const ext = extensionOf(fileName);
  try {
    if (ext === 'txt' || ext === 'csv') return clip(decodeText(buffer));
    if (ext === 'rtf') return clip(rtfText(decodeText(buffer)));
    if (ext === 'docx' || ext === 'xlsx' || ext === 'pptx' || ext === 'odt' || ext === 'ods' || ext === 'odp') {
      return clip(officeText(ext, buffer));
    }
    if (ext === 'pdf') return clip(pdfText(buffer).replace(/[^\x09\x0a\x0d\x20-\x7e]/g, ' '));
    if (ext === 'doc' || ext === 'xls' || ext === 'ppt') return clip(oleText(buffer));
    if (ext === 'zip') return clip(zipArchiveText(buffer));
  } catch {
    return '';
  }
  return '';
}

function repairSpacedLetters(text: string): string {
  return text.replace(/(^|\s)((?:[A-Za-z0-9]\s+){2,}[A-Za-z0-9])(?=\s|$)/g, (_match, lead: string, run: string) => (
    `${lead}${run.replace(/\s+/g, '')}`
  ));
}

export function cleanSearchText(text: string): string {
  const cleaned = String(text || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\b[a-z]{2}-[A-Z]{2}\b/g, ' ')
    .replace(/\/(?:Lang|Metadata|StructTreeRoot|MarkInfo|ViewerPreferences)\b/g, ' ')
    .replace(/\b(?:WinAnsiEncoding|Identity-H|Identity-V|MacRomanEncoding|FlateDecode|DCTDecode)\b/g, ' ')
    .replace(/\b[\w .'-]{1,40}![A-Z]{1,3}\d+\b/g, ' ')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[|{}[\]\\]{2,}/g, ' ')
    .trim();
  return repairSpacedLetters(cleaned);
}

export function contentSnippet(text: string, query: string): string {
  const haystack = cleanSearchText(text);
  const tokens = queryTokens(query);
  if (!haystack || !tokens.length) return '';
  const lower = haystack.toLowerCase();
  let at = -1;
  let length = 0;
  for (const token of tokens) {
    const found = lower.indexOf(token.toLowerCase());
    if (found >= 0 && (at < 0 || found < at)) {
      at = found;
      length = token.length;
    }
  }
  if (at < 0) return '';
  const start = Math.max(0, at - 36);
  const end = Math.min(haystack.length, at + length + 140);
  const piece = haystack
    .slice(start, end)
    .replace(/[^\u0020-\u007e\u00a0-\u024f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return `${start > 0 ? '…' : ''}${piece}${end < haystack.length ? '…' : ''}`;
}

export function queryTokens(query: string): string[] {
  return String(query || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/i)
    .filter(Boolean)
    .slice(0, 12);
}

function extensionOf(fileName: string): string {
  const base = String(fileName || '').split(/[/\\]/).pop() || '';
  const dot = base.lastIndexOf('.');
  return dot >= 0 ? base.slice(dot + 1).toLowerCase() : '';
}

function clip(text: string): string {
  return String(text || '')
    .replace(/\u0000/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
    .slice(0, MAX_TEXT);
}

function decodeText(buffer: Buffer): string {
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) return buffer.slice(2).toString('utf16le');
  if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
    const swapped = Buffer.alloc(buffer.length - 2);
    for (let i = 2; i + 1 < buffer.length; i += 2) {
      swapped[i - 2] = buffer[i + 1];
      swapped[i - 1] = buffer[i];
    }
    return swapped.toString('utf16le');
  }
  const utf8 = buffer.toString('utf8');
  if (!utf8.includes('\uFFFD')) return utf8;
  return buffer.toString('latin1');
}

function rtfText(rtf: string): string {
  return rtf
    .replace(/\\'[0-9a-fA-F]{2}/g, (match) => String.fromCharCode(parseInt(match.slice(2), 16)))
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\tab/g, ' ')
    .replace(/\\[a-z]+-?\d* ?/gi, '')
    .replace(/[{}]/g, ' ')
    .replace(/\\\\/g, '\\');
}

function officeText(ext: string, buffer: Buffer): string {
  const entries = readZipEntries(buffer);
  const wanted = entries.filter((entry) => officeEntry(ext, entry.name));
  const parts: string[] = [];
  for (const entry of wanted.slice(0, MAX_ZIP_ENTRIES)) {
    const data = readZipEntry(buffer, entry);
    if (!data) continue;
    parts.push(xmlText(data.toString('utf8')));
  }
  return parts.join('\n');
}

function officeEntry(ext: string, name: string): boolean {
  const path = name.replace(/\\/g, '/').toLowerCase();
  if (path.endsWith('/')) return false;
  if (ext === 'docx') return /^word\/(document|header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/.test(path);
  if (ext === 'xlsx') return path === 'xl/sharedstrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(path) || path === 'xl/workbook.xml';
  if (ext === 'pptx') return /^ppt\/(slides\/slide\d+|notesslides\/notesslide\d+)\.xml$/.test(path);
  return path === 'content.xml' || path === 'meta.xml';
}

function xmlText(xml: string): string {
  return decodeXml(
    xml
      .replace(/<w:tab\b[^>]*\/>/gi, ' ')
      .replace(/<w:br\b[^>]*\/>/gi, '\n')
      .replace(/<\/(w:p|a:p|text:p|table:table-row)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  );
}

function decodeXml(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)));
}

function zipArchiveText(buffer: Buffer): string {
  const entries = readZipEntries(buffer);
  const parts: string[] = [];
  let used = 0;
  for (const entry of entries.slice(0, MAX_ZIP_ENTRIES)) {
    parts.push(entry.name);
    const ext = extensionOf(entry.name);
    if (!['txt', 'csv', 'rtf', 'docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'pdf', 'doc', 'xls', 'ppt'].includes(ext)) continue;
    if (entry.uncompressedSize > MAX_ENTRY) continue;
    const data = readZipEntry(buffer, entry);
    if (!data) continue;
    used += data.length;
    if (used > MAX_ENTRY * 2) break;
    const inner = extractLibraryText(entry.name, data);
    if (inner) parts.push(inner);
  }
  return parts.join('\n');
}

function pdfText(buffer: Buffer): string {
  const raw = buffer.toString('latin1');
  const parts: string[] = [];
  const streamRe = /stream\r?\n/g;
  let match: RegExpExecArray | null;
  while ((match = streamRe.exec(raw))) {
    const start = match.index + match[0].length;
    const end = raw.indexOf('endstream', start);
    if (end < 0) break;
    const dict = raw.slice(Math.max(0, match.index - 400), match.index);
    let payload = buffer.subarray(start, end);
    if (payload.length && payload[payload.length - 1] === 0x0a) payload = payload.subarray(0, payload.length - 1);
    if (payload.length && payload[payload.length - 1] === 0x0d) payload = payload.subarray(0, payload.length - 1);
    if (/\/FlateDecode/.test(dict)) {
      payload = inflatePdf(payload);
      if (!payload) continue;
    } else if (/\/Filter/.test(dict)) {
      continue;
    }
    const content = payload.toString('latin1');
    if (skipPdfStream(dict, content)) continue;
    parts.push(pdfStrings(content));
  }
  if (!parts.length && !mostlyBinary(raw)) parts.push(pdfStrings(raw));
  return parts.join('\n');
}

function skipPdfStream(dict: string, content: string): boolean {
  if (/\/Subtype\s*\/Image\b/.test(dict) || /\/FontFile\d?\b/.test(dict) || /\/Length1\b/.test(dict)) return true;
  if (content.includes('BT')) return false;
  if (mostlyBinary(content)) return true;
  return !/(?:^|[^A-Za-z])(?:Tj|TJ)(?:[^A-Za-z]|$)/.test(content) && !content.includes('(');
}

function mostlyBinary(content: string): boolean {
  const length = Math.min(content.length, 8000);
  if (!length) return true;
  let bad = 0;
  for (let i = 0; i < length; i++) {
    const code = content.charCodeAt(i);
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code <= 126)) continue;
    bad += 1;
  }
  return bad / length > 0.08;
}

function inflatePdf(payload: Buffer): Buffer | null {
  try {
    return inflateSync(payload);
  } catch {
    try {
      return inflateRawSync(payload);
    } catch {
      return null;
    }
  }
}

function pdfStrings(content: string): string {
  const parts: string[] = [];
  let index = 0;
  while (index < content.length) {
    const ch = content[index];
    if (ch === '(') {
      const literal = readPdfLiteral(content, index);
      if (!literal) {
        index += 1;
        continue;
      }
      const operator = pdfOperator(content, literal.next);
      if ((operator === 'Tj' || operator === "'" || operator === '"') && usablePdfText(literal.value)) parts.push(literal.value);
      index = literal.next;
      continue;
    }
    if (ch === '[') {
      const array = readPdfTJ(content, index);
      if (array && pdfOperator(content, array.next) === 'TJ' && usablePdfText(array.value)) {
        parts.push(array.value);
        index = array.next;
        continue;
      }
      index += 1;
      continue;
    }
    if (ch === '<' && content[index + 1] !== '<') {
      const hex = readPdfHex(content, index);
      if (hex) {
        if (pdfOperator(content, hex.next) === 'Tj' && usablePdfText(hex.value)) parts.push(hex.value);
        index = hex.next;
        continue;
      }
    }
    index += 1;
  }
  if (parts.length) return parts.join(' ');

  index = 0;
  while (index < content.length) {
    if (content[index] !== '(') {
      index += 1;
      continue;
    }
    const literal = readPdfLiteral(content, index);
    if (!literal) {
      index += 1;
      continue;
    }
    if (usablePdfText(literal.value)) parts.push(literal.value);
    index = literal.next;
  }
  return parts.join(' ');
}

function usablePdfText(value: string): boolean {
  const text = String(value || '');
  if (!text.trim()) return false;
  let bad = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code <= 126)) continue;
    bad += 1;
  }
  return bad / text.length < 0.12;
}

function readPdfLiteral(content: string, start: number): { value: string; next: number } | null {
  let index = start + 1;
  let raw = '';
  while (index < content.length) {
    const ch = content[index];
    if (ch === '\\') {
      raw += ch + (content[index + 1] || '');
      index += 2;
      continue;
    }
    if (ch === ')') return { value: unescapePdf(raw), next: index + 1 };
    raw += ch;
    index += 1;
  }
  return null;
}

function readPdfHex(content: string, start: number): { value: string; next: number } | null {
  const end = content.indexOf('>', start + 1);
  if (end < 0) return null;
  return { value: hexText(content.slice(start + 1, end)), next: end + 1 };
}

function readPdfTJ(content: string, start: number): { value: string; next: number } | null {
  let index = start + 1;
  let out = '';
  while (index < content.length) {
    const ch = content[index];
    if (ch === ']') return { value: out, next: index + 1 };
    if (ch === '(') {
      const literal = readPdfLiteral(content, index);
      if (!literal) return null;
      out += literal.value;
      index = literal.next;
      continue;
    }
    if (ch === '<' && content[index + 1] !== '<') {
      const hex = readPdfHex(content, index);
      if (!hex) return null;
      out += hex.value;
      index = hex.next;
      continue;
    }
    if (ch === '-' || ch === '.' || (ch >= '0' && ch <= '9')) {
      const number = readPdfNumber(content, index);
      if (number.value <= -120) out += ' ';
      index = number.next;
      continue;
    }
    index += 1;
  }
  return null;
}

function readPdfNumber(content: string, start: number): { value: number; next: number } {
  let index = start;
  if (content[index] === '-' || content[index] === '+') index += 1;
  while (index < content.length && ((content[index] >= '0' && content[index] <= '9') || content[index] === '.')) index += 1;
  return { value: Number(content.slice(start, index)), next: index };
}

function pdfOperator(content: string, start: number): string {
  let index = start;
  while (index < content.length && (content[index] === ' ' || content[index] === '\n' || content[index] === '\r' || content[index] === '\t')) index += 1;
  if (content[index] === "'" || content[index] === '"') return content[index];
  let end = index;
  while (end < content.length && /[A-Za-z*]/.test(content[end])) end += 1;
  return content.slice(index, end);
}

function hexText(hex: string): string {
  const hexDigits = hex.replace(/\s+/g, '');
  if (hexDigits.length < 2 || hexDigits.length % 2) return '';
  return Buffer.from(hexDigits, 'hex').toString('latin1').replace(/[^\x09\x0a\x0d\x20-\x7e]/g, ' ');
}

function unescapePdf(value: string): string {
  return value
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)))
    .replace(/\\(.)/g, '$1');
}

function oleText(buffer: Buffer): string {
  const parts: string[] = [];
  let ascii = '';
  for (let i = 0; i < buffer.length; i++) {
    const code = buffer[i];
    if (code >= 32 && code < 127) ascii += String.fromCharCode(code);
    else {
      if (ascii.length >= 4) parts.push(ascii);
      ascii = '';
    }
  }
  if (ascii.length >= 4) parts.push(ascii);

  let wide = '';
  for (let i = 0; i + 1 < buffer.length; i += 2) {
    const code = buffer[i] | (buffer[i + 1] << 8);
    if (buffer[i + 1] === 0 && code >= 32 && code < 127) wide += String.fromCharCode(code);
    else {
      if (wide.length >= 4) parts.push(wide);
      wide = '';
    }
  }
  if (wide.length >= 4) parts.push(wide);
  return parts.join(' ');
}

type ZipEntry = {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
};

function readZipEntries(buffer: Buffer): ZipEntry[] {
  const eocd = findEocd(buffer);
  if (eocd < 0) return [];
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count && i < 400; i++) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.slice(offset + 46, offset + 46 + nameLen).toString('utf8');
    entries.push({ name, method, compressedSize, uncompressedSize, localOffset });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function readZipEntry(buffer: Buffer, entry: ZipEntry): Buffer | null {
  if (entry.uncompressedSize > MAX_ENTRY || entry.compressedSize > MAX_ENTRY) return null;
  const local = entry.localOffset;
  if (local + 30 > buffer.length || buffer.readUInt32LE(local) !== 0x04034b50) return null;
  const nameLen = buffer.readUInt16LE(local + 26);
  const extraLen = buffer.readUInt16LE(local + 28);
  const start = local + 30 + nameLen + extraLen;
  const end = start + entry.compressedSize;
  if (end > buffer.length) return null;
  const payload = buffer.subarray(start, end);
  if (entry.method === 0) return Buffer.from(payload);
  if (entry.method !== 8) return null;
  try {
    const inflated = inflateRawSync(payload);
    if (inflated.length > MAX_ENTRY) return null;
    return inflated;
  } catch {
    return null;
  }
}

function findEocd(buffer: Buffer): number {
  const min = Math.max(0, buffer.length - 22 - 65535);
  for (let i = buffer.length - 22; i >= min; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) return i;
  }
  return -1;
}
