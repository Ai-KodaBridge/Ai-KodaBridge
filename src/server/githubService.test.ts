import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertValidGithubRepo,
  encodeGithubFilePath,
  shouldImportGithubBlob,
  writeGithubFile,
} from './githubService.ts';

test('assertValidGithubRepo and encodeGithubFilePath enforce safe GitHub parameters', () => {
  assert.deepEqual(assertValidGithubRepo('vercel/next.js'), {
    owner: 'vercel',
    repo: 'next.js',
    slug: 'vercel/next.js',
  });
  assert.throws(() => assertValidGithubRepo('bad-slug'));
  assert.throws(() => assertValidGithubRepo('../evil/repo'));

  assert.equal(encodeGithubFilePath('src/utils/math helper.ts'), 'src/utils/math%20helper.ts');
  assert.throws(() => encodeGithubFilePath('../secret.env'));
});

test('shouldImportGithubBlob filters node_modules, binary assets, and oversized files', () => {
  assert.equal(shouldImportGithubBlob('src/App.tsx', 2400), true);
  assert.equal(shouldImportGithubBlob('node_modules/react/index.js', 500), false);
  assert.equal(shouldImportGithubBlob('assets/logo.png', 1000), false);
  assert.equal(shouldImportGithubBlob('dist/bundle.js', 1000), false);
  assert.equal(shouldImportGithubBlob('src/huge.ts', 250_000), false);
});

test('writeGithubFile requires a GitHub token before making write requests', async () => {
  await assert.rejects(
    () => writeGithubFile('owner/repo', 'README.md', 'hello', 'test commit', 'main', ''),
    /Personal Access Token/i
  );
});
