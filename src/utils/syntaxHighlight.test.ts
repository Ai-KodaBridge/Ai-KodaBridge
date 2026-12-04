import assert from 'node:assert/strict';
import test from 'node:test';
import { resolvePrismGrammarKey, tokenizeCode } from './syntaxHighlight.ts';

test('tokenizeCode via PrismJS highlights TypeScript keywords, types, functions, strings, numbers, and comments', () => {
  const code = `// Коментар\nexport function add(a: number, b: number): number {\n  return a + b + 10;\n}\nconst msg = "Привіт";`;
  const tokens = tokenizeCode(code, 'TypeScript', 'src/utils/math.ts');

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

test('tokenizeCode via PrismJS highlights TSX components and nested template strings accurately', () => {
  const code = `export const Badge = ({ label }: { label: string }) => (\n  <span className="tag">{\`ID-\${label}\`}</span>\n);`;
  const tokens = tokenizeCode(code, 'TypeScript', 'src/Badge.tsx');

  assert.equal(resolvePrismGrammarKey('TypeScript', 'src/Badge.tsx'), 'tsx');
  assert.equal(tokens.map((t) => t.value).join(''), code);
  assert.ok(tokens.some((t) => t.type === 'tag' && t.value.includes('span')));
  assert.ok(tokens.some((t) => t.type === 'property' && t.value === 'className'));
  assert.ok(tokens.some((t) => t.type === 'string' && t.value.includes('tag')));
});

test('tokenizeCode via PrismJS highlights JSON keys, strings, booleans, and numbers faithfully', () => {
  const code = `{\n  "name": "kodabridge",\n  "port": 3000,\n  "active": true\n}`;
  const tokens = tokenizeCode(code, 'JSON', 'package.json');

  assert.equal(tokens.map((t) => t.value).join(''), code);
  assert.ok(tokens.some((t) => t.type === 'property' && t.value === '"name"'));
  assert.ok(tokens.some((t) => t.type === 'string' && t.value === '"kodabridge"'));
  assert.ok(tokens.some((t) => t.type === 'number' && t.value === '3000'));
  assert.ok(tokens.some((t) => t.type === 'number' && t.value === 'true'));
});

test('tokenizeCode via PrismJS highlights Python, CSS, HTML, Markdown, Go, Rust, SQL, YAML, and Bash without dropping characters', () => {
  const samples: Array<[string, string, string]> = [
    ['Python', 'app.py', '# note\ndef greet(name: str):\n  return f"Hi {name}"'],
    ['CSS', 'styles.css', '/* card */\n.btn { color: #2F81F7; padding: 8px; }'],
    ['HTML', 'index.html', '<!-- hero --><div class="box">Hello</div>'],
    ['Markdown', 'README.md', '# Title\nUse `npm run dev` with **KodaBridge**'],
    ['Go', 'main.go', 'package main\nfunc main() { println("ok", 42) }'],
    ['Rust', 'lib.rs', 'pub fn sum(a: i32, b: i32) -> i32 { a + b }'],
    ['SQL', 'query.sql', 'SELECT id, name FROM users WHERE active = TRUE;'],
    ['YAML', 'config.yml', 'server:\n  port: 3000\n  enabled: true'],
    ['Bash', 'run.sh', '#!/usr/bin/env bash\necho "Starting" && npm run build'],
  ];

  for (const [lang, filePath, sample] of samples) {
    const tokens = tokenizeCode(sample, lang, filePath);
    assert.equal(tokens.map((t) => t.value).join(''), sample, `Character mismatch for ${lang}`);
    assert.ok(tokens.some((t) => t.type !== 'plain'), `Expected highlighted tokens for ${lang}`);
  }
});
