import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, RefreshCw, ShieldAlert, ShieldCheck, Sparkles, X } from 'lucide-react';
import type { SecurityFinding } from '../shared/types';

interface AuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRunAudit: () => Promise<{ findings: SecurityFinding[]; scannedCount: number } | null>;
  onOpenFile: (path: string) => void;
  onFixWithAi: (finding: SecurityFinding) => void;
}

export const AuditModal: React.FC<AuditModalProps> = ({
  isOpen,
  onClose,
  onRunAudit,
  onOpenFile,
  onFixWithAi,
}) => {
  const [loading, setLoading] = useState(false);
  const [findings, setFindings] = useState<SecurityFinding[]>([]);
  const [scannedCount, setScannedCount] = useState(0);
  const [severityFilter, setSeverityFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all');

  const executeAudit = useCallback(async () => {
    setLoading(true);
    const res = await onRunAudit();
    if (res) {
      setFindings(res.findings);
      setScannedCount(res.scannedCount);
    }
    setLoading(false);
  }, [onRunAudit]);

  useEffect(() => {
    if (isOpen) {
      executeAudit();
    }
  }, [isOpen, executeAudit]);

  const filtered = useMemo(() => {
    if (severityFilter === 'all') return findings;
    return findings.filter((f) => f.severity === severityFilter);
  }, [findings, severityFilter]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Аудит безпеки та якості коду"
      data-testid="audit-modal"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-[var(--kb-surface)] border border-[var(--kb-border)] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--kb-border)] flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--kb-text)] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[var(--kb-warning)]" />
              <span>Аудит безпеки проєкту (OWASP Top 10)</span>
            </h2>
            <p className="text-xs text-[var(--kb-text-muted)] mt-0.5 tabular-nums">
              Проскановано файлів: {scannedCount} · Виявлено пунктів: {findings.length}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={executeAudit}
              disabled={loading}
              className="px-2.5 py-1.5 text-xs font-medium text-[var(--kb-text-body)] bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Оновити</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрити аудит"
              className="p-1.5 text-[var(--kb-text-muted)] hover:text-[var(--kb-text)] rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-5 py-2.5 border-b border-[var(--kb-border-subtle)] bg-[var(--kb-bg)] flex items-center gap-2 flex-wrap">
          {(
            [
              { id: 'all', label: `Усі (${findings.length})` },
              { id: 'high', label: `High (${findings.filter((f) => f.severity === 'high').length})` },
              { id: 'medium', label: `Medium (${findings.filter((f) => f.severity === 'medium').length})` },
              { id: 'low', label: `Low (${findings.filter((f) => f.severity === 'low').length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSeverityFilter(tab.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md border cursor-pointer transition-colors ${
                severityFilter === tab.id
                  ? 'bg-[var(--kb-accent-soft)] border-[var(--kb-accent-border)] text-[var(--kb-text)]'
                  : 'bg-[var(--kb-surface)] border-[var(--kb-border)] text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-5 overflow-y-auto space-y-3">
          {loading ? (
            <div className="py-10 flex flex-col items-center gap-2 text-xs text-[var(--kb-text-muted)]">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--kb-accent-text)]" />
              <span>Сканую файли робочого простору...</span>
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-6 rounded-xl border border-[var(--kb-success-border)] bg-[var(--kb-success-soft)] flex items-center gap-3 text-sm text-[var(--kb-success)]">
              <ShieldCheck className="w-5 h-5 shrink-0" />
              <span>У вибраній категорії зауважень безпеки не виявлено.</span>
            </div>
          ) : (
            filtered.map((finding, idx) => {
              const badgeStyle =
                finding.severity === 'high'
                  ? 'text-[var(--kb-danger)] border-[var(--kb-danger-border)] bg-[var(--kb-danger-soft)]'
                  : finding.severity === 'medium'
                  ? 'text-[var(--kb-warning)] border-[var(--kb-warning-border)] bg-[var(--kb-warning-soft)]'
                  : 'text-[var(--kb-accent-text)] border-[var(--kb-accent-border)] bg-[var(--kb-accent-soft)]';

              return (
                <div
                  key={`${finding.path}-${finding.line}-${idx}`}
                  className="p-3.5 rounded-xl border border-[var(--kb-border)] bg-[var(--kb-bg)] space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold uppercase ${badgeStyle}`}>
                        {finding.severity}
                      </span>
                      <span className="text-xs font-semibold text-[var(--kb-text)] truncate">
                        {finding.category}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onOpenFile(finding.path);
                        onClose();
                      }}
                      className="text-xs font-mono text-[var(--kb-accent-text)] hover:underline cursor-pointer"
                    >
                      {finding.path}:{finding.line}
                    </button>
                  </div>

                  <p className="text-xs text-[var(--kb-text-body)]">{finding.message}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-[var(--kb-text-muted)]">
                      {finding.suggestion}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onFixWithAi(finding);
                        onClose();
                      }}
                      className="px-2.5 py-1 text-xs font-medium rounded-md bg-[var(--kb-accent)] hover:bg-[var(--kb-accent-hover)] text-[var(--kb-on-accent)] flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Виправити через ШІ</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
