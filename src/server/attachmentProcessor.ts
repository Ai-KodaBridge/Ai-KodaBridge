import crypto from 'node:crypto';
import path from 'node:path';
import zlib from 'node:zlib';
import JSZip from 'jszip';
import type { ArchiveEntrySummary, AttachmentKind, ChatAttachmentSummary } from '../shared/types.ts';
import { isSafeRelativePath, normalizeWorkspacePath } from '../shared/workspaceUtils.ts';

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25 MB per file
export const MAX_ATTACHMENTS_PER_MESSAGE = 8;
export const MAX_ARCHIVE_ENTRIES = 80;
export const MAX_ARCHIVE_UNCOMPRESSED_BYTES = 8 * 1024 * 1024; // 8 MB total safety cap
export const MAX_TEXT_EXTRACT_CHARS = 50_000;
export const MAX_INLINE_MEDIA_BYTES = 20 * 1024 * 1024; // 20 MB inline limit for Gemini

export interface StoredAttachment {
  id: string;
  roomId: string;
  name: string;
  mimeType: string;
  size: number;
  kind: AttachmentKind;
  buffer: Buffer;
  extractedText?: string;
  archiveFiles?: Record<string, string>;
  archiveEntries?: ArchiveEntrySummary[];
  archiveFileCount?: number;
  textPreview?: string;
  createdAt: number;
}

const MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.gz': 'application/gzip',
  '.tgz': 'application/gzip',
  '.tar': 'application/x-tar',
  '.json': 'application/json',
  '.md': 'text/markdown',
  '.txt': 'text/plain',
  '.log': 'text/plain',
  '.csv': 'text/csv',
  '.ts': 'text/typescript',
  '.tsx': 'text/typescript',
  '.js': 'text/javascript',
  '.jsx': 'text/javascript',
  '.py': 'text/x-python',
  '.html': 'text/html',
  '.css': 'text/css',
  '.xml': 'application/xml',
  '.yaml': 'text/yaml',
  '.yml': 'text/yaml',
  '.sql': 'application/sql',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const CODE_EXTENSIONS = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.go', '.rs', '.java', '.kt',
  '.swift', '.c', '.cpp', '.h', '.hpp', '.cs', '.php', '.rb', '.sh', '.bash', '.zsh',
  '.sql', '.html', '.htm', '.css', '.scss', '.sass', '.less', '.json', '.yaml', '.yml',
  '.toml', '.xml', '.md', '.mdx', '.ini', '.conf', '.env', '.txt', '.log', '.csv', '.tsv',
  '.vue', '.svelte', '.astro', '.dockerfile', '.gitignore',
]);

const ARCHIVE_EXTENSIONS = new Set(['.zip', '.tar', '.gz', '.tgz', '.rar', '.7z', '.bz2']);

const GEMINI_INLINE_MIME_PREFIXES = ['image/', 'video/', 'audio/'];
const GEMINI_INLINE_EXACT_MIMES = new Set(['application/pdf']);

const SAFE_INLINE_SERVE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/ogg',
  'audio/mp4',
  'audio/webm',
  'application/pdf',
]);

export function sanitizeAttachmentFilename(raw: string): string {
  const base = path.basename(String(raw || 'file').replace(/\\/g, '/'));
  const cleaned = base
    .replace(/[\0-\x1f<>:"/\\|?*]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  const safe = cleaned || 'attachment';
  return safe.length > 120 ? safe.slice(0, 120) : safe;
}

export function resolveEffectiveMimeType(filename: string, rawMimeType?: string): string {
  const ext = path.extname(filename).toLowerCase();
  const normalizedRaw = String(rawMimeType || '').split(';')[0].trim().toLowerCase();
  if (
    normalizedRaw &&
    normalizedRaw !== 'application/octet-stream' &&
    normalizedRaw !== 'binary/octet-stream' &&
    !(normalizedRaw === 'text/vnd.trolltech.linguist' && (ext === '.ts' || ext === '.tsx'))
  ) {
    return normalizedRaw;
  }
  return MIME_BY_EXT[ext] || normalizedRaw || 'application/octet-stream';
}

export function classifyAttachmentKind(filename: string, mimeType: string): AttachmentKind {
  const ext = path.extname(filename).toLowerCase();
  const lowerMime = mimeType.toLowerCase();

  if (lowerMime.startsWith('image/') || ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.bmp', '.avif'].includes(ext)) {
    return 'image';
  }
  if (lowerMime.startsWith('video/') || ['.mp4', '.m4v', '.webm', '.mov', '.mkv', '.avi'].includes(ext)) {
    return 'video';
  }
  if (lowerMime.startsWith('audio/') || ['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac'].includes(ext)) {
    return 'audio';
  }
  if (
    ARCHIVE_EXTENSIONS.has(ext) ||
    filename.toLowerCase().endsWith('.tar.gz') ||
    lowerMime.includes('zip') ||
    lowerMime.includes('gzip') ||
    lowerMime.includes('x-tar') ||
    lowerMime.includes('x-rar') ||
    lowerMime.includes('7z')
  ) {
    if (ext === '.docx') return 'document';
    return 'archive';
  }
  if (lowerMime === 'application/pdf' || ['.pdf', '.docx', '.doc', '.xlsx', '.pptx', '.rtf'].includes(ext)) {
    return 'document';
  }
  if (CODE_EXTENSIONS.has(ext) || lowerMime.startsWith('text/') || lowerMime === 'application/json' || lowerMime === 'application/xml') {
    return 'code';
  }
  return 'file';
}

export function isGeminiMultimodalMime(mimeType: string): boolean {
  const lower = mimeType.toLowerCase().split(';')[0].trim();
  if (lower === 'image/svg+xml') return false; // SVG is XML text, not raster image for inlineData
  if (GEMINI_INLINE_EXACT_MIMES.has(lower)) return true;
  return GEMINI_INLINE_MIME_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

export function isSafeInlineServeMime(mimeType: string): boolean {
  const lower = mimeType.toLowerCase().split(';')[0].trim();
  return SAFE_INLINE_SERVE_MIMES.has(lower);
}

export function looksLikeTextBuffer(buffer: Buffer): boolean {
  const sampleLen = Math.min(buffer.length, 4096);
  if (sampleLen === 0) return true;
  let suspicious = 0;
  for (let i = 0; i < sampleLen; i++) {
    const byte = buffer[i];
    if (byte === 0) return false;
    if (byte < 7 || (byte > 13 && byte < 32)) {
      suspicious++;
    }
  }
  return suspicious / sampleLen < 0.05;
}

function parseTarEntries(tarBuffer: Buffer): Array<{ path: string; data: Buffer }> {
  const out: Array<{ path: string; data: Buffer }> = [];
  let offset = 0;

  while (offset + 512 <= tarBuffer.length) {
    const header = tarBuffer.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;

    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const rawPrefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const rawSize = header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim();
    const typeFlag = String.fromCharCode(header[156] || 48);
    const size = rawSize ? parseInt(rawSize, 8) : 0;

    offset += 512;
    if (Number.isNaN(size) || size < 0 || offset + size > tarBuffer.length) {
      break;
    }

    const fullPath = rawPrefix ? `${rawPrefix}/${rawName}` : rawName;
    const data = tarBuffer.subarray(offset, offset + size);
    const paddedBlocks = Math.ceil(size / 512) * 512;
    offset += paddedBlocks;

    if ((typeFlag === '0' || typeFlag === '\0') && fullPath) {
      out.push({ path: fullPath, data });
    }
    if (out.length >= MAX_ARCHIVE_ENTRIES) break;
  }

  return out;
}

export async function extractArchiveContents(
  filename: string,
  buffer: Buffer
): Promise<{
  entries: ArchiveEntrySummary[];
  totalFiles: number;
  archiveFiles: Record<string, string>;
  extractedText: string;
  truncated: boolean;
}> {
  const lower = filename.toLowerCase();
  const entries: ArchiveEntrySummary[] = [];
  const archiveFiles: Record<string, string> = {};
  const textBlocks: string[] = [];
  let totalFiles = 0;
  let totalBytes = 0;
  let truncated = false;

  const pushExtractedFile = (rawPath: string, data: Uint8Array) => {
    const slashNorm = rawPath.replace(/\\/g, '/');
    if (!slashNorm || slashNorm.startsWith('/') || slashNorm.includes('../') || slashNorm === '..') {
      return;
    }
    const cleaned = slashNorm.replace(/^\.\//, '');
    if (!cleaned || !isSafeRelativePath(cleaned)) return;
    const safePath = normalizeWorkspacePath(cleaned);
    if (
      safePath.includes('node_modules/') ||
      safePath.includes('.git/') ||
      safePath.startsWith('__MACOSX/')
    ) {
      return;
    }

    totalFiles++;
    if (entries.length < 40) {
      entries.push({ path: safePath, size: data.byteLength });
    }

    if (entries.length > MAX_ARCHIVE_ENTRIES || totalBytes + data.byteLength > MAX_ARCHIVE_UNCOMPRESSED_BYTES) {
      truncated = true;
      return;
    }

    totalBytes += data.byteLength;
    const fileBuf = Buffer.from(data);
    if (fileBuf.length <= 200 * 1024 && looksLikeTextBuffer(fileBuf)) {
      const content = fileBuf.toString('utf8');
      archiveFiles[safePath] = content;
      if (textBlocks.join('\n').length < MAX_TEXT_EXTRACT_CHARS) {
        textBlocks.push(`--- [${filename}] ${safePath} (${fileBuf.length} Б) ---\n${content.slice(0, 6000)}`);
      } else {
        truncated = true;
      }
    }
  };

  if (lower.endsWith('.zip')) {
    const zip = await JSZip.loadAsync(buffer);
    const allNames = Object.keys(zip.files).sort();
    for (const entryName of allNames) {
      const obj = zip.files[entryName];
      if (!obj || obj.dir) continue;
      if (totalFiles >= MAX_ARCHIVE_ENTRIES) {
        truncated = true;
        break;
      }
      const bytes = await obj.async('uint8array');
      pushExtractedFile(entryName, bytes);
    }
  } else if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) {
    const gunzipped = zlib.gunzipSync(buffer, { maxOutputLength: MAX_ARCHIVE_UNCOMPRESSED_BYTES });
    const tarItems = parseTarEntries(gunzipped);
    for (const item of tarItems) {
      pushExtractedFile(item.path, item.data);
    }
  } else if (lower.endsWith('.tar')) {
    const tarItems = parseTarEntries(buffer);
    for (const item of tarItems) {
      pushExtractedFile(item.path, item.data);
    }
  } else if (lower.endsWith('.gz')) {
    const gunzipped = zlib.gunzipSync(buffer, { maxOutputLength: MAX_ARCHIVE_UNCOMPRESSED_BYTES });
    const innerName = filename.replace(/\.gz$/i, '') || 'extracted.txt';
    pushExtractedFile(innerName, gunzipped);
  } else {
    return {
      entries: [],
      totalFiles: 0,
      archiveFiles: {},
      extractedText: `Архів ${filename} (${Math.round(buffer.length / 1024)} КБ): формат наразі підтримується як вкладення-метадані (рекомендовано .zip або .tar.gz для автоматичного розпакування вмісту).`,
      truncated: false,
    };
  }

  const entryListText =
    entries.length > 0
      ? `Вміст архіву ${filename} (файлів: ${totalFiles}${truncated ? ', список частково скорочено' : ''}):\n` +
        entries.map((e) => `- ${e.path} (${e.size} Б)`).join('\n')
      : `Архів ${filename} порожній або не містить безпечних текстових файлів.`;

  const extractedText = [entryListText, ...textBlocks].join('\n\n').slice(0, MAX_TEXT_EXTRACT_CHARS);

  return {
    entries,
    totalFiles,
    archiveFiles,
    extractedText,
    truncated,
  };
}

async function extractDocxText(buffer: Buffer): Promise<string> {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const docXml = zip.files['word/document.xml'];
    if (!docXml) return '';
    const xml = await docXml.async('string');
    const plain = xml
      .replace(/<\/w:p>/g, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s+/g, '\n')
      .trim();
    return plain.slice(0, MAX_TEXT_EXTRACT_CHARS);
  } catch {
    return '';
  }
}

export async function processUploadedAttachment(params: {
  id?: string;
  roomId: string;
  originalName: string;
  mimeType?: string;
  buffer: Buffer;
}): Promise<StoredAttachment> {
  const id = params.id || crypto.randomUUID().slice(0, 12);
  const name = sanitizeAttachmentFilename(params.originalName);
  const mimeType = resolveEffectiveMimeType(name, params.mimeType);
  const kind = classifyAttachmentKind(name, mimeType);
  const size = params.buffer.length;

  let extractedText: string | undefined;
  let archiveFiles: Record<string, string> | undefined;
  let archiveEntries: ArchiveEntrySummary[] | undefined;
  let archiveFileCount: number | undefined;
  let textPreview: string | undefined;

  if (kind === 'archive') {
    const archive = await extractArchiveContents(name, params.buffer);
    extractedText = archive.extractedText;
    archiveFiles = archive.archiveFiles;
    archiveEntries = archive.entries;
    archiveFileCount = archive.totalFiles;
    textPreview = archive.entries.slice(0, 3).map((e) => e.path).join(', ');
  } else if (name.toLowerCase().endsWith('.docx')) {
    const docText = await extractDocxText(params.buffer);
    if (docText) {
      extractedText = docText;
      textPreview = docText.slice(0, 180);
    }
  } else if ((kind === 'code' || mimeType === 'image/svg+xml' || looksLikeTextBuffer(params.buffer)) && kind !== 'image' && kind !== 'video' && kind !== 'audio' && mimeType !== 'application/pdf') {
    const text = params.buffer.toString('utf8').slice(0, MAX_TEXT_EXTRACT_CHARS);
    extractedText = text;
    textPreview = text.replace(/\s+/g, ' ').trim().slice(0, 180);
  } else if (mimeType === 'image/svg+xml') {
    const svgText = params.buffer.toString('utf8').slice(0, MAX_TEXT_EXTRACT_CHARS);
    extractedText = svgText;
    textPreview = 'SVG векторне зображення';
  }

  return {
    id,
    roomId: params.roomId,
    name,
    mimeType,
    size,
    kind,
    buffer: params.buffer,
    extractedText,
    archiveFiles,
    archiveEntries,
    archiveFileCount,
    textPreview,
    createdAt: Date.now(),
  };
}

export function toAttachmentSummary(att: StoredAttachment): ChatAttachmentSummary {
  return {
    id: att.id,
    name: att.name,
    mimeType: att.mimeType,
    size: att.size,
    kind: att.kind,
    previewUrl: `/api/rooms/${encodeURIComponent(att.roomId)}/attachments/${encodeURIComponent(att.id)}`,
    ...(att.archiveEntries ? { archiveEntries: att.archiveEntries } : {}),
    ...(att.archiveFileCount !== undefined ? { archiveFileCount: att.archiveFileCount } : {}),
    ...(att.textPreview ? { textPreview: att.textPreview } : {}),
  };
}

export function buildAttachmentPromptContext(attachments: StoredAttachment[]): {
  textContext: string;
  inlineParts: Array<{ inlineData: { mimeType: string; data: string } }>;
  hasMediaParts: boolean;
} {
  if (attachments.length === 0) {
    return { textContext: '', inlineParts: [], hasMediaParts: false };
  }

  const textSections: string[] = [];
  const inlineParts: Array<{ inlineData: { mimeType: string; data: string } }> = [];

  for (const att of attachments) {
    const sizeKb = Math.max(1, Math.round(att.size / 1024));
    if (isGeminiMultimodalMime(att.mimeType) && att.buffer.length <= MAX_INLINE_MEDIA_BYTES) {
      inlineParts.push({
        inlineData: {
          mimeType: att.mimeType,
          data: att.buffer.toString('base64'),
        },
      });
      textSections.push(
        `[Прикріплений медіа-файл: ${att.name} · ${att.mimeType} · ${sizeKb} КБ]`
      );
    } else if (att.extractedText) {
      textSections.push(
        `=== Прикріплений файл: ${att.name} (${att.mimeType}, ${sizeKb} КБ) ===\n${att.extractedText}`
      );
    } else {
      textSections.push(
        `[Прикріплений файл: ${att.name} · ${att.mimeType} · ${sizeKb} КБ (бінарний файл без текстового вмісту)]`
      );
    }
  }

  return {
    textContext: textSections.join('\n\n'),
    inlineParts,
    hasMediaParts: inlineParts.length > 0,
  };
}
