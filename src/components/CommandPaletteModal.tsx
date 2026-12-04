import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  Command,
  Download,
  FileCode2,
  History,
  Kanban,
  Palette,
  QrCode,
  Search,
  ShieldAlert,
  Terminal,
  X,
} from 'lucide-react';
import type { AiPersona, ThemeId } from '../shared/types';
import { THEMES } from '../utils/themeConfig';

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  filePaths: string[];
  activeTheme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  onOpenFile: (path: string) => void;
  onRunSlashCommand: (command: string, persona?: AiPersona) => void;
  onOpenSection: (section: 'workbench' | 'tasks' | 'memory' | 'changes') => void;
  onOpenAudit: () => void;
  onOpenConnect: () => void;
  onExportSession: () => void;
}

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  filePaths,
  activeTheme,
  onSelectTheme,
  onOpenFile,
  onRunSlashCommand,
  onOpenSection,
  onOpenAudit,
  onOpenConnect,
  onExportSession,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isOpen]);

  const items = useMemo<PaletteItem[]>(() => {
    const actions: PaletteItem[] = [
      {
        id: 'act-tasks',
        group: 'Інструменти',
        label: 'Відкрити канбан-дошку завдань для ШІ',
        hint: 'Постановка і запуск задач',
        icon: <Kanban className="w-4 h-4 text-[var(--kb-accent-text)]" />,
        onSelect: () => {
          onOpenSection('tasks');
          onClose();
        },
      },
      {
        id: 'act-audit',
        group: 'Інструменти',
        label: 'Аудит безпеки проєкту (OWASP)',
        hint: 'Перевірити всі файли',
        icon: <ShieldAlert className="w-4 h-4 text-[var(--kb-warning)]" />,
        onSelect: () => {
          onClose();
          onOpenAudit();
        },
      },
      {
        id: 'act-memory',
        group: 'Інструменти',
        label: 'Відкрити памʼять та навчання ШІ',
        hint: 'Правила проєкту',
        icon: <Brain className="w-4 h-4 text-[var(--kb-accent-text)]" />,
        onSelect: () => {
          onOpenSection('memory');
          onClose();
        },
      },
      {
        id: 'act-changes',
        group: 'Інструменти',
        label: 'Відкрити історію змін файлів',
        hint: 'Diff та відкат',
        icon: <History className="w-4 h-4 text-[var(--kb-accent-text)]" />,
        onSelect: () => {
          onOpenSection('changes');
          onClose();
        },
      },
      {
        id: 'act-connect',
        group: 'Інструменти',
        label: 'Підключити ПК або смартфон (QR)',
        hint: 'Синхронізація пристроїв',
        icon: <QrCode className="w-4 h-4 text-[var(--kb-accent-text)]" />,
        onSelect: () => {
          onClose();
          onOpenConnect();
        },
      },
      {
        id: 'act-export',
        group: 'Інструменти',
        label: 'Експортувати діалог у Markdown',
        hint: '.md звіт сесії',
        icon: <Download className="w-4 h-4 text-[var(--kb-accent-text)]" />,
        onSelect: () => {
          onClose();
          onExportSession();
        },
      },
      {
        id: 'cmd-review',
        group: 'ШІ-команди',
        label: '/review — Код-ревʼю поточного файлу',
        hint: 'Персона: Безпека',
        icon: <Terminal className="w-4 h-4 text-[var(--kb-success)]" />,
        onSelect: () => {
          onClose();
          onRunSlashCommand('/review', 'security');
        },
      },
      {
        id: 'cmd-test',
        group: 'ШІ-команди',
        label: '/test — Згенерувати модульні тести',
        hint: 'node:test',
        icon: <Terminal className="w-4 h-4 text-[var(--kb-success)]" />,
        onSelect: () => {
          onClose();
          onRunSlashCommand('/test', 'tester');
        },
      },
      {
        id: 'cmd-refactor',
        group: 'ШІ-команди',
        label: '/refactor — Очистити і оптимізувати код',
        hint: 'SOLID + TypeScript',
        icon: <Terminal className="w-4 h-4 text-[var(--kb-success)]" />,
        onSelect: () => {
          onClose();
          onRunSlashCommand('/refactor', 'refactor');
        },
      },
      {
        id: 'cmd-arch',
        group: 'ШІ-команди',
        label: '/arch — Архітектурний розбір проєкту',
        hint: 'Персона: Архітектор',
        icon: <Terminal className="w-4 h-4 text-[var(--kb-success)]" />,
        onSelect: () => {
          onClose();
          onRunSlashCommand('/arch', 'architect');
        },
      },
      ...THEMES.map((t) => ({
        id: `theme-${t.id}`,
        group: 'Теми оформлення',
        label: `Тема: ${t.label}`,
        hint: activeTheme === t.id ? 'Активна' : t.description,
        icon: <Palette className="w-4 h-4 text-[var(--kb-accent-text)]" />,
        onSelect: () => {
          onSelectTheme(t.id);
          onClose();
        },
      })),
      ...filePaths.map((p) => ({
        id: `file-${p}`,
        group: 'Файли проєкту',
        label: p,
        hint: 'Відкрити в редакторі',
        icon: <FileCode2 className="w-4 h-4 text-[var(--kb-text-muted)]" />,
        onSelect: () => {
          onOpenFile(p);
          onClose();
        },
      })),
    ];

    const q = query.trim().toLowerCase();
    if (!q) return actions.slice(0, 14);
    return actions
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          (item.hint && item.hint.toLowerCase().includes(q)) ||
          item.group.toLowerCase().includes(q)
      )
      .slice(0, 16);
  }, [
    query,
    filePaths,
    activeTheme,
    onClose,
    onOpenAudit,
    onOpenSection,
    onOpenConnect,
    onExportSession,
    onRunSlashCommand,
    onSelectTheme,
    onOpenFile,
  ]);

  if (!isOpen) return null;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
      return;
    }
    if (e.key === 'Enter' && items[selectedIndex]) {
      e.preventDefault();
      items[selectedIndex].onSelect();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Палітра швидких команд"
      data-testid="command-palette-modal"
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-start justify-center pt-[10vh] px-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl rounded-2xl bg-[var(--kb-surface)] border border-[var(--kb-border)] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--kb-border)] flex items-center gap-2.5">
          <Search className="w-4 h-4 text-[var(--kb-text-muted)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Пошук файлу, ШІ-команди або теми (Ctrl+K)..."
            className="flex-1 bg-transparent text-sm text-[var(--kb-text)] placeholder:text-[var(--kb-text-muted)] outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити палітру команд"
            className="p-1 text-[var(--kb-text-muted)] hover:text-[var(--kb-text)] rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto divide-y divide-[var(--kb-border-subtle)]">
          {items.length === 0 ? (
            <div className="p-6 text-center text-xs text-[var(--kb-text-muted)]">
              Нічого не знайдено за запитом «{query}».
            </div>
          ) : (
            items.map((item, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={item.onSelect}
                  className={`w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors ${
                    active ? 'bg-[var(--kb-accent-soft)]' : 'hover:bg-[var(--kb-elevated)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="shrink-0">{item.icon}</span>
                    <div className="min-w-0">
                      <div className="text-sm text-[var(--kb-text)] truncate">{item.label}</div>
                      {item.hint && (
                        <div className="text-[11px] text-[var(--kb-text-muted)] truncate">
                          {item.hint}
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="text-[11px] text-[var(--kb-text-muted)] shrink-0">
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-[var(--kb-border)] bg-[var(--kb-bg)] flex items-center justify-between text-[11px] text-[var(--kb-text-muted)]">
          <span className="flex items-center gap-1.5">
            <Command className="w-3 h-3" />
            <span>Навігація: ↑ ↓ · Enter · Esc</span>
          </span>
          <span>{items.length} дій</span>
        </div>
      </div>
    </div>
  );
};
