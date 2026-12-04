import React, { useEffect, useState } from 'react';
import { Plus, Sparkles, Trash2, Wrench } from 'lucide-react';
import type { CustomSkill } from '../shared/types';

const SKILLS_STORAGE_KEY = 'kodabridge_custom_skills';

const BUILTIN_SKILLS: CustomSkill[] = [
  {
    id: 'skill-ts-strict',
    title: 'Суворий TypeScript експерт',
    description: 'Забороняє використання any, вимагає строгі інтерфейси та генераки для всіх функцій.',
    systemPromptAddition: 'Завжди пиши надзвичайно чистий, суворий TypeScript без жодного типу any. Використовуй детальні дженерики та інтерфейси.',
    enabled: true,
  },
  {
    id: 'skill-tailwind-design',
    title: 'Tailwind CSS UI/UX Магістр',
    description: 'Дотримується сучасних дизайн-систем, гармонійних кольорів, темної палітри та адаптивних сіток.',
    systemPromptAddition: 'Створюй розкішні, бездоганні UI-інтерфейси на Tailwind CSS з глибокою естетикою, чіткою ієрархією та відсутністю шаблонних заглушок.',
    enabled: true,
  },
  {
    id: 'skill-owasp-security',
    title: 'OWASP Security Guard',
    description: 'Автоматично перевіряє код на вразливості, небезпечні виклики eval та витік секретів.',
    systemPromptAddition: 'Завжди перевіряй написаний та змінений код на відповідність OWASP Top 10, виключаючи небезпечний ввід та інʼєкції.',
    enabled: true,
  },
];

function loadCustomSkills(): CustomSkill[] {
  if (typeof localStorage === 'undefined') return BUILTIN_SKILLS;
  try {
    const raw = localStorage.getItem(SKILLS_STORAGE_KEY);
    if (!raw) return BUILTIN_SKILLS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : BUILTIN_SKILLS;
  } catch {
    return BUILTIN_SKILLS;
  }
}

export const SkillsManagerView: React.FC<{ onSkillsChange?: (skills: CustomSkill[]) => void }> = ({
  onSkillsChange,
}) => {
  const [skills, setSkills] = useState<CustomSkill[]>(loadCustomSkills);
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [promptAdd, setPromptAdd] = useState('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(SKILLS_STORAGE_KEY, JSON.stringify(skills));
    } catch {
      // Ignore
    }
    onSkillsChange?.(skills);
  }, [skills, onSkillsChange]);

  const handleToggle = (id: string) => {
    setSkills((prev) => prev.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)));
  };

  const handleDelete = (id: string) => {
    setSkills((prev) => prev.filter((s) => s.id !== id));
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !promptAdd.trim()) return;
    const newSkill: CustomSkill = {
      id: `skill-${Date.now()}`,
      title: title.trim(),
      description: desc.trim() || 'Користувацький скіл автоматичного навчання',
      systemPromptAddition: promptAdd.trim(),
      enabled: true,
    };
    setSkills((prev) => [newSkill, ...prev]);
    setTitle('');
    setDesc('');
    setPromptAdd('');
    setAdding(false);
  };

  return (
    <section
      aria-label="Скіли та автоматичне навчання ШІ"
      className="flex-1 h-full overflow-y-auto bg-[var(--kb-bg)] p-4 lg:p-8"
    >
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[var(--kb-text)] flex items-center gap-2">
              <Wrench className="w-5 h-5 text-[var(--kb-accent-text)]" />
              <span>Скіли та автоматичне навчання ШІ ({skills.length})</span>
            </h1>
            <p className="text-sm text-[var(--kb-text-muted)] mt-1">
              Навчайте модель додатковим скілам та інструкціям, які автоматично інтегруються у системний промпт ШІ.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className="px-4 py-2 text-xs font-semibold bg-[var(--kb-accent)] hover:bg-[var(--kb-accent-hover)] text-[var(--kb-on-accent)] rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Створити скіл</span>
          </button>
        </div>

        {adding && (
          <form
            onSubmit={handleCreate}
            className="p-5 rounded-2xl bg-[var(--kb-surface)] border border-[var(--kb-border)] space-y-3 shadow-xl"
          >
            <h2 className="text-sm font-semibold text-[var(--kb-text)]">Новий скіл автоматичного навчання</h2>
            <div className="space-y-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Назва скіла (напр.: Python FastAPI Експерт)..."
                className="w-full px-3 py-2 text-sm bg-[var(--kb-bg)] border border-[var(--kb-border)] focus:border-[var(--kb-accent)] rounded-xl text-[var(--kb-text)] outline-none"
              />
              <input
                type="text"
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder="Короткий опис скіла..."
                className="w-full px-3 py-2 text-xs bg-[var(--kb-bg)] border border-[var(--kb-border)] focus:border-[var(--kb-accent)] rounded-xl text-[var(--kb-text)] outline-none"
              />
              <textarea
                rows={3}
                value={promptAdd}
                onChange={(e) => setPromptAdd(e.target.value)}
                placeholder="Інструкції для системи (напр.: Завжди використовуй async/def, аннотації типів та Pydantic)..."
                className="w-full px-3 py-2 text-xs font-mono bg-[var(--kb-bg)] border border-[var(--kb-border)] focus:border-[var(--kb-accent)] rounded-xl text-[var(--kb-text)] outline-none resize-none"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdding(false)}
                className="px-3 py-2 text-xs text-[var(--kb-text-muted)] hover:text-[var(--kb-text)] cursor-pointer"
              >
                Скасувати
              </button>
              <button
                type="submit"
                disabled={!title.trim() || !promptAdd.trim()}
                className="px-4 py-2 text-xs font-semibold bg-[var(--kb-accent)] text-[var(--kb-on-accent)] rounded-xl cursor-pointer disabled:opacity-40"
              >
                Зберегти та активувати скіл
              </button>
            </div>
          </form>
        )}

        <div className="space-y-3">
          {skills.map((skill) => (
            <div
              key={skill.id}
              className="p-4 rounded-2xl bg-[var(--kb-surface)] border border-[var(--kb-border)] flex items-start justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[var(--kb-accent-text)] shrink-0" />
                  <h3 className="text-sm font-semibold text-[var(--kb-text)] truncate">{skill.title}</h3>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase border ${
                      skill.enabled
                        ? 'bg-[var(--kb-success-soft)] border-[var(--kb-success-border)] text-[var(--kb-success)]'
                        : 'bg-[var(--kb-elevated)] border-[var(--kb-border)] text-[var(--kb-text-muted)]'
                    }`}
                  >
                    {skill.enabled ? 'Активний' : 'Вимкнений'}
                  </span>
                </div>
                <p className="text-xs text-[var(--kb-text-body)]">{skill.description}</p>
                <pre className="p-2 rounded-lg bg-[var(--kb-bg)] font-mono text-[11px] text-[var(--kb-text-muted)] whitespace-pre-wrap break-all">
                  {skill.systemPromptAddition}
                </pre>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggle(skill.id)}
                  aria-label={skill.enabled ? 'Вимкнути скіл' : 'Увімкнути скіл'}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                    skill.enabled
                      ? 'bg-[var(--kb-elevated)] border-[var(--kb-border)] text-[var(--kb-text)]'
                      : 'bg-[var(--kb-accent)] border-transparent text-[var(--kb-on-accent)]'
                  }`}
                >
                  {skill.enabled ? 'Вимкнути' : 'Увімкнути'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(skill.id)}
                  aria-label={`Видалити скіл ${skill.title}`}
                  className="p-1.5 text-[var(--kb-text-muted)] hover:text-[var(--kb-danger)] rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
