import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Code2,
  FileCode2,
  Kanban,
  Loader2,
  MessageSquareCode,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AiPersona,
  KanbanTask,
  KanbanTaskPriority,
  KanbanTaskStatus,
  PendingFileChange,
  ProjectSummary,
} from '../shared/types';

interface KanbanBoardViewProps {
  projectName: string;
  projects: ProjectSummary[];
  activeProjectId?: string;
  tasks: KanbanTask[];
  filePaths: string[];
  pendingChanges: PendingFileChange[];
  aiBusy: boolean;
  onSelectProject: (projectId: string) => void;
  onCreateTask: (input: {
    title: string;
    description?: string;
    priority?: KanbanTaskPriority;
    targetFiles?: string[];
    persona?: AiPersona;
  }) => Promise<boolean> | boolean;
  onUpdateTask: (
    taskId: string,
    patch: { status?: KanbanTaskStatus; priority?: KanbanTaskPriority }
  ) => Promise<boolean> | boolean;
  onDeleteTask: (taskId: string) => Promise<boolean> | boolean;
  onRunTaskWithAi: (taskId: string) => Promise<boolean> | boolean;
  onRunNextTask: () => Promise<boolean> | boolean;
  onOpenFile: (path: string) => void;
  onOpenChat: () => void;
}

const COLUMNS: Array<{
  id: KanbanTaskStatus;
  title: string;
  shortTitle: string;
  emptyHint: string;
}> = [
  {
    id: 'todo',
    title: 'Черга',
    shortTitle: 'Черга',
    emptyHint: 'Додайте задачу вище, щоб поставити її ШІ на виконання.',
  },
  {
    id: 'in_progress',
    title: 'В роботі',
    shortTitle: 'Робота',
    emptyHint: 'Зараз ШІ не виконує активну задачу.',
  },
  {
    id: 'review',
    title: 'На перевірці',
    shortTitle: 'Перевірка',
    emptyHint: 'Тут зʼявляться задачі, де ШІ запропонував зміни коду.',
  },
  {
    id: 'done',
    title: 'Готово',
    shortTitle: 'Готово',
    emptyHint: 'Завершені задачі відображатимуться тут.',
  },
];

const PRIORITY_META: Record<
  KanbanTaskPriority,
  { label: string; colorClass: string }
> = {
  high: { label: 'Високий', colorClass: 'text-[var(--kb-danger-text)] font-semibold' },
  medium: { label: 'Середній', colorClass: 'text-[var(--kb-warning)] font-medium' },
  low: { label: 'Низький', colorClass: 'text-[var(--kb-text-muted)]' },
};

const PERSONA_LABEL: Record<AiPersona, string> = {
  genius: 'Універсал',
  architect: 'Архітектор',
  security: 'Безпека',
  refactor: 'Рефактор',
  tester: 'Тести',
};

const STATUS_ORDER: KanbanTaskStatus[] = ['todo', 'in_progress', 'review', 'done'];

export const KanbanBoardView: React.FC<KanbanBoardViewProps> = ({
  projectName,
  projects,
  activeProjectId,
  tasks,
  filePaths,
  pendingChanges,
  aiBusy,
  onSelectProject,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
  onRunTaskWithAi,
  onRunNextTask,
  onOpenFile,
  onOpenChat,
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [showDetails, setShowDetails] = useState(false);
  const [priority, setPriority] = useState<KanbanTaskPriority>('medium');
  const [persona, setPersona] = useState<AiPersona>('genius');
  const [targetFile, setTargetFile] = useState('');
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | KanbanTaskPriority>('all');
  const [mobileColumn, setMobileColumn] = useState<KanbanTaskStatus>('todo');
  const [submitting, setSubmitting] = useState(false);
  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);
  const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<KanbanTaskStatus | null>(null);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((task) => {
      if (priorityFilter !== 'all' && task.priority !== priorityFilter) return false;
      if (!q) return true;
      return (
        task.title.toLowerCase().includes(q) ||
        (task.description ?? '').toLowerCase().includes(q) ||
        (task.targetFiles ?? []).some((f) => f.toLowerCase().includes(q))
      );
    });
  }, [tasks, search, priorityFilter]);

  const tasksByStatus = useMemo(() => {
    const map: Record<KanbanTaskStatus, KanbanTask[]> = {
      todo: [],
      in_progress: [],
      review: [],
      done: [],
    };
    for (const task of filteredTasks) {
      map[task.status].push(task);
    }
    return map;
  }, [filteredTasks]);

  const todoCount = useMemo(() => tasks.filter((t) => t.status === 'todo').length, [tasks]);
  const doneCount = useMemo(() => tasks.filter((t) => t.status === 'done').length, [tasks]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (cleanTitle.length < 2 || submitting) return;
    setSubmitting(true);
    try {
      const ok = await onCreateTask({
        title: cleanTitle,
        description: description.trim() || undefined,
        priority,
        persona,
        targetFiles: targetFile ? [targetFile] : [],
      });
      if (ok) {
        setTitle('');
        setDescription('');
        setTargetFile('');
        setShowDetails(false);
        setMobileColumn('todo');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRunTask = async (taskId: string) => {
    if (aiBusy || runningTaskId) return;
    setRunningTaskId(taskId);
    setMobileColumn('in_progress');
    try {
      await onRunTaskWithAi(taskId);
    } finally {
      setRunningTaskId(null);
    }
  };

  const handleRunNext = async () => {
    if (aiBusy || runningTaskId || todoCount === 0) return;
    setRunningTaskId('next');
    setMobileColumn('in_progress');
    try {
      await onRunNextTask();
    } finally {
      setRunningTaskId(null);
    }
  };

  const handleDropOnColumn = (colId: KanbanTaskStatus) => {
    setDragOverCol(null);
    if (!draggingTaskId) return;
    const task = tasks.find((t) => t.id === draggingTaskId);
    setDraggingTaskId(null);
    if (task && task.status !== colId) {
      void onUpdateTask(task.id, { status: colId });
    }
  };

  const renderCard = (task: KanbanTask) => {
    const idx = STATUS_ORDER.indexOf(task.status);
    const prevStatus = idx > 0 ? STATUS_ORDER[idx - 1] : null;
    const nextStatus = idx < STATUS_ORDER.length - 1 ? STATUS_ORDER[idx + 1] : null;
    const priorityInfo = PRIORITY_META[task.priority];
    const isTaskRunning = task.status === 'in_progress' || runningTaskId === task.id;
    const pendingMatchCount = (task.editedPaths ?? []).filter((p) =>
      pendingChanges.some((c) => c.path === p)
    ).length;

    return (
      <article
        key={task.id}
        data-testid={`kanban-card-${task.id}`}
        draggable={!isTaskRunning}
        onDragStart={() => setDraggingTaskId(task.id)}
        onDragEnd={() => {
          setDraggingTaskId(null);
          setDragOverCol(null);
        }}
        className="rounded-lg border border-[var(--kb-border)] bg-[var(--kb-bg)] p-3 space-y-2.5 transition-colors hover:border-[var(--kb-accent-border)]"
      >
        {/* Quiet 1-line metadata without static pill clutter */}
        <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--kb-text-muted)]">
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <span className={priorityInfo.colorClass}>{priorityInfo.label}</span>
            <span aria-hidden="true">·</span>
            <span>{PERSONA_LABEL[task.persona || 'genius']}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {task.createdBy === 'phone' ? 'Телефон' : 'ПК'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onDeleteTask(task.id)}
            aria-label={`Видалити задачу «${task.title}»`}
            className="p-1 text-[var(--kb-text-muted)] hover:text-[var(--kb-danger-text)] rounded cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <h3 className="text-sm font-semibold text-[var(--kb-text)] leading-snug break-words">
          {task.title}
        </h3>

        {task.description && (
          <p className="text-xs text-[var(--kb-text-muted)] leading-relaxed line-clamp-3 break-words">
            {task.description}
          </p>
        )}

        {task.targetFiles && task.targetFiles.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            {task.targetFiles.map((filePath) => (
              <button
                key={filePath}
                type="button"
                onClick={() => onOpenFile(filePath)}
                className="inline-flex items-center gap-1 text-[var(--kb-accent-text)] hover:underline cursor-pointer truncate max-w-full"
              >
                <FileCode2 className="w-3 h-3 shrink-0" />
                <span className="truncate">{filePath}</span>
              </button>
            ))}
          </div>
        )}

        {isTaskRunning && (
          <div className="flex items-center gap-2 text-xs text-[var(--kb-accent-text)] py-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>ШІ виконує задачу та редагує код...</span>
          </div>
        )}

        {task.error && (
          <div
            role="status"
            className="flex items-start gap-1.5 text-[11px] text-[var(--kb-danger-text)] bg-[var(--kb-danger-soft)] border border-[var(--kb-danger-border)] rounded-md px-2 py-1.5"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span className="break-words">{task.error}</span>
          </div>
        )}

        {task.aiSummary && !isTaskRunning && (
          <div className="text-[11px] text-[var(--kb-text-body)] border-t border-[var(--kb-border-subtle)] pt-2 space-y-1.5">
            <p className="line-clamp-3 text-[var(--kb-text-muted)] break-words">
              {task.aiSummary}
            </p>
            {task.editedPaths && task.editedPaths.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {task.editedPaths.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onOpenFile(p)}
                    className="inline-flex items-center gap-1 font-mono text-[var(--kb-success)] hover:underline cursor-pointer"
                  >
                    <Code2 className="w-3 h-3 shrink-0" />
                    <span>{p}</span>
                  </button>
                ))}
                {pendingMatchCount > 0 && (
                  <span className="text-[10px] text-[var(--kb-warning)] tabular-nums">
                    ({pendingMatchCount} очікує Diff)
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* Action controls */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--kb-border-subtle)]">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!prevStatus || isTaskRunning}
              onClick={() => prevStatus && onUpdateTask(task.id, { status: prevStatus })}
              aria-label={`Перемістити «${task.title}» в попередню колонку`}
              className="p-1.5 rounded-md border border-[var(--kb-border)] bg-[var(--kb-surface)] text-[var(--kb-text-muted)] hover:text-[var(--kb-text)] disabled:opacity-35 cursor-pointer min-h-[32px] min-w-[32px] flex items-center justify-center"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!nextStatus || isTaskRunning}
              onClick={() => nextStatus && onUpdateTask(task.id, { status: nextStatus })}
              aria-label={`Перемістити «${task.title}» в наступну колонку`}
              className="p-1.5 rounded-md border border-[var(--kb-border)] bg-[var(--kb-surface)] text-[var(--kb-text-muted)] hover:text-[var(--kb-text)] disabled:opacity-35 cursor-pointer min-h-[32px] min-w-[32px] flex items-center justify-center"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {task.linkedMessageId && (
              <button
                type="button"
                onClick={onOpenChat}
                aria-label={`Відкрити відповідь ШІ для «${task.title}»`}
                title="Перейти в чат ШІ"
                className="p-1.5 rounded-md border border-[var(--kb-border)] bg-[var(--kb-surface)] text-[var(--kb-text-muted)] hover:text-[var(--kb-text)] cursor-pointer min-h-[32px] min-w-[32px] flex items-center justify-center"
              >
                <MessageSquareCode className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {task.status === 'review' ? (
            <div className="flex items-center gap-1.5">
              {task.editedPaths?.[0] && (
                <button
                  type="button"
                  onClick={() => onOpenFile(task.editedPaths![0])}
                  className="px-2.5 py-1.5 rounded-md border border-[var(--kb-border)] bg-[var(--kb-surface)] hover:bg-[var(--kb-elevated)] text-xs font-medium text-[var(--kb-text)] cursor-pointer whitespace-nowrap"
                >
                  Перевірити код
                </button>
              )}
              <button
                type="button"
                onClick={() => onUpdateTask(task.id, { status: 'done' })}
                className="px-2.5 py-1.5 rounded-md bg-[var(--kb-accent)] hover:bg-[var(--kb-accent-hover)] text-xs font-semibold text-[var(--kb-on-accent)] cursor-pointer flex items-center gap-1 whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Готово</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={aiBusy || isTaskRunning}
              onClick={() => handleRunTask(task.id)}
              data-testid={`run-task-btn-${task.id}`}
              className="px-2.5 py-1.5 rounded-md bg-[var(--kb-accent)] hover:bg-[var(--kb-accent-hover)] disabled:opacity-50 text-xs font-semibold text-[var(--kb-on-accent)] cursor-pointer flex items-center gap-1.5 whitespace-nowrap min-h-[32px]"
            >
              {isTaskRunning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              <span>{task.status === 'done' ? 'Повторити ШІ' : 'Виконати ШІ'}</span>
            </button>
          )}
        </div>
      </article>
    );
  };

  return (
    <section
      aria-label="Канбан-дошка завдань для ШІ"
      data-testid="kanban-board-view"
      className="flex-1 min-w-0 h-full flex flex-col bg-[var(--kb-bg)] overflow-hidden"
    >
      {/* Top Workspace Header & Primary Queue Action */}
      <div className="px-4 lg:px-6 py-4 border-b border-[var(--kb-border)] bg-[var(--kb-surface)] flex flex-col gap-3 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Kanban className="w-5 h-5 text-[var(--kb-accent-text)] shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base lg:text-lg font-bold text-[var(--kb-text)] whitespace-nowrap">
                  Завдання для ШІ
                </h1>
                <span className="text-xs text-[var(--kb-text-muted)] tabular-nums">
                  {projectName} · {doneCount}/{tasks.length} виконано
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {projects.length > 1 && (
              <label className="sr-only" htmlFor="kanban-project-select">
                Вибір проєкту
              </label>
            )}
            {projects.length > 1 && (
              <select
                id="kanban-project-select"
                value={activeProjectId || ''}
                onChange={(e) => onSelectProject(e.target.value)}
                className="px-2.5 py-2 text-xs font-medium rounded-lg border border-[var(--kb-border)] bg-[var(--kb-bg)] text-[var(--kb-text)] min-h-[38px] cursor-pointer"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    Проєкт: {p.name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={handleRunNext}
              disabled={aiBusy || todoCount === 0}
              data-testid="run-next-task-btn"
              className="px-4 py-2 text-xs lg:text-sm font-semibold rounded-lg bg-[var(--kb-accent)] hover:bg-[var(--kb-accent-hover)] disabled:opacity-45 text-[var(--kb-on-accent)] flex items-center gap-2 cursor-pointer whitespace-nowrap min-h-[38px]"
            >
              {aiBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>Запустити наступну ({todoCount})</span>
            </button>
          </div>
        </div>

        {/* Add Task Composer */}
        <form onSubmit={handleSubmit} className="space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <label htmlFor="kanban-task-title" className="sr-only">
              Назва задачі для ШІ
            </label>
            <input
              id="kanban-task-title"
              data-testid="kanban-task-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Поставте задачу ШІ (напр. «Додати валідацію email і тести»)..."
              className="flex-1 px-3 py-2 text-sm rounded-lg border border-[var(--kb-border)] bg-[var(--kb-bg)] text-[var(--kb-text)] placeholder:text-[var(--kb-text-muted)] focus:outline-none focus:border-[var(--kb-accent)] min-h-[40px]"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowDetails((v) => !v)}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-[var(--kb-border)] bg-[var(--kb-elevated)] text-[var(--kb-text-body)] hover:text-[var(--kb-text)] cursor-pointer whitespace-nowrap min-h-[40px]"
              >
                {showDetails ? 'Сховати опції' : 'Деталі та файл'}
              </button>
              <button
                type="submit"
                disabled={title.trim().length < 2 || submitting}
                data-testid="kanban-add-task-btn"
                className="px-4 py-2 text-xs lg:text-sm font-semibold rounded-lg bg-[var(--kb-elevated)] hover:bg-[var(--kb-accent-soft)] border border-[var(--kb-border)] text-[var(--kb-text)] disabled:opacity-45 flex items-center gap-1.5 cursor-pointer whitespace-nowrap min-h-[40px]"
              >
                <Plus className="w-4 h-4" />
                <span>Додати задачу</span>
              </button>
            </div>
          </div>

          {showDetails && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
              <select
                aria-label="Пріоритет задачі"
                value={priority}
                onChange={(e) => setPriority(e.target.value as KanbanTaskPriority)}
                className="px-2.5 py-2 text-xs rounded-lg border border-[var(--kb-border)] bg-[var(--kb-bg)] text-[var(--kb-text)] min-h-[38px]"
              >
                <option value="high">Пріоритет: Високий</option>
                <option value="medium">Пріоритет: Середній</option>
                <option value="low">Пріоритет: Низький</option>
              </select>

              <select
                aria-label="Роль ШІ для задачі"
                value={persona}
                onChange={(e) => setPersona(e.target.value as AiPersona)}
                className="px-2.5 py-2 text-xs rounded-lg border border-[var(--kb-border)] bg-[var(--kb-bg)] text-[var(--kb-text)] min-h-[38px]"
              >
                <option value="genius">Роль: Універсал</option>
                <option value="refactor">Роль: Рефакторинг</option>
                <option value="security">Роль: Безпека (OWASP)</option>
                <option value="tester">Роль: Тестувальник</option>
                <option value="architect">Роль: Архітектор</option>
              </select>

              <select
                aria-label="Цільовий файл задачі"
                value={targetFile}
                onChange={(e) => setTargetFile(e.target.value)}
                className="px-2.5 py-2 text-xs rounded-lg border border-[var(--kb-border)] bg-[var(--kb-bg)] text-[var(--kb-text)] min-h-[38px]"
              >
                <option value="">Файл: автоматично (ШІ обере)</option>
                {filePaths.map((p) => (
                  <option key={p} value={p}>
                    @{p}
                  </option>
                ))}
              </select>

              <textarea
                aria-label="Опис задачі"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="Додаткові технічні деталі або критерії приймання..."
                className="sm:col-span-3 px-3 py-2 text-xs rounded-lg border border-[var(--kb-border)] bg-[var(--kb-bg)] text-[var(--kb-text)] placeholder:text-[var(--kb-text-muted)] focus:outline-none focus:border-[var(--kb-accent)]"
              />
            </div>
          )}
        </form>

        {/* Search + Priority filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-[var(--kb-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Пошук задач"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Фільтр задач..."
              className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-[var(--kb-border)] bg-[var(--kb-bg)] text-[var(--kb-text)] placeholder:text-[var(--kb-text-muted)] min-h-[34px]"
            />
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--kb-bg)] border border-[var(--kb-border)]">
            {(
              [
                { id: 'all', label: 'Всі' },
                { id: 'high', label: 'Високий' },
                { id: 'medium', label: 'Середній' },
                { id: 'low', label: 'Низький' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setPriorityFilter(f.id)}
                className={`px-2.5 py-1 text-xs rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  priorityFilter === f.id
                    ? 'bg-[var(--kb-accent-soft)] text-[var(--kb-text)] font-semibold'
                    : 'text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Mobile Column Switcher */}
      <div className="lg:hidden px-3 py-2 border-b border-[var(--kb-border)] bg-[var(--kb-surface)] grid grid-cols-4 gap-1 shrink-0">
        {COLUMNS.map((col) => {
          const active = mobileColumn === col.id;
          const count = tasksByStatus[col.id].length;
          return (
            <button
              key={col.id}
              type="button"
              onClick={() => setMobileColumn(col.id)}
              className={`py-2 px-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap truncate ${
                active
                  ? 'bg-[var(--kb-accent)] text-[var(--kb-on-accent)] font-semibold'
                  : 'bg-[var(--kb-bg)] text-[var(--kb-text-muted)]'
              }`}
            >
              {col.shortTitle} ({count})
            </button>
          );
        })}
      </div>

      {/* Kanban Columns */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 lg:p-5">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 h-full">
          {COLUMNS.map((col) => {
            const colTasks = tasksByStatus[col.id];
            const isMobileHidden = mobileColumn !== col.id;
            const isDropActive = dragOverCol === col.id;

            return (
              <div
                key={col.id}
                data-testid={`kanban-col-${col.id}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverCol !== col.id) setDragOverCol(col.id);
                }}
                onDragLeave={() => {
                  if (dragOverCol === col.id) setDragOverCol(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnColumn(col.id);
                }}
                className={`${
                  isMobileHidden ? 'hidden lg:flex' : 'flex'
                } flex-col rounded-xl border transition-colors min-h-[260px] lg:min-h-0 bg-[var(--kb-surface)] ${
                  isDropActive
                    ? 'border-[var(--kb-accent)] bg-[var(--kb-accent-soft)]/30'
                    : 'border-[var(--kb-border)]'
                }`}
              >
                <div className="px-3.5 py-2.5 border-b border-[var(--kb-border)] flex items-center justify-between gap-2 shrink-0">
                  <h2 className="text-xs font-semibold text-[var(--kb-text)]">
                    {col.title}
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-[var(--kb-text-muted)]">
                    {colTasks.length}
                  </span>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5">
                  {colTasks.length === 0 ? (
                    <div className="h-28 flex items-center justify-center text-center px-3 text-xs text-[var(--kb-text-muted)]">
                      {col.emptyHint}
                    </div>
                  ) : (
                    colTasks.map(renderCard)
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
