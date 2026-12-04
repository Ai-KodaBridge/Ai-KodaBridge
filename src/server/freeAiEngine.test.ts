import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseAiActionFromText,
  runLocalCodeEngine,
  type WorkspaceToolCallbacks,
} from './freeAiEngine';

test('parseAiActionFromText parses fenced JSON tool calls and plain answers', () => {
  const fenced = parseAiActionFromText(
    '```json\n{"tool":"read_file","args":{"path":"src/index.ts"}}\n```'
  );
  assert.equal(fenced.type, 'tool');
  assert.equal(fenced.toolName, 'read_file');
  assert.equal(fenced.args?.path, 'src/index.ts');

  const plain = parseAiActionFromText('Все готово, файл оновлено.');
  assert.equal(plain.type, 'final');
  assert.equal(plain.text, 'Все готово, файл оновлено.');
});

test('runLocalCodeEngine reads and edits files deterministically without API keys', async () => {
  const files: Record<string, string> = {
    'src/utils/math.ts': 'export function add(a: number, b: number): number {\n  return a + b;\n}\n',
  };

  const io: WorkspaceToolCallbacks = {
    activeFilePath: 'src/utils/math.ts',
    filePaths: Object.keys(files),
    listFiles: async () => Object.keys(files),
    readFile: async (p) => ({ path: p, content: files[p] }),
    editFile: async (p, content) => {
      files[p] = content;
      return { path: p };
    },
    createFile: async (p, content) => {
      files[p] = content;
      return { path: p };
    },
    deleteFile: async (p) => {
      delete files[p];
      return { path: p };
    },
    searchFiles: async () => [],
  };

  const res = await runLocalCodeEngine('Додай функцію multiply у src/utils/math.ts', io);
  assert.equal(res.editedPaths.includes('src/utils/math.ts'), true);
  assert.equal(files['src/utils/math.ts'].includes('export function multiply'), true);
  assert.equal(res.toolSteps.length, 2);

  const createRes = await runLocalCodeEngine('Створи файл src/utils/text.ts з функцією slugify', io);
  assert.equal(createRes.editedPaths.includes('src/utils/text.ts'), true);
  assert.equal(files['src/utils/text.ts'].includes('export function slugify'), true);

  const greetRes = await runLocalCodeEngine('Привіт, хто ти?', io);
  assert.equal(greetRes.text.includes('KodaBridge'), true);
  assert.equal(greetRes.editedPaths.length, 0);
});
