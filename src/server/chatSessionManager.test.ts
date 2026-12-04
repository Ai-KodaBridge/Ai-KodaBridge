import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createChatSession,
  deleteChatSession,
  deriveSessionTitle,
  getChatSessionSummaries,
  startNewChatSession,
  switchChatSession,
  syncActiveChatSession,
} from './chatSessionManager.ts';

test('startNewChatSession preserves previous conversation and creates a fresh session', () => {
  const sessions = new Map();
  const first = createChatSession({ id: 's1', projectName: 'starter-app' });
  sessions.set(first.id, first);

  const firstMsgs = [
    ...first.messages,
    {
      id: 'u1',
      role: 'user' as const,
      text: 'Поясни як працює math.ts у проєкті',
      sourceDevice: 'pc' as const,
      timestamp: Date.now() + 10,
    },
    {
      id: 'a1',
      role: 'assistant' as const,
      text: 'Модуль math.ts містить функції add та calculateCartTotal.',
      sourceDevice: 'pc' as const,
      timestamp: Date.now() + 20,
    },
  ];

  const { nextSession, previousSaved } = startNewChatSession(
    sessions,
    first.id,
    firstMsgs,
    'starter-app'
  );

  assert.equal(previousSaved, true);
  assert.notEqual(nextSession.id, first.id);
  assert.equal(sessions.size, 2);
  assert.equal(sessions.get('s1')!.messages.length, 3);
  assert.equal(deriveSessionTitle(sessions.get('s1')!.messages), 'Поясни як працює math.ts у проєкті');
});

test('switchChatSession saves current messages and restores target previous session cleanly', () => {
  const sessions = new Map();
  const s1 = createChatSession({ id: 's1', projectName: 'starter-app' });
  sessions.set(s1.id, s1);

  const s1Msgs = [
    ...s1.messages,
    {
      id: 'u1',
      role: 'user' as const,
      text: 'Перше питання про авторизацію',
      sourceDevice: 'pc' as const,
      timestamp: Date.now() + 10,
    },
  ];

  const { nextSession: s2 } = startNewChatSession(sessions, s1.id, s1Msgs, 'starter-app');
  const s2Msgs = [
    ...s2.messages,
    {
      id: 'u2',
      role: 'user' as const,
      text: 'Друге питання про weather-api',
      sourceDevice: 'phone' as const,
      timestamp: Date.now() + 50,
    },
  ];

  const restored = switchChatSession(sessions, s2.id, s2Msgs, 's1', 'weather-api');
  assert.equal(restored.id, 's1');
  assert.equal(restored.messages.length, 2);
  assert.equal(restored.messages[1].text, 'Перше питання про авторизацію');

  // Ensure s2 did not lose its user message when switching away
  assert.equal(sessions.get(s2.id)!.messages.length, 2);
  assert.equal(sessions.get(s2.id)!.messages[1].text, 'Друге питання про weather-api');

  const summaries = getChatSessionSummaries(sessions, 's1');
  assert.equal(summaries.length, 2);
  assert.equal(summaries[0].id, 's1');
  assert.equal(summaries[0].isActive, true);
  assert.equal(summaries[1].isActive, false);
});

test('deleteChatSession removes inactive session and guards against deleting the last session', () => {
  const sessions = new Map();
  const s1 = createChatSession({ id: 's1' });
  sessions.set(s1.id, s1);

  syncActiveChatSession(sessions, s1.id, [
    ...s1.messages,
    { id: 'u1', role: 'user', text: 'Тест', sourceDevice: 'pc', timestamp: Date.now() + 5 },
  ]);
  const { nextSession: s2 } = startNewChatSession(sessions, s1.id, sessions.get(s1.id)!.messages);

  const { nextActiveSession } = deleteChatSession(sessions, s2.id, s1.id);
  assert.equal(sessions.size, 1);
  assert.equal(nextActiveSession.id, s2.id);

  assert.throws(() => deleteChatSession(sessions, s2.id, s2.id));
});
