import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  extractExplicitUserMemories,
  formatMemoriesForPrompt,
  loadMemoryFile,
  saveMemoryFile,
  selectRelevantMemories,
  stripAndExtractLearnTags,
  upsertMemory,
} from './memoryStore.ts';

test('upsertMemory deduplicates similar memories and reinforces score', () => {
  const first = upsertMemory([], {
    category: 'preference',
    content: 'Завжди пиши типізований TypeScript без any',
    source: 'auto',
  });
  assert.equal(first.isNew, true);
  assert.equal(first.memories.length, 1);

  const second = upsertMemory(first.memories, {
    category: 'preference',
    content: 'Завжди пиши типізований TypeScript без типу any',
    source: 'feedback',
    deltaScore: 2,
  });
  assert.equal(second.isNew, false);
  assert.equal(second.memories.length, 1);
  assert.equal(second.memories[0].score, 3);
});

test('selectRelevantMemories prioritizes matching keywords and preferences', () => {
  let memories = upsertMemory([], {
    category: 'fact',
    content: 'База даних проєкту використовує PostgreSQL',
    source: 'auto',
  }).memories;
  memories = upsertMemory(memories, {
    category: 'pattern',
    content: 'У src/utils/math.ts усі функції мають повертати number',
    source: 'auto',
  }).memories;
  memories = upsertMemory(memories, {
    category: 'preference',
    content: 'Відповідай коротко українською мовою',
    source: 'manual',
  }).memories;

  const picked = selectRelevantMemories(memories, 'Додай функцію у math.ts', 'src/utils/math.ts', 2);
  assert.equal(picked.length, 2);
  assert.ok(picked.some((m) => m.content.includes('math.ts')));
  const promptText = formatMemoriesForPrompt(picked);
  assert.ok(promptText.includes('Довготривала памʼять'));
});

test('extractExplicitUserMemories and stripAndExtractLearnTags learn continuously', () => {
  const userRules = extractExplicitUserMemories('Запамʼятай: не використовуй eval у коді. Як справи?');
  assert.equal(userRules.length, 1);
  assert.equal(userRules[0].category, 'preference');
  assert.equal(userRules[0].content, 'не використовуй eval у коді');

  const parsed = stripAndExtractLearnTags(
    'Готово, функцію додано.\n[[LEARN: У цьому проєкті гроші форматуються у UAH]]'
  );
  assert.equal(parsed.cleanText, 'Готово, функцію додано.');
  assert.deepEqual(parsed.learned, ['У цьому проєкті гроші форматуються у UAH']);
});

test('loadMemoryFile and saveMemoryFile persist memories across restarts', () => {
  const tmpFile = path.join(os.tmpdir(), `kodabridge-mem-${Date.now()}.json`);
  const { memories } = upsertMemory([], {
    category: 'fact',
    content: 'Тестова памʼять між перезапусками',
    source: 'manual',
  });
  saveMemoryFile(memories, tmpFile);
  const loaded = loadMemoryFile(tmpFile);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].content, 'Тестова памʼять між перезапусками');
  fs.rmSync(tmpFile, { force: true });
});
