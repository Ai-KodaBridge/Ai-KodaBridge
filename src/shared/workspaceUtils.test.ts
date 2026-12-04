import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFileTree,
  computeLineDiff,
  detectLanguage,
  expandSlashCommand,
  extractMentionedFilesFromPrompt,
  formatPairingCode,
  isSafeRelativePath,
  isValidGithubRepoSlug,
  isValidPairingCode,
  normalizeWorkspacePath,
  sanitizeGithubBranch,
  sanitizeProjectName,
  searchWorkspaceFiles,
} from './workspaceUtils';

test('normalizeWorkspacePath strips leading slashes and rejects traversal', () => {
  assert.equal(normalizeWorkspacePath('/src/App.tsx'), 'src/App.tsx');
  assert.equal(normalizeWorkspacePath('src\\utils\\math.ts'), 'src/utils/math.ts');
  assert.throws(() => normalizeWorkspacePath('../secret.txt'));
  assert.throws(() => normalizeWorkspacePath('src/../../etc/passwd'));
});

test('isSafeRelativePath validates path boundaries', () => {
  assert.equal(isSafeRelativePath('src/index.ts'), true);
  assert.equal(isSafeRelativePath('../outside.ts'), false);
  assert.equal(isSafeRelativePath('C:\\Windows\\system32'), false);
  assert.equal(isSafeRelativePath(''), false);
});

test('buildFileTree sorts folders before files alphabetically', () => {
  const tree = buildFileTree(['README.md', 'src/utils/math.ts', 'src/App.tsx', 'package.json']);
  assert.equal(tree[0].name, 'src');
  assert.equal(tree[0].type, 'folder');
  assert.equal(tree[1].name, 'package.json');
  assert.equal(tree[2].name, 'README.md');
  assert.equal(tree[0].children?.[0].name, 'utils');
  assert.equal(tree[0].children?.[1].name, 'App.tsx');
});

test('computeLineDiff accurately marks added, removed, and context lines', () => {
  const before = 'const a = 1;\nconst b = 2;';
  const after = 'const a = 1;\nconst b = 3;\nconst c = 4;';
  const diff = computeLineDiff(before, after);

  assert.equal(diff.some((d) => d.type === 'context' && d.content === 'const a = 1;'), true);
  assert.equal(diff.some((d) => d.type === 'removed' && d.content === 'const b = 2;'), true);
  assert.equal(diff.some((d) => d.type === 'added' && d.content === 'const b = 3;'), true);
  assert.equal(diff.some((d) => d.type === 'added' && d.content === 'const c = 4;'), true);
});

test('pairing code formatting and validation work cleanly', () => {
  assert.equal(formatPairingCode('ab-9k 2z99'), 'AB9K2Z');
  assert.equal(isValidPairingCode('AB9K2Z'), true);
  assert.equal(isValidPairingCode('AB9K2'), false);
});

test('detectLanguage and searchWorkspaceFiles identify matches', () => {
  assert.equal(detectLanguage('src/App.tsx'), 'TypeScript');
  assert.equal(detectLanguage('server.py'), 'Python');

  const matches = searchWorkspaceFiles(
    {
      'src/math.ts': 'export function add(a: number, b: number) {\n  return a + b;\n}',
      'README.md': 'Simple math module',
    },
    'function'
  );
  assert.equal(matches.length, 1);
  assert.equal(matches[0].path, 'src/math.ts');
  assert.equal(matches[0].line, 1);
});

test('extractMentionedFilesFromPrompt resolves @mentions by full path or basename', () => {
  const files = ['src/utils/math.ts', 'src/App.tsx', 'README.md'];
  const mentioned = extractMentionedFilesFromPrompt(
    'Перевір @src/utils/math.ts і @App.tsx будь ласка',
    files
  );
  assert.deepEqual(mentioned, ['src/utils/math.ts', 'src/App.tsx']);
});

test('expandSlashCommand expands /review, /test, and /arch with personas', () => {
  const review = expandSlashCommand('/review', 'src/App.tsx');
  assert.equal(review.command, '/review');
  assert.equal(review.suggestedPersona, 'security');
  assert.equal(review.text.includes('src/App.tsx'), true);

  const testCmd = expandSlashCommand('/test math', null);
  assert.equal(testCmd.command, '/test');
  assert.equal(testCmd.suggestedPersona, 'tester');

  const normal = expandSlashCommand('Привіт як справи', null);
  assert.equal(normal.command, null);
  assert.equal(normal.text, 'Привіт як справи');
});

test('isValidGithubRepoSlug, sanitizeGithubBranch, and sanitizeProjectName enforce safe inputs', () => {
  assert.equal(isValidGithubRepoSlug('facebook/react'), true);
  assert.equal(isValidGithubRepoSlug('my-org_1/repo.name-2'), true);
  assert.equal(isValidGithubRepoSlug('../evil/repo'), false);
  assert.equal(isValidGithubRepoSlug('onlyowner'), false);
  assert.equal(isValidGithubRepoSlug('owner/repo/extra'), false);

  assert.equal(sanitizeGithubBranch('feature/new-ui'), 'feature/new-ui');
  assert.equal(sanitizeGithubBranch('../bad'), 'main');
  assert.equal(sanitizeGithubBranch(''), 'main');

  assert.equal(sanitizeProjectName('  My\n<App>  '), 'My App');
});

