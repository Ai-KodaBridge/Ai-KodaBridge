import crypto from 'node:crypto';
import type {
  AiPersona,
  DeviceRole,
  KanbanTask,
  KanbanTaskPriority,
  KanbanTaskStatus,
} from '../shared/types.ts';
import { isSafeRelativePath, normalizeWorkspacePath } from '../shared/workspaceUtils.ts';

export const MAX_PROJECT_TASKS = 80;
export const MAX_TASK_TITLE_CHARS = 180;
export const MAX_TASK_DESC_CHARS = 2000;

export function sanitizeTaskTitle(raw: string): string {
  return String(raw || '')
    .replace(/[\0-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TASK_TITLE_CHARS);
}

export function sanitizeTaskDescription(raw: string): string {
  return String(raw || '')
    .replace(/\0/g, '')
    .trim()
    .slice(0, MAX_TASK_DESC_CHARS);
}

export function sanitizeTargetFiles(rawFiles: unknown): string[] {
  if (!Array.isArray(rawFiles)) return [];
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const item of rawFiles) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || trimmed.startsWith('/') || trimmed.startsWith('\\') || !isSafeRelativePath(trimmed)) {
      continue;
    }
    const normalized = normalizeWorkspacePath(trimmed);
    if (!seen.has(normalized)) {
      seen.add(normalized);
      clean.push(normalized);
    }
    if (clean.length >= 6) break;
  }
  return clean;
}

export function normalizeTaskStatus(raw: unknown): KanbanTaskStatus {
  if (raw === 'in_progress' || raw === 'review' || raw === 'done') return raw;
  return 'todo';
}

export function normalizeTaskPriority(raw: unknown): KanbanTaskPriority {
  if (raw === 'high' || raw === 'low') return raw;
  return 'medium';
}

export function normalizeTaskPersona(raw: unknown): AiPersona {
  if (raw === 'architect' || raw === 'security' || raw === 'refactor' || raw === 'tester') {
    return raw;
  }
  return 'genius';
}

export function createDefaultProjectTasks(projectId: string, filePaths: string[]): KanbanTask[] {
  const now = Date.now();
  if (projectId === 'starter-app') {
    const mathFile = filePaths.includes('src/utils/math.ts') ? ['src/utils/math.ts'] : filePaths.slice(0, 1);
    const appFile = filePaths.includes('src/App.tsx') ? ['src/App.tsx'] : filePaths.slice(0, 1);
    return [
      {
        id: 'task-starter-1',
        title: 'Додати безпечну обробку ділення на нуль та edge-кейси',
        description: 'Перевірити математичні утиліти та додати коректні повідомлення про помилки для нульових значень.',
        status: 'todo',
        priority: 'high',
        targetFiles: mathFile,
        persona: 'refactor',
        createdBy: 'pc',
        createdAt: now - 3600_000,
        updatedAt: now - 3600_000,
      },
      {
        id: 'task-starter-2',
        title: 'Провести аудит компонента та додати unit-тести',
        description: 'Перевірити типізацію TypeScript і покрити базові сценарії тестами.',
        status: 'todo',
        priority: 'medium',
        targetFiles: appFile,
        persona: 'tester',
        createdBy: 'pc',
        createdAt: now - 1800_000,
        updatedAt: now - 1800_000,
      },
    ];
  }

  if (projectId === 'weather-api') {
    const serverFile = filePaths.includes('server.ts') ? ['server.ts'] : filePaths.slice(0, 1);
    return [
      {
        id: 'task-weather-1',
        title: 'Додати валідацію параметрів міста та кешування погоди',
        description: 'Захистити API-ендпоінт від порожніх або занадто довгих запитів та додати TTL кеш.',
        status: 'todo',
        priority: 'high',
        targetFiles: serverFile,
        persona: 'security',
        createdBy: 'pc',
        createdAt: now - 2400_000,
        updatedAt: now - 2400_000,
      },
    ];
  }

  return [];
}

export function createKanbanTask(
  tasks: KanbanTask[],
  input: {
    title: string;
    description?: string;
    priority?: unknown;
    status?: unknown;
    targetFiles?: unknown;
    persona?: unknown;
    createdBy?: DeviceRole;
  }
): { tasks: KanbanTask[]; task: KanbanTask } {
  const cleanTitle = sanitizeTaskTitle(input.title);
  if (cleanTitle.length < 2) {
    throw new Error('Назва задачі має містити щонайменше 2 символи');
  }
  const now = Date.now();
  const task: KanbanTask = {
    id: crypto.randomUUID(),
    title: cleanTitle,
    ...(input.description ? { description: sanitizeTaskDescription(input.description) } : {}),
    status: normalizeTaskStatus(input.status),
    priority: normalizeTaskPriority(input.priority),
    targetFiles: sanitizeTargetFiles(input.targetFiles),
    persona: normalizeTaskPersona(input.persona),
    createdBy: input.createdBy === 'phone' ? 'phone' : 'pc',
    createdAt: now,
    updatedAt: now,
  };

  const next = [task, ...tasks].slice(0, MAX_PROJECT_TASKS);
  return { tasks: next, task };
}

export function updateKanbanTask(
  tasks: KanbanTask[],
  taskId: string,
  patch: {
    title?: string;
    description?: string;
    status?: unknown;
    priority?: unknown;
    targetFiles?: unknown;
    persona?: unknown;
    aiSummary?: string;
    editedPaths?: string[];
    linkedMessageId?: string;
    error?: string | null;
  }
): { tasks: KanbanTask[]; task: KanbanTask } {
  const index = tasks.findIndex((t) => t.id === taskId);
  if (index === -1) {
    throw new Error('Задачу не знайдено');
  }
  const existing = tasks[index];
  const nextTitle =
    patch.title !== undefined ? sanitizeTaskTitle(patch.title) : existing.title;
  if (nextTitle.length < 2) {
    throw new Error('Назва задачі має містити щонайменше 2 символи');
  }

  const updated: KanbanTask = {
    ...existing,
    title: nextTitle,
    ...(patch.description !== undefined
      ? { description: sanitizeTaskDescription(patch.description) || undefined }
      : {}),
    status: patch.status !== undefined ? normalizeTaskStatus(patch.status) : existing.status,
    priority: patch.priority !== undefined ? normalizeTaskPriority(patch.priority) : existing.priority,
    targetFiles:
      patch.targetFiles !== undefined ? sanitizeTargetFiles(patch.targetFiles) : existing.targetFiles,
    persona: patch.persona !== undefined ? normalizeTaskPersona(patch.persona) : existing.persona,
    ...(patch.aiSummary !== undefined ? { aiSummary: patch.aiSummary } : {}),
    ...(patch.editedPaths !== undefined ? { editedPaths: patch.editedPaths } : {}),
    ...(patch.linkedMessageId !== undefined ? { linkedMessageId: patch.linkedMessageId } : {}),
    error: patch.error === null ? undefined : patch.error !== undefined ? patch.error : existing.error,
    updatedAt: Date.now(),
  };

  const next = [...tasks];
  next[index] = updated;
  return { tasks: next, task: updated };
}

export function deleteKanbanTask(tasks: KanbanTask[], taskId: string): KanbanTask[] {
  const exists = tasks.some((t) => t.id === taskId);
  if (!exists) {
    throw new Error('Задачу не знайдено');
  }
  return tasks.filter((t) => t.id !== taskId);
}

export function resolvePostAiTaskStatus(result: {
  editedPaths?: string[];
  error?: string;
}): KanbanTaskStatus {
  if (result.error) return 'todo';
  if (result.editedPaths && result.editedPaths.length > 0) return 'review';
  return 'done';
}

const PRIORITY_WEIGHT: Record<KanbanTaskPriority, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

export function getNextQueuedTask(tasks: KanbanTask[]): KanbanTask | undefined {
  const candidates = tasks.filter((t) => t.status === 'todo');
  if (candidates.length === 0) return undefined;
  return [...candidates].sort((a, b) => {
    const weightDiff = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
    if (weightDiff !== 0) return weightDiff;
    return a.createdAt - b.createdAt;
  })[0];
}

export function buildTaskAiPrompt(task: KanbanTask, projectName: string): string {
  const mentions = (task.targetFiles ?? []).map((f) => `@${f}`).join(' ');
  const lines = [
    `Виконай задачу з канбан-дошки у проєкті «${projectName}».`,
    `Назва задачі: ${task.title}`,
  ];
  if (task.description?.trim()) {
    lines.push(`Деталі: ${task.description.trim()}`);
  }
  if (mentions) {
    lines.push(`Цільові файли: ${mentions}`);
  }
  lines.push(
    'Інструкція: спочатку прочитай потрібні файли через read_file або list_files, внеси реальні покращення у код через edit_file / create_file, і стисло підсумуй що саме змінено.'
  );
  return lines.join('\n');
}
