import test from 'node:test';
import assert from 'node:assert/strict';
import { isSafeHttpUrl, parseInlineMarkdown, parseMarkdownBlocks } from './markdownParser';

test('parseMarkdownBlocks parses headings, lists, paragraphs, and fenced code blocks', () => {
  const md = [
    '## Архітектура',
    'Ось рішення:',
    '- Крок 1',
    '- Крок 2',
    '```ts',
    'export const x: number = 42;',
    '```',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'list');
  assert.equal(blocks[3].type, 'code');
  if (blocks[3].type === 'code') {
    assert.equal(blocks[3].language, 'TypeScript');
    assert.equal(blocks[3].code, 'export const x: number = 42;');
  }
});

test('parseInlineMarkdown strips unsafe javascript: links and formats code/bold safely', () => {
  assert.equal(isSafeHttpUrl('https://example.com'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>'), false);

  const segments = parseInlineMarkdown(
    'Використай **TypeScript** та `const a = 1` і [клік](javascript:alert(1)) або [док](https://react.dev).'
  );
  assert.equal(segments.some((s) => s.type === 'bold' && s.value === 'TypeScript'), true);
  assert.equal(segments.some((s) => s.type === 'code' && s.value === 'const a = 1'), true);
  assert.equal(segments.some((s) => s.type === 'link' && s.href === 'https://react.dev'), true);
  assert.equal(segments.some((s) => s.type === 'link' && s.href.includes('javascript:')), false);
});
