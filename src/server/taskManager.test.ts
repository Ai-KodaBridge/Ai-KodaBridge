import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTaskAiPrompt,
  createDefaultProjectTasks,
  createKanbanTask,
  deleteKanbanTask,
  getNextQueuedTask,
  resolvePostAiTaskStatus,
  sanitizeTargetFiles,
  updateKanbanTask,
} from './taskManager.ts';

test('createKanbanTask validates title, sanitizes targetFiles, and assigns defaults', () => {
  assert.throws(() => createKanbanTask([], { title: ' ' }), /щонайменше 2 символи/);

  const res = createKanbanTask([], {
    title: '  Додати логування помилок  ',
    description: 'Логувати 500 помилки в API',
    priority: 'high',
    targetFiles: ['src/index.ts', '../../etc/passwd', 'src/index.ts'],
    persona: 'security',
    createdBy: 'phone',
  });

  assert.equal(res.tasks.length, 1);
  assert.equal(res.task.title, 'Додати логування помилок');
  assert.equal(res.task.status, 'todo');
  assert.equal(res.task.priority, 'high');
  assert.equal(res.task.persona, 'security');
  assert.equal(res.task.createdBy, 'phone');
  assert.deepEqual(res.task.targetFiles, ['src/index.ts']);
});

test('sanitizeTargetFiles filters unsafe traversal paths', () => {
  assert.deepEqual(
    sanitizeTargetFiles(['../secret.ts', '/abs/path.ts', 'src/app.tsx', 'README.md']),
    ['src/app.tsx', 'README.md']
  );
});

test('updateKanbanTask and deleteKanbanTask update and remove tasks cleanly', () => {
  const { tasks, task } = createKanbanTask([], { title: 'Рефактор модулів', priority: 'low' });
  const updated = updateKanbanTask(tasks, task.id, {
    status: 'review',
    priority: 'high',
    editedPaths: ['src/utils/math.ts'],
    aiSummary: 'Оновлено функції',
  });

  assert.equal(updated.task.status, 'review');
  assert.equal(updated.task.priority, 'high');
  assert.deepEqual(updated.task.editedPaths, ['src/utils/math.ts']);

  const remaining = deleteKanbanTask(updated.tasks, task.id);
  assert.equal(remaining.length, 0);
  assert.throws(() => deleteKanbanTask(remaining, task.id), /не знайдено/);
});

test('getNextQueuedTask picks highest priority todo task first, then oldest', () => {
  let tasks = createDefaultProjectTasks('starter-app', ['src/utils/math.ts', 'src/App.tsx']);
  // starter-app seeds 2 todo tasks (high and medium)
  const firstPick = getNextQueuedTask(tasks);
  assert.ok(firstPick);
  assert.equal(firstPick.priority, 'high');

  tasks = updateKanbanTask(tasks, firstPick.id, { status: 'done' }).tasks;
  const secondPick = getNextQueuedTask(tasks);
  assert.ok(secondPick);
  assert.equal(secondPick.priority, 'medium');
});

test('resolvePostAiTaskStatus and buildTaskAiPrompt guide AI code execution accurately', () => {
  assert.equal(resolvePostAiTaskStatus({ editedPaths: ['src/App.tsx'] }), 'review');
  assert.equal(resolvePostAiTaskStatus({ editedPaths: [] }), 'done');
  assert.equal(resolvePostAiTaskStatus({ editedPaths: ['src/App.tsx'], error: 'Timeout' }), 'todo');

  const { task } = createKanbanTask([], {
    title: 'Оптимізувати сортування',
    description: 'Використати стабільне сортування',
    targetFiles: ['src/utils/sort.ts'],
  });
  const prompt = buildTaskAiPrompt(task, 'starter-app');
  assert.ok(prompt.includes('starter-app'));
  assert.ok(prompt.includes('@src/utils/sort.ts'));
  assert.ok(prompt.includes('edit_file'));
});
