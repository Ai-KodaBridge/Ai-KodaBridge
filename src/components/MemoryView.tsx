import React, { useState } from 'react';
import { Brain, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { MemoryCategory, MemoryItem } from '../shared/types';

interface MemoryViewProps {
  memories: MemoryItem[];
  onAddMemory: (category: MemoryCategory, content: string) => Promise<boolean>;
  onDeleteMemory: (id: string) => void;
  onClearMemories: () => void;
}

const CATEGORY_META: Record<MemoryCategory, { label: string; badgeClass: string }> = {
  preference: {
    label: 'Правило',
    badgeClass: 'bg-[var(--kb-accent-soft)] text-[var(--kb-accent-text)] border-[var(--kb-accent-border)]',
  },
  fact: {
    label: 'Факт',
    badgeClass: 'bg-[var(--kb-success-soft)] text-[var(--kb-success)] border-[var(--kb-success-border)]',
  },
  pattern: {
    label: 'Патерн',
    badgeClass: 'bg-[var(--kb-elevated)] text-[var(--kb-text)] border-[var(--kb-border)]',
  },
  correction: {
    label: 'Виправлення',
    badgeClass: 'bg-[var(--kb-warning-soft)] text-[var(--kb-warning)] border-[var(--kb-warning-border)]',
  },
};

export const MemoryView: React.FC<MemoryViewProps> = ({
  memories,
  onAddMemory,
  onDeleteMemory,
  onClearMemories,
}) => {
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<MemoryCategory>('preference');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || saving) return;
    setSaving(true);
    const ok = await onAddMemory(category, content.trim());
    setSaving(false);
    if (ok) setContent('');
  };

  return (
    <section
      aria-label="Довготривала памʼять та навчання ШІ"
      className="flex-1 h-full overflow-y-auto bg-[var(--kb-bg)] p-4 lg:p-6"
    >
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--kb-border)]">
          <div>
            <h1 className="text-base lg:text-lg font-semibold text-[var(--kb-text)] flex items-center gap-2">
              <Brain className="w-5 h-5 text-[var(--kb-accent-text)]" />
              <span>Памʼять та самонавчання ШІ ({memories.length})</span>
            </h1>
            <p className="text-xs text-[var(--kb-text-muted)] mt-1">
              ШІ зберігає ваші правила, факти про код і виправлення між сесіями на ПК та телефоні й автоматично враховує їх у кожній відповіді.
            </p>
          </div>

          {memories.length > 0 && (
            <button
              type="button"
              onClick={onClearMemories}
              className="px-3 py-1.5 text-xs font-medium text-[var(--kb-danger)] hover:bg-[var(--kb-danger-soft)] border border-[var(--kb-danger-border)] rounded-lg cursor-pointer"
            >
              Очистити все
            </button>
          )}
        </div>

        {/* Add Memory Form */}
        <form
          onSubmit={handleSubmit}
          className="p-4 rounded-xl bg-[var(--kb-surface)] border border-[var(--kb-border)] space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="memory-rule-input" className="text-xs font-semibold text-[var(--kb-text)]">
              Навчити ШІ новому правилу або факту
            </label>
            <div className="flex items-center gap-1 p-0.5 bg-[var(--kb-bg)] border border-[var(--kb-border)] rounded-lg">
              {(['preference', 'fact', 'pattern', 'correction'] as MemoryCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md cursor-pointer transition-colors ${
                    category === cat
                      ? 'bg-[var(--kb-elevated)] text-[var(--kb-text)]'
                      : 'text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]'
                  }`}
                >
                  {CATEGORY_META[cat].label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap gap-2">
            <input
              id="memory-rule-input"
              type="text"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Напр.: Завжди пиши чистий TypeScript без any і додавай коментарі українською"
              className="flex-1 min-w-[200px] px-3 py-2 text-sm bg-[var(--kb-bg)] border border-[var(--kb-border)] focus:border-[var(--kb-accent)] rounded-lg text-[var(--kb-text)] placeholder:text-[var(--kb-text-muted)] outline-none"
            />
            <button
              type="submit"
              disabled={!content.trim() || saving}
              className="px-4 py-2 text-xs font-semibold bg-[var(--kb-accent)] hover:bg-[var(--kb-accent-hover)] disabled:opacity-40 text-[var(--kb-on-accent)] rounded-lg flex items-center gap-1.5 cursor-pointer shrink-0 min-h-[38px]"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Запамʼятати</span>
            </button>
          </div>
        </form>

        {/* Learned Memories List */}
        {memories.length === 0 ? (
          <div className="p-8 rounded-xl bg-[var(--kb-surface)] border border-[var(--kb-border)] text-center space-y-2">
            <Sparkles className="w-6 h-6 text-[var(--kb-accent-text)] mx-auto" />
            <p className="text-sm font-medium text-[var(--kb-text)]">Памʼять поки що порожня</p>
            <p className="text-xs text-[var(--kb-text-muted)] max-w-md mx-auto">
              Напишіть у чаті «Запамʼятай: ...», оцініть відповідь кнопками Корисно / Виправити або додайте правило вище — модель одразу запамʼятає його назавжди.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--kb-border-subtle)] border border-[var(--kb-border)] rounded-xl bg-[var(--kb-surface)] overflow-hidden">
            {memories.map((item) => {
              const meta = CATEGORY_META[item.category] ?? CATEGORY_META.fact;
              return (
                <div key={item.id} className="p-3.5 flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className={`px-2 py-0.5 rounded border font-medium ${meta.badgeClass}`}>
                        {meta.label}
                      </span>
                      <span className="text-[var(--kb-text-muted)] font-mono">
                        Рейтинг: {item.score > 0 ? `+${item.score}` : item.score}
                      </span>
                      <span className="text-[var(--kb-text-muted)]">·</span>
                      <span className="text-[var(--kb-text-muted)] font-mono">Використано: {item.uses}</span>
                    </div>
                    <p className="text-sm text-[var(--kb-text-body)] leading-snug break-words">{item.content}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteMemory(item.id)}
                    aria-label="Видалити запис з памʼяті"
                    className="p-1.5 text-[var(--kb-text-muted)] hover:text-[var(--kb-danger)] rounded-md cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
