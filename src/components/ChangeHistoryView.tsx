import React, { useState } from 'react';
import { ChevronDown, ChevronRight, FileDiff, RotateCcw } from 'lucide-react';
import type { FileChangeRecord } from '../shared/types';
import { computeLineDiff } from '../shared/workspaceUtils';

interface ChangeHistoryViewProps {
  changes: FileChangeRecord[];
  onOpenFile: (path: string) => void;
  onRevertChange: (changeId: string) => void;
}

export const ChangeHistoryView: React.FC<ChangeHistoryViewProps> = ({
  changes,
  onOpenFile,
  onRevertChange,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(changes[0]?.id ?? null);

  return (
    <section
      aria-label="Історія змін файлів"
      className="flex-1 h-full overflow-y-auto bg-[var(--kb-bg)] p-4 lg:p-8"
    >
      <div className="max-w-4xl mx-auto space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-[var(--kb-text)]">Історія змін файлів</h1>
          <p className="text-sm text-[var(--kb-text-muted)] mt-1">
            Усі редагування, створені ШІ-помічником або вручну з ПК чи телефону, із можливістю миттєвого відкату.
          </p>
        </div>

        {changes.length === 0 ? (
          <div className="p-8 rounded-xl border border-[var(--kb-border)] bg-[var(--kb-surface)] text-center space-y-2">
            <FileDiff className="w-8 h-8 text-[var(--kb-text-muted)] mx-auto" />
            <h2 className="text-sm font-semibold text-[var(--kb-text)]">Змін ще не зафіксовано</h2>
            <p className="text-xs text-[var(--kb-text-muted)]">
              Відредагуйте файл вручну або попросіть ШІ-помічника внести зміни в код — тут зʼявиться детальний Diff.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {changes.map((change) => {
              const isOpen = expandedId === change.id;
              const diff = isOpen ? computeLineDiff(change.beforeContent, change.afterContent) : [];
              const timeStr = new Date(change.timestamp).toLocaleTimeString('uk-UA', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              });

              return (
                <div
                  key={change.id}
                  className="rounded-xl border border-[var(--kb-border)] bg-[var(--kb-surface)] overflow-hidden"
                >
                  <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : change.id)}
                      className="flex items-center gap-2 text-left min-w-0 flex-1 cursor-pointer"
                    >
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4 text-[var(--kb-text-muted)] shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-[var(--kb-text-muted)] shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[var(--kb-text)] truncate">
                          {change.summary}
                        </div>
                        <div className="text-xs text-[var(--kb-text-muted)] font-mono tabular-nums mt-0.5">
                          {change.path} ·{' '}
                          {change.author === 'ai'
                            ? 'ШІ'
                            : change.author === 'phone'
                            ? 'Телефон'
                            : 'ПК'}{' '}
                          · {timeStr}
                          {change.reverted ? ' · відкочено' : ''}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onOpenFile(change.path)}
                        className="px-2.5 py-1.5 text-xs font-medium text-[var(--kb-accent-text)] hover:bg-[var(--kb-elevated)] rounded-lg cursor-pointer"
                      >
                        Відкрити файл
                      </button>
                      {!change.reverted && (
                        <button
                          type="button"
                          onClick={() => onRevertChange(change.id)}
                          className="px-2.5 py-1.5 text-xs font-medium text-[var(--kb-text-body)] bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] rounded-lg flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Відкотити</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {isOpen && (
                    <div className="border-t border-[var(--kb-border)] bg-[var(--kb-code-bg)] max-h-80 overflow-auto font-mono text-xs leading-5">
                      {diff.map((line, i) => {
                        const rowBg =
                          line.type === 'added'
                            ? 'bg-[var(--kb-success-soft)] text-[var(--kb-success)]'
                            : line.type === 'removed'
                            ? 'bg-[var(--kb-danger-soft)] text-[var(--kb-danger)]'
                            : 'text-[var(--kb-text-muted)]';
                        const prefix =
                          line.type === 'added' ? '+' : line.type === 'removed' ? '-' : ' ';
                        return (
                          <div key={i} className={`flex px-3 ${rowBg}`}>
                            <span className="w-8 shrink-0 text-right pr-2 select-none opacity-60 tabular-nums">
                              {line.oldLine ?? ''}
                            </span>
                            <span className="w-8 shrink-0 text-right pr-2 select-none opacity-60 tabular-nums">
                              {line.newLine ?? ''}
                            </span>
                            <span className="w-4 shrink-0 select-none">{prefix}</span>
                            <pre className="whitespace-pre-wrap break-all flex-1">
                              {line.content || ' '}
                            </pre>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
