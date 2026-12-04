import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLineDiff } from '../shared/workspaceUtils';
import {
  buildSplitDiffRows,
  computeDiffStats,
  resolveEditorDiffTarget,
  upsertPendingChange,
} from './diffUtils';

test('computeDiffStats counts added and removed lines', () => {
  const diff = computeLineDiff('a\nb\nc', 'a\nb2\nd\ne');
  const stats = computeDiffStats(diff);
  assert.equal(stats.removed, 2);
  assert.equal(stats.added, 3);
});

test('buildSplitDiffRows pairs removed and added hunks side-by-side', () => {
  const diff = computeLineDiff('const x = 1;\nconst y = 2;', 'const x = 1;\nconst y = 20;\nconst z = 3;');
  const rows = buildSplitDiffRows(diff);

  assert.equal(rows[0].left.type, 'context');
  assert.equal(rows[0].right.type, 'context');

  assert.equal(rows[1].left.type, 'removed');
  assert.equal(rows[1].left.content, 'const y = 2;');
  assert.equal(rows[1].right.type, 'added');
  assert.equal(rows[1].right.content, 'const y = 20;');

  assert.equal(rows[2].left.type, 'empty');
  assert.equal(rows[2].right.type, 'added');
  assert.equal(rows[2].right.content, 'const z = 3;');
});

test('resolveEditorDiffTarget prioritizes pending changes, then unsaved drafts, then history', () => {
  const pending = {
    id: 'p1',
    path: 'src/a.ts',
    action: 'edit' as const,
    summary: 'AI edit',
    author: 'ai' as const,
    timestamp: 100,
    beforeContent: 'old',
    afterContent: 'ai new',
  };
  const history = {
    id: 'h1',
    path: 'src/a.ts',
    action: 'edit' as const,
    summary: 'Prev edit',
    author: 'pc' as const,
    timestamp: 50,
    beforeContent: 'v0',
    afterContent: 'old',
  };

  const withPending = resolveEditorDiffTarget({
    activeFilePath: 'src/a.ts',
    content: 'draft',
    savedContent: 'old',
    dirty: true,
    pendingChange: pending,
    latestChange: history,
  });
  assert.equal(withPending?.source, 'pending');
  assert.equal(withPending?.isUnconfirmed, true);

  const withDraft = resolveEditorDiffTarget({
    activeFilePath: 'src/a.ts',
    content: 'draft',
    savedContent: 'old',
    dirty: true,
    latestChange: history,
  });
  assert.equal(withDraft?.source, 'draft');
  assert.equal(withDraft?.beforeContent, 'old');
  assert.equal(withDraft?.afterContent, 'draft');
  assert.equal(withDraft?.isUnconfirmed, true);

  const withHistory = resolveEditorDiffTarget({
    activeFilePath: 'src/a.ts',
    content: 'old',
    savedContent: 'old',
    dirty: false,
    latestChange: history,
  });
  assert.equal(withHistory?.source, 'history');
  assert.equal(withHistory?.isUnconfirmed, false);
});

test('upsertPendingChange merges sequential edits and cancels create+delete', () => {
  const created = upsertPendingChange([], {
    id: '1',
    path: 'src/new.ts',
    action: 'create',
    summary: 'Create file',
    author: 'ai',
    timestamp: 1,
    beforeContent: '',
    afterContent: 'v1',
  });
  assert.equal(created.length, 1);

  const edited = upsertPendingChange(created, {
    id: '2',
    path: 'src/new.ts',
    action: 'edit',
    summary: 'Update file',
    author: 'ai',
    timestamp: 2,
    beforeContent: 'v1',
    afterContent: 'v2',
  });
  assert.equal(edited.length, 1);
  assert.equal(edited[0].action, 'create');
  assert.equal(edited[0].beforeContent, '');
  assert.equal(edited[0].afterContent, 'v2');

  const deleted = upsertPendingChange(edited, {
    id: '3',
    path: 'src/new.ts',
    action: 'delete',
    summary: 'Delete file',
    author: 'ai',
    timestamp: 3,
    beforeContent: 'v2',
    afterContent: '',
  });
  assert.equal(deleted.length, 0);
});
