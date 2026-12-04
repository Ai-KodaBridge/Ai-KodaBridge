import type { DiffLine, FileChangeRecord, PendingFileChange } from '../shared/types';

export interface DiffStats {
  added: number;
  removed: number;
}

export interface SplitDiffCell {
  lineNumber: number | null;
  type: 'context' | 'added' | 'removed' | 'empty';
  content: string;
}

export interface SplitDiffRow {
  left: SplitDiffCell;
  right: SplitDiffCell;
}

export type DiffTargetSource = 'pending' | 'draft' | 'history';

export interface ResolvedDiffTarget {
  source: DiffTargetSource;
  changeId?: string;
  action: 'edit' | 'create' | 'delete';
  author: 'ai' | 'pc' | 'phone';
  summary: string;
  beforeContent: string;
  afterContent: string;
  isUnconfirmed: boolean;
}

export function computeDiffStats(diffLines: DiffLine[]): DiffStats {
  let added = 0;
  let removed = 0;
  for (const d of diffLines) {
    if (d.type === 'added') added++;
    if (d.type === 'removed') removed++;
  }
  return { added, removed };
}

export function buildSplitDiffRows(diffLines: DiffLine[]): SplitDiffRow[] {
  const rows: SplitDiffRow[] = [];
  let i = 0;

  while (i < diffLines.length) {
    const current = diffLines[i];
    if (current.type === 'context') {
      rows.push({
        left: { lineNumber: current.oldLine, type: 'context', content: current.content },
        right: { lineNumber: current.newLine, type: 'context', content: current.content },
      });
      i++;
      continue;
    }

    const removedRun: DiffLine[] = [];
    while (i < diffLines.length && diffLines[i].type === 'removed') {
      removedRun.push(diffLines[i]);
      i++;
    }

    const addedRun: DiffLine[] = [];
    while (i < diffLines.length && diffLines[i].type === 'added') {
      addedRun.push(diffLines[i]);
      i++;
    }

    const count = Math.max(removedRun.length, addedRun.length);
    for (let k = 0; k < count; k++) {
      const rem = removedRun[k];
      const add = addedRun[k];
      rows.push({
        left: rem
          ? { lineNumber: rem.oldLine, type: 'removed', content: rem.content }
          : { lineNumber: null, type: 'empty', content: '' },
        right: add
          ? { lineNumber: add.newLine, type: 'added', content: add.content }
          : { lineNumber: null, type: 'empty', content: '' },
      });
    }
  }

  return rows;
}

export function resolveEditorDiffTarget(params: {
  activeFilePath: string | null;
  content: string;
  savedContent: string;
  dirty: boolean;
  pendingChange?: PendingFileChange;
  latestChange?: FileChangeRecord;
}): ResolvedDiffTarget | null {
  const { activeFilePath, content, savedContent, dirty, pendingChange, latestChange } = params;
  if (!activeFilePath) return null;

  if (pendingChange && pendingChange.path === activeFilePath) {
    return {
      source: 'pending',
      changeId: pendingChange.id,
      action: pendingChange.action,
      author: pendingChange.author,
      summary: pendingChange.summary,
      beforeContent: pendingChange.beforeContent,
      afterContent: pendingChange.afterContent,
      isUnconfirmed: true,
    };
  }

  if (dirty && content !== savedContent) {
    return {
      source: 'draft',
      action: 'edit',
      author: 'pc',
      summary: `Незбережені зміни у ${activeFilePath}`,
      beforeContent: savedContent,
      afterContent: content,
      isUnconfirmed: true,
    };
  }

  if (latestChange && latestChange.path === activeFilePath && !latestChange.reverted) {
    return {
      source: 'history',
      changeId: latestChange.id,
      action: latestChange.action,
      author: latestChange.author,
      summary: latestChange.summary,
      beforeContent: latestChange.beforeContent,
      afterContent: latestChange.afterContent,
      isUnconfirmed: false,
    };
  }

  return null;
}

export function upsertPendingChange(
  existingList: PendingFileChange[],
  incoming: PendingFileChange
): PendingFileChange[] {
  const existing = existingList.find((c) => c.path === incoming.path);
  if (!existing) {
    return [incoming, ...existingList];
  }

  // Creating a file and deleting it before confirmation cancels out cleanly
  if (existing.action === 'create' && incoming.action === 'delete') {
    return existingList.filter((c) => c.path !== incoming.path);
  }

  const mergedAction: PendingFileChange['action'] =
    existing.action === 'create' ? 'create' : incoming.action;

  const merged: PendingFileChange = {
    ...incoming,
    id: existing.id,
    action: mergedAction,
    beforeContent: existing.beforeContent,
  };

  return [merged, ...existingList.filter((c) => c.path !== incoming.path)];
}
