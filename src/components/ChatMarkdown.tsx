import React, { useState } from 'react';
import { Check, Copy, ExternalLink, FileCode2, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { SecurityFinding } from '../shared/types';
import { parseInlineMarkdown, parseMarkdownBlocks } from '../utils/markdownParser';
import { TOKEN_COLOR_CLASSES, tokenizeCode } from '../utils/syntaxHighlight';

interface ChatMarkdownProps {
  text: string;
  isUser?: boolean;
  activeFilePath?: string | null;
  securityFindings?: SecurityFinding[];
  onApplyCodeToFile?: (code: string) => void;
  onOpenFile?: (path: string) => void;
}

const FencedCodeCard: React.FC<{
  language: string;
  code: string;
  activeFilePath?: string | null;
  onApplyCodeToFile?: (code: string) => void;
}> = ({ language, code, activeFilePath, onApplyCodeToFile }) => {
  const [copied, setCopied] = useState(false);

  const tokens = tokenizeCode(code, language);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  return (
    <div className="my-2 rounded-lg border border-[var(--kb-border)] bg-[var(--kb-code-bg)] overflow-hidden">
      <div className="px-3 py-1.5 bg-[var(--kb-surface)] border-b border-[var(--kb-border)] flex items-center justify-between gap-2 text-[11px]">
        <span className="font-mono font-medium text-[var(--kb-text-muted)]">{language}</span>
        <div className="flex items-center gap-2">
          {onApplyCodeToFile && activeFilePath && (
            <button
              type="button"
              onClick={() => onApplyCodeToFile(code)}
              className="px-2 py-0.5 rounded bg-[var(--kb-elevated)] hover:opacity-90 text-[var(--kb-accent-text)] flex items-center gap-1 cursor-pointer transition-colors"
              title={`Вставити як чернетку у ${activeFilePath}`}
            >
              <FileCode2 className="w-3 h-3" />
              <span>У файл</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="px-2 py-0.5 rounded bg-[var(--kb-elevated)] hover:opacity-90 text-[var(--kb-text-body)] flex items-center gap-1 cursor-pointer transition-colors"
          >
            {copied ? <Check className="w-3 h-3 text-[var(--kb-success)]" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Скопійовано' : 'Копіювати'}</span>
          </button>
        </div>
      </div>

      <pre className="p-3 overflow-x-auto font-mono text-[12px] leading-5">
        {tokens.map((tok, i) => (
          <span key={i} className={TOKEN_COLOR_CLASSES[tok.type]}>
            {tok.value}
          </span>
        ))}
      </pre>
    </div>
  );
};

function renderInlineSegments(text: string): React.ReactNode {
  const segments = parseInlineMarkdown(text);
  return segments.map((seg, idx) => {
    if (seg.type === 'code') {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-[var(--kb-elevated)] text-[var(--kb-accent-text)] font-mono text-[12px]"
        >
          {seg.value}
        </code>
      );
    }
    if (seg.type === 'bold') {
      return (
        <strong key={idx} className="font-semibold text-[var(--kb-text)]">
          {seg.value}
        </strong>
      );
    }
    if (seg.type === 'link') {
      return (
        <a
          key={idx}
          href={seg.href}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 text-[var(--kb-accent-text)] underline"
        >
          <span>{seg.label}</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      );
    }
    return <React.Fragment key={idx}>{seg.value}</React.Fragment>;
  });
}

export const ChatMarkdown: React.FC<ChatMarkdownProps> = ({
  text,
  isUser = false,
  activeFilePath,
  securityFindings,
  onApplyCodeToFile,
  onOpenFile,
}) => {
  if (isUser) {
    return <div className="whitespace-pre-wrap break-words">{text}</div>;
  }

  const blocks = parseMarkdownBlocks(text);

  return (
    <div className="space-y-2 break-words">
      {blocks.map((block, index) => {
        if (block.type === 'code') {
          return (
            <FencedCodeCard
              key={index}
              language={block.language}
              code={block.code}
              activeFilePath={activeFilePath}
              onApplyCodeToFile={onApplyCodeToFile}
            />
          );
        }

        if (block.type === 'heading') {
          const sizeClass =
            block.level === 1
              ? 'text-base font-bold text-[var(--kb-text)]'
              : block.level === 2
              ? 'text-sm font-semibold text-[var(--kb-text)]'
              : 'text-[13px] font-semibold text-[var(--kb-text)]';
          return (
            <div key={index} className={sizeClass}>
              {renderInlineSegments(block.text)}
            </div>
          );
        }

        if (block.type === 'list') {
          return (
            <ul key={index} className="list-disc pl-5 space-y-1">
              {block.items.map((item, i) => (
                <li key={i} className="text-sm leading-relaxed">
                  {renderInlineSegments(item)}
                </li>
              ))}
            </ul>
          );
        }

        return (
          <p key={index} className="text-sm leading-relaxed whitespace-pre-wrap">
            {renderInlineSegments(block.text)}
          </p>
        );
      })}

      {securityFindings !== undefined && (
        <div
          data-testid="security-findings-panel"
          className="mt-2.5 pt-2.5 border-t border-[var(--kb-border)] space-y-1.5"
        >
          {securityFindings.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-[var(--kb-success)] bg-[var(--kb-success-soft)] border border-[var(--kb-success-border)] rounded-lg px-2.5 py-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Критичних зауважень безпеки не виявлено</span>
            </div>
          ) : (
            securityFindings.slice(0, 6).map((f, idx) => {
              const badgeColor =
                f.severity === 'high'
                  ? 'text-[var(--kb-danger)] border-[var(--kb-danger-border)] bg-[var(--kb-danger-soft)]'
                  : f.severity === 'medium'
                  ? 'text-[var(--kb-warning)] border-[var(--kb-warning-border)] bg-[var(--kb-warning-soft)]'
                  : 'text-[var(--kb-accent-text)] border-[var(--kb-accent-border)] bg-[var(--kb-accent-soft)]';
              return (
                <div
                  key={idx}
                  className="rounded-lg border border-[var(--kb-border)] bg-[var(--kb-surface)] p-2.5 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <ShieldAlert className="w-3.5 h-3.5 text-[var(--kb-warning)] shrink-0" />
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold uppercase ${badgeColor}`}>
                        {f.severity}
                      </span>
                      <span className="font-medium text-[var(--kb-text)] truncate">{f.category}</span>
                    </div>
                    {onOpenFile && (
                      <button
                        type="button"
                        onClick={() => onOpenFile(f.path)}
                        className="text-[var(--kb-accent-text)] hover:underline font-mono shrink-0 cursor-pointer"
                      >
                        {f.path}:{f.line}
                      </button>
                    )}
                  </div>
                  <p className="text-[var(--kb-text-body)]">{f.message}</p>
                  <p className="text-[var(--kb-text-muted)]">Рекомендація: {f.suggestion}</p>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
