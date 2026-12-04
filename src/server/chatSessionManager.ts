import crypto from 'node:crypto';
import type { ChatMessage, ChatSessionRecord, ChatSessionSummary } from '../shared/types.ts';

export const DEFAULT_WELCOME_TEXT =
  'Вітаю! Я KodaBridge — ваш ШІ-помічник для коду. Файли тепер акуратно розділені по проєктах (`starter-app`, `weather-api`), також доступний живий пошук в інтернеті, перегляд веб-сторінок та інтеграція з GitHub!';

export function createWelcomeMessage(text = DEFAULT_WELCOME_TEXT): ChatMessage {
  return {
    id: crypto.randomUUID(),
    role: 'assistant',
    text,
    sourceDevice: 'pc',
    providerLabel: 'KodaBridge',
    timestamp: Date.now(),
  };
}

export function deriveSessionTitle(messages: ChatMessage[], fallback = 'Новий діалог'): string {
  const firstUser = messages.find((m) => m.role === 'user' && m.text.trim().length > 0);
  if (firstUser) {
    const cleaned = firstUser.text.replace(/\s+/g, ' ').trim();
    return cleaned.length > 48 ? `${cleaned.slice(0, 45)}...` : cleaned;
  }
  const meaningfulAssistant = messages.find(
    (m) => m.role === 'assistant' && m.providerLabel !== 'KodaBridge' && m.text.trim().length > 0
  );
  if (meaningfulAssistant) {
    const cleaned = meaningfulAssistant.text.replace(/\s+/g, ' ').trim();
    return cleaned.length > 48 ? `${cleaned.slice(0, 45)}...` : cleaned;
  }
  return fallback;
}

export function deriveSessionPreview(messages: ChatMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    const cleaned = msg.text.replace(/[#*`>\n\r]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (cleaned) {
      return cleaned.length > 90 ? `${cleaned.slice(0, 87)}...` : cleaned;
    }
  }
  return 'Порожній діалог';
}

export function createChatSession(opts?: {
  id?: string;
  title?: string;
  projectName?: string;
  welcomeText?: string;
}): ChatSessionRecord {
  const now = Date.now();
  const messages = [createWelcomeMessage(opts?.welcomeText)];
  return {
    id: opts?.id || `chat-${crypto.randomUUID().slice(0, 8)}`,
    title: opts?.title || 'Поточний діалог',
    createdAt: now,
    updatedAt: now,
    messages,
    projectName: opts?.projectName,
  };
}

export function syncActiveChatSession(
  sessions: Map<string, ChatSessionRecord>,
  activeSessionId: string,
  messages: ChatMessage[],
  projectName?: string
): ChatSessionRecord {
  const cleanMessages = messages.map((m) => (m.archived ? { ...m, archived: false } : m));
  const existing = sessions.get(activeSessionId);
  const now = Date.now();
  const latestMsgTs = cleanMessages.reduce((max, m) => Math.max(max, m.timestamp || 0), 0);

  if (!existing) {
    const created: ChatSessionRecord = {
      id: activeSessionId || `chat-${crypto.randomUUID().slice(0, 8)}`,
      title: deriveSessionTitle(cleanMessages, 'Поточний діалог'),
      createdAt: cleanMessages[0]?.timestamp || now,
      updatedAt: latestMsgTs || now,
      messages: cleanMessages,
      projectName,
    };
    sessions.set(created.id, created);
    return created;
  }

  existing.messages = cleanMessages;
  existing.title = deriveSessionTitle(cleanMessages, existing.title);
  existing.updatedAt = Math.max(existing.updatedAt, latestMsgTs || now);
  if (projectName) {
    existing.projectName = projectName;
  }
  return existing;
}

export function startNewChatSession(
  sessions: Map<string, ChatSessionRecord>,
  activeSessionId: string,
  currentMessages: ChatMessage[],
  projectName?: string
): { nextSession: ChatSessionRecord; previousSaved: boolean } {
  const current = syncActiveChatSession(sessions, activeSessionId, currentMessages, projectName);
  const hasConversation = current.messages.some((m) => m.role === 'user') || current.messages.length > 1;

  if (!hasConversation) {
    current.messages = [
      createWelcomeMessage(
        'Новий чат готовий до роботи. Задайте питання або введіть /review чи @файл.'
      ),
    ];
    current.updatedAt = Date.now();
    return { nextSession: current, previousSaved: false };
  }

  const nextSession = createChatSession({
    title: 'Новий діалог',
    projectName,
    welcomeText:
      'Привіт! Розпочато нову сесію чату. Попередню розмову збережено в історії сесій — до неї можна повернутися будь-коли.',
  });
  sessions.set(nextSession.id, nextSession);
  return { nextSession, previousSaved: true };
}

export function switchChatSession(
  sessions: Map<string, ChatSessionRecord>,
  currentSessionId: string,
  currentMessages: ChatMessage[],
  targetSessionId: string,
  projectName?: string
): ChatSessionRecord {
  syncActiveChatSession(sessions, currentSessionId, currentMessages, projectName);
  const target = sessions.get(targetSessionId);
  if (!target) {
    throw new Error('Сесію чату не знайдено');
  }
  target.messages = target.messages.map((m) => (m.archived ? { ...m, archived: false } : m));
  return target;
}

export function deleteChatSession(
  sessions: Map<string, ChatSessionRecord>,
  activeSessionId: string,
  targetSessionId: string,
  projectName?: string
): { nextActiveSession: ChatSessionRecord } {
  if (!sessions.has(targetSessionId)) {
    throw new Error('Сесію чату не знайдено');
  }
  if (sessions.size <= 1) {
    throw new Error('Неможливо видалити єдину активну сесію чату');
  }
  sessions.delete(targetSessionId);
  if (activeSessionId === targetSessionId || !sessions.has(activeSessionId)) {
    const sorted = Array.from(sessions.values()).sort((a, b) => b.updatedAt - a.updatedAt);
    const next = sorted[0] || createChatSession({ projectName });
    sessions.set(next.id, next);
    return { nextActiveSession: next };
  }
  return { nextActiveSession: sessions.get(activeSessionId)! };
}

export function getChatSessionSummaries(
  sessions: Map<string, ChatSessionRecord>,
  activeSessionId: string
): ChatSessionSummary[] {
  return Array.from(sessions.values())
    .sort((a, b) => {
      if (a.id === activeSessionId) return -1;
      if (b.id === activeSessionId) return 1;
      return b.updatedAt - a.updatedAt;
    })
    .map((s) => ({
      id: s.id,
      title: deriveSessionTitle(s.messages, s.title),
      preview: deriveSessionPreview(s.messages),
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
      messagesCount: s.messages.length,
      projectName: s.projectName,
      isActive: s.id === activeSessionId,
    }));
}
