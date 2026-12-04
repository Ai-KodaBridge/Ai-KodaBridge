import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  Code2,
  Columns2,
  FileDiff,
  List,
  RotateCcw,
  Save,
  ShieldCheck,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import type { FileChangeRecord, PendingFileChange } from '../shared/types';
import { computeLineDiff, detectLanguage } from '../shared/workspaceUtils';
import {
  calculateCodeMetrics,
  formatSourceCode,
  validateSourceCode,
  type ValidationIssue,
} from '../utils/codeTools';
import {
  buildSplitDiffRows,
  computeDiffStats,
  resolveEditorDiffTarget,
} from '../utils/diffUtils';
import { TOKEN_COLOR_CLASSES, tokenizeCode } from '../utils/syntaxHighlight';

interface CodeEditorPanelProps {
  activeFilePath: string | null;
  content: string;
  savedContent: string;
  dirty: boolean;
  pendingChangeForFile?: PendingFileChange;
  latestChangeForFile: FileChangeRecord | undefined;
  onChangeContent: (path: string, content: string) => void;
  onDiscardDraft: (path: string) => void;
  onSaveFile: (path: string, content: string) => void;
  onApprovePendingChange: (changeId: string) => void;
  onRejectPendingChange: (changeId: string) => void;
  onRevertChange: (changeId: string) => void;
}

export const CodeEditorPanel: React.FC<CodeEditorPanelProps> = ({
  activeFilePath,
  content,
  savedContent,
  dirty,
  pendingChangeForFile,
  latestChangeForFile,
  onChangeContent,
  onDiscardDraft,
  onSaveFile,
  onApprovePendingChange,
  onRejectPendingChange,
  onRevertChange,
}) => {
  const [viewMode, setViewMode] = useState<'edit' | 'diff'>('edit');
  const [diffLayout, setDiffLayout] = useState<'unified' | 'split'>('unified');
  const [showMetrics, setShowMetrics] = useState(false);
  const [validationResult, setValidationResult] = useState<ValidationIssue | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastAutoDiffIdRef = useRef<string | null>(null);

  const lines = useMemo(() => content.split('\n'), [content]);
  const language = useMemo(
    () => (activeFilePath ? detectLanguage(activeFilePath) : 'Text'),
    [activeFilePath]
  );

  const metrics = useMemo(() => calculateCodeMetrics(content), [content]);

  const highlightedTokens = useMemo(
    () => tokenizeCode(content, language, activeFilePath),
    [content, language, activeFilePath]
  );

  const diffTarget = useMemo(
    () =>
      resolveEditorDiffTarget({
        activeFilePath,
        content,
        savedContent,
        dirty,
        pendingChange: pendingChangeForFile,
        latestChange: latestChangeForFile,
      }),
    [activeFilePath, content, savedContent, dirty, pendingChangeForFile, latestChangeForFile]
  );

  // Clear stale syntax check when switching file
  useEffect(() => {
    setValidationResult(null);
  }, [activeFilePath]);

  // Automatically open Diff view when a new pending AI change arrives for the active file
  useEffect(() => {
    if (pendingChangeForFile && pendingChangeForFile.id !== lastAutoDiffIdRef.current) {
      lastAutoDiffIdRef.current = pendingChangeForFile.id;
      setViewMode('diff');
    } else if (!pendingChangeForFile) {
      lastAutoDiffIdRef.current = null;
    }
  }, [pendingChangeForFile]);

  // Fall back to Code view if diffTarget disappears
  useEffect(() => {
    if (!diffTarget && viewMode === 'diff') {
      setViewMode('edit');
    }
  }, [diffTarget, viewMode]);

  const diffLines = useMemo(() => {
    if (!diffTarget) return [];
    return computeLineDiff(diffTarget.beforeContent, diffTarget.afterContent);
  }, [diffTarget]);

  const diffStats = useMemo(() => computeDiffStats(diffLines), [diffLines]);
  const splitRows = useMemo(
    () => (diffLayout === 'split' ? buildSplitDiffRows(diffLines) : []),
    [diffLayout, diffLines]
  );

  const renderHighlightedLine = (text: string) => {
    if (!text) return ' ';
    const tokens = tokenizeCode(text, language, activeFilePath);
    return tokens.map((tok, idx) => (
      <span key={idx} data-token-type={tok.type} className={TOKEN_COLOR_CLASSES[tok.type]}>
        {tok.value}
      </span>
    ));
  };

  const handleFormatCode = () => {
    if (!activeFilePath) return;
    try {
      const formatted = formatSourceCode(content, language);
      onChangeContent(activeFilePath, formatted);
      setValidationResult({ ok: true, summary: 'Код відформатовано. Перевірте Diff перед збереженням.' });
    } catch {
      setValidationResult({ ok: false, summary: 'Не вдалося відформатувати: перевірте коректність JSON.' });
    }
  };

  const handleValidateCode = () => {
    setValidationResult(validateSourceCode(content, language));
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!activeFilePath) return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      onSaveFile(activeFilePath, content);
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const nextValue = `${content.slice(0, start)}  ${content.slice(end)}`;
      onChangeContent(activeFilePath, nextValue);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.selectionStart = start + 2;
          textareaRef.current.selectionEnd = start + 2;
        }
      });
    }
  };

  if (!activeFilePath) {
    return (
      <section
        aria-label="Редактор коду"
        className="flex-1 flex flex-col items-center justify-center bg-[var(--kb-bg)] p-8 text-center"
      >
        <Code2 className="w-10 h-10 text-[var(--kb-text-muted)] mb-3" />
        <h2 className="text-base font-semibold text-[var(--kb-text)]">Оберіть файл для перегляду</h2>
        <p className="text-sm text-[var(--kb-text-muted)] max-w-md mt-1">
          Оберіть файл у дереві зліва або попросіть ШІ-помічника створити чи відкрити потрібний файл на вашому ПК.
        </p>
      </section>
    );
  }

  const comparisonLabel =
    diffTarget?.source === 'pending'
      ? diffTarget.action === 'create'
        ? 'Новий файл → Пропозиція ШІ'
        : diffTarget.action === 'delete'
        ? 'На диску → Буде видалено'
        : 'Поточний файл → Пропозиція ШІ'
      : diffTarget?.source === 'draft'
      ? 'Збережений файл → Незбережені зміни'
      : 'До зміни → Після зміни';

  return (
    <section
      aria-label="Редактор коду"
      className="flex-1 flex flex-col min-w-0 h-full bg-[var(--kb-bg)]"
    >
      {/* Editor Toolbar */}
      <div className="px-4 py-2.5 border-b border-[var(--kb-border)] bg-[var(--kb-surface)] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-sm font-mono font-semibold text-[var(--kb-text)] truncate">
              {activeFilePath}
            </h2>
            {pendingChangeForFile && (
              <span className="text-xs font-medium text-[var(--kb-accent-text)] whitespace-nowrap">
                · очікує підтвердження
              </span>
            )}
            {dirty && (
              <span className="text-xs font-medium text-[var(--kb-warning)] whitespace-nowrap">
                · не збережено
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--kb-text-muted)] tabular-nums mt-0.5">
            <span>
              {language} · {lines.length} рядків · Функцій: {metrics.functions} · Гілок: {metrics.branches}
            </span>
            <button
              type="button"
              onClick={() => setShowMetrics((v) => !v)}
              aria-expanded={showMetrics}
              className="inline-flex items-center gap-1 text-[var(--kb-accent-text)] hover:underline cursor-pointer"
            >
              <Activity className="w-3 h-3" />
              <span>{showMetrics ? 'Сховати метрики' : 'Деталі'}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 max-w-full flex-wrap">
          {diffTarget && (
            <div
              role="group"
              aria-label="Режим перегляду редактора"
              className="flex items-center p-0.5 bg-[var(--kb-bg)] border border-[var(--kb-border)] rounded-lg"
            >
              <button
                type="button"
                aria-pressed={viewMode === 'edit'}
                onClick={() => setViewMode('edit')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === 'edit'
                    ? 'bg-[var(--kb-elevated)] text-[var(--kb-text)]'
                    : 'text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]'
                }`}
              >
                Код
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'diff'}
                onClick={() => setViewMode('diff')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap flex items-center gap-1 cursor-pointer ${
                  viewMode === 'diff'
                    ? 'bg-[var(--kb-elevated)] text-[var(--kb-text)]'
                    : 'text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]'
                }`}
              >
                <FileDiff className="w-3.5 h-3.5" />
                <span>Порівняння (+{diffStats.added}/-{diffStats.removed})</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleValidateCode}
            aria-label="Перевірити синтаксис і дужки"
            title="Перевірити синтаксис"
            className="px-2.5 py-1.5 text-xs font-medium text-[var(--kb-text-body)] bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] rounded-lg transition-colors flex items-center gap-1 whitespace-nowrap cursor-pointer min-h-[34px]"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--kb-accent-text)]" />
            <span>Перевірити</span>
          </button>

          <button
            type="button"
            onClick={handleFormatCode}
            aria-label="Форматувати код"
            title="Форматувати відступи і JSON"
            className="px-2.5 py-1.5 text-xs font-medium text-[var(--kb-text-body)] bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] rounded-lg transition-colors flex items-center gap-1 whitespace-nowrap cursor-pointer min-h-[34px]"
          >
            <Wand2 className="w-3.5 h-3.5 text-[var(--kb-accent-text)]" />
            <span>Форматувати</span>
          </button>

          {!pendingChangeForFile && latestChangeForFile && !latestChangeForFile.reverted && (
            <button
              type="button"
              onClick={() => onRevertChange(latestChangeForFile.id)}
              aria-label={`Відкотити останню зміну у ${activeFilePath}`}
              className="px-2.5 py-1.5 text-xs font-medium text-[var(--kb-text-body)] bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] rounded-lg transition-colors flex items-center gap-1 whitespace-nowrap cursor-pointer min-h-[34px]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Відкотити</span>
            </button>
          )}

          {dirty && (
            <button
              type="button"
              onClick={() => onDiscardDraft(activeFilePath)}
              aria-label={`Скасувати незбережені зміни у ${activeFilePath}`}
              className="px-2.5 py-1.5 text-xs font-medium text-[var(--kb-text-body)] bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] rounded-lg transition-colors flex items-center gap-1 whitespace-nowrap cursor-pointer min-h-[34px]"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Скасувати</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onSaveFile(activeFilePath, content)}
            aria-label={`Зберегти файл ${activeFilePath}`}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer min-h-[34px] ${
              dirty
                ? 'bg-[var(--kb-success-btn)] hover:bg-[var(--kb-success-btn-hover)] text-white'
                : 'bg-[var(--kb-elevated)] hover:opacity-90 text-[var(--kb-text-body)] border border-[var(--kb-border)]'
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span>Зберегти</span>
          </button>
        </div>
      </div>

      {/* Expandable Live Code Metrics Bar */}
      {showMetrics && (
        <div
          data-testid="code-metrics-bar"
          className="px-4 py-2 border-b border-[var(--kb-border-subtle)] bg-[var(--kb-bg)] flex flex-wrap items-center gap-4 text-xs text-[var(--kb-text-muted)] tabular-nums"
        >
          <span>Непорожніх рядків: <strong className="text-[var(--kb-text)]">{metrics.nonEmptyLines}</strong></span>
          <span>Коментарів: <strong className="text-[var(--kb-text)]">{metrics.commentLines}</strong></span>
          <span>Макс. вкладеність: <strong className="text-[var(--kb-text)]">{metrics.maxNesting}</strong></span>
          <span>TODO/FIXME: <strong className="text-[var(--kb-text)]">{metrics.todos}</strong></span>
          <span>Символів: <strong className="text-[var(--kb-text)]">{content.length}</strong></span>
        </div>
      )}

      {/* Syntax & Bracket Validation Result */}
      {validationResult && (
        <div
          data-testid="code-validation-banner"
          className={`px-4 py-2 border-b flex items-center justify-between gap-2 text-xs ${
            validationResult.ok
              ? 'border-[var(--kb-success-border)] bg-[var(--kb-success-soft)] text-[var(--kb-success)]'
              : 'border-[var(--kb-danger-border)] bg-[var(--kb-danger-soft)] text-[var(--kb-danger)]'
          }`}
        >
          <span className="flex items-center gap-1.5">
            {validationResult.ok ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <X className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{validationResult.summary}</span>
          </span>
          <button
            type="button"
            onClick={() => setValidationResult(null)}
            aria-label="Закрити результат перевірки"
            className="p-0.5 hover:opacity-80 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Pending AI Proposal Banner */}
      {pendingChangeForFile && (
        <div
          data-testid="pending-change-banner"
          className="px-4 py-2.5 border-b border-[var(--kb-accent-border)] bg-[var(--kb-accent-soft)] flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="min-w-0 flex items-center gap-2">
            <FileDiff className="w-4 h-4 text-[var(--kb-accent-text)] shrink-0" />
            <span className="text-[var(--kb-text-body)]">
              <strong className="font-semibold text-[var(--kb-text)]">Пропозиція змін:</strong>{' '}
              {pendingChangeForFile.summary}
            </span>
            <span className="font-mono tabular-nums text-[var(--kb-text-muted)] shrink-0">
              <span className="text-[var(--kb-success)]">+{diffStats.added}</span>{' '}
              <span className="text-[var(--kb-danger)]">-{diffStats.removed}</span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {viewMode !== 'diff' && (
              <button
                type="button"
                onClick={() => setViewMode('diff')}
                className="px-2.5 py-1.5 text-xs font-medium text-[var(--kb-accent-text)] bg-[var(--kb-surface)] hover:bg-[var(--kb-elevated)] border border-[var(--kb-border)] rounded-lg cursor-pointer"
              >
                Переглянути Diff
              </button>
            )}
            <button
              type="button"
              onClick={() => onRejectPendingChange(pendingChangeForFile.id)}
              aria-label={`Відхилити зміни для ${pendingChangeForFile.path}`}
              className="px-3 py-1.5 text-xs font-medium text-[var(--kb-danger)] bg-[var(--kb-surface)] hover:bg-[var(--kb-danger-soft)] border border-[var(--kb-danger-border)] rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Відхилити</span>
            </button>
            <button
              type="button"
              onClick={() => onApprovePendingChange(pendingChangeForFile.id)}
              aria-label={`Підтвердити і застосувати зміни для ${pendingChangeForFile.path}`}
              className="px-3 py-1.5 text-xs font-medium text-white bg-[var(--kb-success-btn)] hover:bg-[var(--kb-success-btn-hover)] rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Підтвердити і застосувати</span>
            </button>
          </div>
        </div>
      )}

      {/* Unsaved Draft Confirmation Banner */}
      {!pendingChangeForFile && dirty && diffTarget?.source === 'draft' && (
        <div
          data-testid="draft-change-banner"
          className="px-4 py-2 border-b border-[var(--kb-warning-border)] bg-[var(--kb-warning-soft)] flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <span className="text-[var(--kb-text-body)]">
            <strong className="font-semibold text-[var(--kb-warning)]">Незбережені зміни:</strong>{' '}
            перегляньте порівняння перед записом у файл (
            <span className="font-mono text-[var(--kb-success)]">+{diffStats.added}</span>{' / '}
            <span className="font-mono text-[var(--kb-danger)]">-{diffStats.removed}</span>)
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {viewMode !== 'diff' && (
              <button
                type="button"
                onClick={() => setViewMode('diff')}
                className="px-2.5 py-1 text-xs font-medium text-[var(--kb-warning)] bg-[var(--kb-surface)] hover:bg-[var(--kb-elevated)] border border-[var(--kb-border)] rounded-md cursor-pointer"
              >
                Переглянути порівняння
              </button>
            )}
            <button
              type="button"
              onClick={() => onSaveFile(activeFilePath, content)}
              className="px-2.5 py-1 text-xs font-medium text-white bg-[var(--kb-success-btn)] hover:bg-[var(--kb-success-btn-hover)] rounded-md cursor-pointer"
            >
              Підтвердити і зберегти
            </button>
          </div>
        </div>
      )}

      {/* Recent Applied Change Notice */}
      {!pendingChangeForFile && !dirty && latestChangeForFile && !latestChangeForFile.reverted && (
        <div className="px-4 py-2 border-b border-[var(--kb-border)] bg-[var(--kb-surface)] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[var(--kb-text-muted)]">
            Остання зміна ({latestChangeForFile.author === 'ai' ? 'ШІ' : latestChangeForFile.author === 'phone' ? 'Телефон' : 'ПК'}):{' '}
            <strong className="font-medium text-[var(--kb-text)]">{latestChangeForFile.summary}</strong>
          </span>
          <span className="font-mono tabular-nums text-[var(--kb-text-muted)]">
            <span className="text-[var(--kb-success)]">+{diffStats.added}</span>{' '}
            <span className="text-[var(--kb-danger)]">-{diffStats.removed}</span>
          </span>
        </div>
      )}

      {/* Editor or Diff Viewport */}
      {viewMode === 'diff' && diffTarget ? (
        <div className="flex-1 flex flex-col min-h-0 bg-[var(--kb-code-bg)]" data-testid="code-diff-viewport">
          {/* Diff Sub-bar */}
          <div className="px-4 py-1.5 border-b border-[var(--kb-border)] bg-[var(--kb-surface)] flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[var(--kb-text-muted)]">{comparisonLabel}</span>
            <div
              role="group"
              aria-label="Формат відображення порівняння"
              className="flex items-center p-0.5 bg-[var(--kb-bg)] border border-[var(--kb-border)] rounded-md"
            >
              <button
                type="button"
                aria-pressed={diffLayout === 'unified'}
                onClick={() => setDiffLayout('unified')}
                className={`px-2 py-0.5 text-[11px] font-medium rounded flex items-center gap-1 cursor-pointer ${
                  diffLayout === 'unified'
                    ? 'bg-[var(--kb-elevated)] text-[var(--kb-text)]'
                    : 'text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]'
                }`}
              >
                <List className="w-3 h-3" />
                <span>Єдиний</span>
              </button>
              <button
                type="button"
                aria-pressed={diffLayout === 'split'}
                onClick={() => setDiffLayout('split')}
                className={`px-2 py-0.5 text-[11px] font-medium rounded flex items-center gap-1 cursor-pointer ${
                  diffLayout === 'split'
                    ? 'bg-[var(--kb-elevated)] text-[var(--kb-text)]'
                    : 'text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]'
                }`}
              >
                <Columns2 className="w-3 h-3" />
                <span>Поруч</span>
              </button>
            </div>
          </div>

          {/* Diff Lines */}
          <div className="flex-1 overflow-auto font-mono text-[13px] leading-6 bg-[var(--kb-code-bg)]">
            {diffLines.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--kb-text-muted)]">
                Файл порожній або змін не виявлено.
              </div>
            ) : diffLayout === 'split' ? (
              <div className="min-w-[680px]">
                <div className="grid grid-cols-2 border-b border-[var(--kb-border)] bg-[var(--kb-surface)] text-[11px] text-[var(--kb-text-muted)]">
                  <div className="px-3 py-1 border-r border-[var(--kb-border)]">Було (до застосування)</div>
                  <div className="px-3 py-1">Стане (після підтвердження)</div>
                </div>
                {splitRows.map((row, idx) => {
                  const leftBg =
                    row.left.type === 'removed'
                      ? 'bg-[var(--kb-danger-soft)]'
                      : row.left.type === 'empty'
                      ? 'bg-[var(--kb-surface)]/50'
                      : '';
                  const rightBg =
                    row.right.type === 'added'
                      ? 'bg-[var(--kb-success-soft)]'
                      : row.right.type === 'empty'
                      ? 'bg-[var(--kb-surface)]/50'
                      : '';

                  return (
                    <div key={idx} className="grid grid-cols-2 border-b border-[var(--kb-border-subtle)]">
                      <div className={`flex px-2 border-r border-[var(--kb-border)] min-w-0 ${leftBg}`}>
                        <span className="w-9 shrink-0 text-right pr-2 text-[var(--kb-text-muted)] select-none tabular-nums">
                          {row.left.lineNumber ?? ''}
                        </span>
                        <span className="w-4 shrink-0 select-none text-[var(--kb-danger)]">
                          {row.left.type === 'removed' ? '-' : ' '}
                        </span>
                        <pre className="whitespace-pre-wrap break-words flex-1 text-[var(--kb-text-body)]">
                          {row.left.type === 'empty' ? ' ' : renderHighlightedLine(row.left.content)}
                        </pre>
                      </div>

                      <div className={`flex px-2 min-w-0 ${rightBg}`}>
                        <span className="w-9 shrink-0 text-right pr-2 text-[var(--kb-text-muted)] select-none tabular-nums">
                          {row.right.lineNumber ?? ''}
                        </span>
                        <span className="w-4 shrink-0 select-none text-[var(--kb-success)]">
                          {row.right.type === 'added' ? '+' : ' '}
                        </span>
                        <pre className="whitespace-pre-wrap break-words flex-1 text-[var(--kb-text-body)]">
                          {row.right.type === 'empty' ? ' ' : renderHighlightedLine(row.right.content)}
                        </pre>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              diffLines.map((line, index) => {
                const rowBg =
                  line.type === 'added'
                    ? 'bg-[var(--kb-success-soft)]'
                    : line.type === 'removed'
                    ? 'bg-[var(--kb-danger-soft)]'
                    : '';
                const prefixColor =
                  line.type === 'added'
                    ? 'text-[var(--kb-success)]'
                    : line.type === 'removed'
                    ? 'text-[var(--kb-danger)]'
                    : 'text-[var(--kb-text-muted)]';
                const prefix = line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' ';

                return (
                  <div key={index} className={`flex px-3 ${rowBg}`}>
                    <span className="w-10 shrink-0 text-right pr-3 text-[var(--kb-text-muted)] select-none tabular-nums">
                      {line.oldLine ?? ''}
                    </span>
                    <span className="w-10 shrink-0 text-right pr-3 text-[var(--kb-text-muted)] select-none tabular-nums">
                      {line.newLine ?? ''}
                    </span>
                    <span className={`w-5 shrink-0 select-none font-semibold ${prefixColor}`}>
                      {prefix}
                    </span>
                    <pre className="whitespace-pre-wrap break-words flex-1 text-[var(--kb-text-body)]">
                      {renderHighlightedLine(line.content)}
                    </pre>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex items-start min-h-0 overflow-auto bg-[var(--kb-code-bg)]">
          {/* Line Numbers */}
          <div
            aria-hidden="true"
            className="py-4 px-3 text-right font-mono text-[13px] leading-6 text-[var(--kb-text-muted)] select-none border-r border-[var(--kb-border-subtle)] bg-[var(--kb-code-bg)] shrink-0 tabular-nums min-h-full"
          >
            {lines.map((_, idx) => (
              <div key={idx}>{idx + 1}</div>
            ))}
          </div>

          {/* Synchronized Syntax-Highlighted Overlay + Editable Textarea */}
          <div className="relative flex-1 min-w-0 min-h-full grid grid-cols-1 grid-rows-1">
            <pre
              aria-hidden="true"
              data-testid="syntax-highlight-layer"
              data-highlighter="prismjs"
              data-language={language}
              className="col-start-1 row-start-1 m-0 p-4 font-mono text-[13px] leading-6 whitespace-pre pointer-events-none select-none min-w-full min-h-full"
            >
              {highlightedTokens.map((tok, i) => (
                <span key={i} data-token-type={tok.type} className={TOKEN_COLOR_CLASSES[tok.type]}>
                  {tok.value}
                </span>
              ))}
              {content.endsWith('\n') || content.length === 0 ? <span>{'\u200B'}</span> : null}
            </pre>

            <label htmlFor="code-editor-textarea" className="sr-only">
              Редактор коду для {activeFilePath}
            </label>
            <textarea
              ref={textareaRef}
              id="code-editor-textarea"
              value={content}
              onChange={(e) => onChangeContent(activeFilePath, e.target.value)}
              onKeyDown={handleEditorKeyDown}
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              autoCorrect="off"
              wrap="off"
              className="code-editor col-start-1 row-start-1 w-full min-h-full m-0 p-4 bg-transparent text-transparent caret-[var(--kb-text)] selection:bg-[var(--kb-accent-soft)] font-mono text-[13px] leading-6 outline-none resize-none overflow-hidden whitespace-pre border-0"
            />
          </div>
        </div>
      )}
    </section>
  );
};
