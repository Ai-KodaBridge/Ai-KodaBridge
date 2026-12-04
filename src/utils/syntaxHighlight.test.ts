import assert from 'node:assert/strict';
import test from 'node:test';
import { tokenizeCode } from './syntaxHighlight.ts';

test('tokenizeCode highlights TypeScript keywords, types, functions, strings, numbers, and comments', () => {
  const code = `// Коментар\nexport function add(a: number, b: number): number {\n  return a + b + 10;\n}\nconst msg = "Привіт";`;
  const tokens = tokenizeCode(code, 'TypeScript');

  const reconstructed = tokens.map((t) => t.value).join('');
  assert.equal(reconstructed, code);

  assert.ok(tokens.some((t) => t.type === 'comment' && t.value === '// Коментар'));
  assert.ok(tokens.some((t) => t.type === 'keyword' && t.value === 'export'));
  assert.ok(tokens.some((t) => t.type === 'keyword' && t.value === 'function'));
  assert.ok(tokens.some((t) => t.type === 'function' && t.value === 'add'));
  assert.ok(tokens.some((t) => t.type === 'type' && t.value === 'number'));
  assert.ok(tokens.some((t) => t.type === 'number' && t.value === '10'));
  assert.ok(tokens.some((t) => t.type === 'string' && t.value === '"Привіт"'));
});

test('tokenizeCode highlights JSON keys, strings, booleans, and numbers faithfully', () => {
  const code = `{\n  "name": "kodabridge",\n  "port": 3000,\n  "active": true\n}`;
  const tokens = tokenizeCode(code, 'JSON');

  assert.equal(tokens.map((t) => t.value).join(''), code);
  assert.ok(tokens.some((t) => t.type === 'property' && t.value === '"name"'));
  assert.ok(tokens.some((t) => t.type === 'string' && t.value === '"kodabridge"'));
  assert.ok(tokens.some((t) => t.type === 'number' && t.value === '3000'));
  assert.ok(tokens.some((t) => t.type === 'number' && t.value === 'true'));
});

test('tokenizeCode highlights Python, CSS, HTML, and Markdown without dropping characters', () => {
  const samples: Array<[string, string]> = [
    ['Python', '# note\ndef greet(name: str):\n  return f"Hi {name}"'],
    ['CSS', '/* card */\n.btn { color: #2F81F7; padding: 8px; }'],
    ['HTML', '<!-- hero --><div class="box">Hello</div>'],
    ['Markdown', '# Title\nUse `npm run dev` with **KodaBridge**'],
  ];

  for (const [lang, sample] of samples) {
    const tokens = tokenizeCode(sample, lang);
    assert.equal(tokens.map((t) => t.value).join(''), sample);
    assert.ok(tokens.some((t) => t.type !== 'plain'));
  }
});
