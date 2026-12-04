import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import JSZip from 'jszip';
import {
  buildAttachmentPromptContext,
  classifyAttachmentKind,
  extractArchiveContents,
  isGeminiMultimodalMime,
  isSafeInlineServeMime,
  processUploadedAttachment,
  resolveEffectiveMimeType,
  sanitizeAttachmentFilename,
} from './attachmentProcessor.ts';

test('classifyAttachmentKind and sanitizeAttachmentFilename detect photos, videos, archives, and code', () => {
  assert.equal(sanitizeAttachmentFilename('../../evil<script>.png'), 'evil_script_.png');
  assert.equal(classifyAttachmentKind('photo.jpg', 'image/jpeg'), 'image');
  assert.equal(classifyAttachmentKind('demo.mp4', 'video/mp4'), 'video');
  assert.equal(classifyAttachmentKind('voice.mp3', 'audio/mpeg'), 'audio');
  assert.equal(classifyAttachmentKind('bundle.zip', 'application/zip'), 'archive');
  assert.equal(classifyAttachmentKind('backup.tar.gz', 'application/gzip'), 'archive');
  assert.equal(classifyAttachmentKind('app.tsx', 'application/octet-stream'), 'code');
  assert.equal(classifyAttachmentKind('spec.pdf', 'application/pdf'), 'document');
  assert.equal(resolveEffectiveMimeType('index.ts', 'text/vnd.trolltech.linguist'), 'text/typescript');
});

test('isSafeInlineServeMime allows safe raster/video/audio/pdf and blocks SVG/HTML inline XSS', () => {
  assert.equal(isSafeInlineServeMime('image/png'), true);
  assert.equal(isSafeInlineServeMime('video/mp4'), true);
  assert.equal(isSafeInlineServeMime('audio/mpeg'), true);
  assert.equal(isSafeInlineServeMime('application/pdf'), true);
  assert.equal(isSafeInlineServeMime('image/svg+xml'), false);
  assert.equal(isSafeInlineServeMime('text/html'), false);
});

function buildRawTarBuffer(entries: Array<{ name: string; content: string }>): Buffer {
  const blocks: Buffer[] = [];
  for (const entry of entries) {
    const data = Buffer.from(entry.content, 'utf8');
    const header = Buffer.alloc(512, 0);
    header.write(entry.name, 0, Math.min(entry.name.length, 100), 'utf8');
    header.write('0000644\0', 100, 8, 'utf8');
    header.write('0000000\0', 108, 8, 'utf8');
    header.write('0000000\0', 116, 8, 'utf8');
    header.write(data.length.toString(8).padStart(11, '0') + '\0', 124, 12, 'utf8');
    header.write('0'.repeat(11) + '\0', 136, 12, 'utf8');
    header.write('0', 156, 1, 'utf8');
    blocks.push(header);
    const dataBlocks = Math.ceil(data.length / 512) * 512;
    if (dataBlocks > 0) {
      const padded = Buffer.alloc(dataBlocks, 0);
      data.copy(padded);
      blocks.push(padded);
    }
  }
  blocks.push(Buffer.alloc(1024, 0));
  return Buffer.concat(blocks);
}

test('extractArchiveContents unpacks zip safely and skips node_modules and __MACOSX', async () => {
  const zip = new JSZip();
  zip.file('src/index.ts', 'export const hello = "world";');
  zip.file('README.md', '# Sample Project');
  zip.file('__MACOSX/._README.md', 'meta');
  zip.file('node_modules/pkg/index.js', 'ignored');
  const buffer = await zip.generateAsync({ type: 'nodebuffer' });

  const res = await extractArchiveContents('project.zip', buffer);
  assert.equal(res.totalFiles, 2);
  assert.equal(res.archiveFiles['src/index.ts'], 'export const hello = "world";');
  assert.equal(res.archiveFiles['README.md'], '# Sample Project');
  assert.equal(res.archiveFiles['node_modules/pkg/index.js'], undefined);
  assert.ok(res.extractedText.includes('src/index.ts'));
});

test('extractArchiveContents blocks path traversal (zip-slip) and absolute paths in tar archives', async () => {
  const tarBuf = buildRawTarBuffer([
    { name: 'app/main.ts', content: 'console.log(1);' },
    { name: '../../etc/passwd', content: 'root:x:0:0:' },
    { name: '/etc/shadow', content: 'secret' },
  ]);

  const res = await extractArchiveContents('bundle.tar', tarBuf);
  assert.equal(res.totalFiles, 1);
  assert.equal(res.archiveFiles['app/main.ts'], 'console.log(1);');
  assert.equal(res.archiveFiles['etc/passwd'], undefined);
  assert.equal(res.archiveFiles['etc/shadow'], undefined);
});

test('extractArchiveContents unpacks gzipped text files safely', async () => {
  const gz = zlib.gzipSync(Buffer.from('{"ok":true,"count":42}', 'utf8'));
  const res = await extractArchiveContents('data.json.gz', gz);
  assert.equal(res.totalFiles, 1);
  assert.equal(res.archiveFiles['data.json'], '{"ok":true,"count":42}');
});

test('processUploadedAttachment and buildAttachmentPromptContext prepare Gemini inlineData and text context', async () => {
  const pngStub = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const videoStub = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]);
  const codeStub = Buffer.from('export function sum(a: number, b: number) { return a + b; }', 'utf8');

  const imgAtt = await processUploadedAttachment({
    roomId: 'ABC123',
    originalName: 'screen.png',
    mimeType: 'image/png',
    buffer: pngStub,
  });
  const vidAtt = await processUploadedAttachment({
    roomId: 'ABC123',
    originalName: 'clip.mp4',
    mimeType: 'video/mp4',
    buffer: videoStub,
  });
  const codeAtt = await processUploadedAttachment({
    roomId: 'ABC123',
    originalName: 'math.ts',
    mimeType: 'text/typescript',
    buffer: codeStub,
  });

  assert.equal(isGeminiMultimodalMime(imgAtt.mimeType), true);
  assert.equal(isGeminiMultimodalMime(vidAtt.mimeType), true);
  assert.equal(isGeminiMultimodalMime(codeAtt.mimeType), false);

  const built = buildAttachmentPromptContext([imgAtt, vidAtt, codeAtt]);
  assert.equal(built.hasMediaParts, true);
  assert.equal(built.inlineParts.length, 2);
  assert.equal(built.inlineParts[0].inlineData.mimeType, 'image/png');
  assert.equal(built.inlineParts[1].inlineData.mimeType, 'video/mp4');
  assert.ok(built.textContext.includes('export function sum'));
});
