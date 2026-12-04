import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCodeMetrics,
  formatSourceCode,
  validateSourceCode,
} from './codeTools';

test('calculateCodeMetrics counts lines, functions, branches, nesting, and todos', () => {
  const sample = `
// TODO: optimize
export function calc(x: number): number {
  if (x > 0) {
    return x * 2;
  }
  return 0;
}
`;
  const m = calculateCodeMetrics(sample);
  assert.equal(m.functions, 1);
  assert.equal(m.branches, 1);
  assert.equal(m.todos, 1);
  assert.equal(m.commentLines, 1);
  assert.equal(m.maxNesting, 2);
});

test('formatSourceCode cleans trailing spaces, tabs, and pretty-prints JSON', () => {
  const dirtyTs = '\tconst a = 1;   \r\n\r\n\r\nconst b = 2;\t\n\n';
  assert.equal(formatSourceCode(dirtyTs, 'TypeScript'), '  const a = 1;\n\nconst b = 2;\n');

  const dirtyJson = '{"b":1,"a":2}';
  assert.equal(formatSourceCode(dirtyJson, 'JSON'), '{\n  "b": 1,\n  "a": 2\n}\n');
});

test('validateSourceCode detects unbalanced brackets, unclosed comments, and JSON errors', () => {
  assert.equal(validateSourceCode('{"ok": true}', 'JSON').ok, true);
  assert.equal(validateSourceCode('{"ok": }', 'JSON').ok, false);

  assert.equal(validateSourceCode('export function f() { return [1, 2]; }', 'TypeScript').ok, true);
  const bad = validateSourceCode('export function f() {\n  return (1 + 2;\n}', 'TypeScript');
  assert.equal(bad.ok, false);
  assert.equal(bad.line, 3);
});
