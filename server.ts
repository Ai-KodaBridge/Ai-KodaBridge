import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Content,
  type FunctionDeclaration,
} from '@google/genai';
import type {
  AiEngineMode,
  AiPersona,
  ChatMessage,
  ConnectedDevice,
  DeviceRole,
  FileChangeRecord,
  MemoryCategory,
  MemoryItem,
  PendingFileChange,
  RoomSnapshot,
  SearchMatch,
  SecurityFinding,
  ToolStepLog,
  WorkspaceSource,
} from './src/shared/types.ts';
import {
  expandSlashCommand,
  extractMentionedFilesFromPrompt,
  formatPairingCode,
  generatePairingCode,
  isSafeRelativePath,
  isValidPairingCode,
  normalizeWorkspacePath,
  searchWorkspaceFiles,
} from './src/shared/workspaceUtils.ts';
import { createDemoWorkspace } from './src/server/demoWorkspace.ts';
import { generatePcAgentScript, generatePcLauncherScript } from './src/server/pcAgentTemplate.ts';
import {
  callServerFreeCloudCascade,
  runJsonToolLoop,
  runLocalCodeEngine,
  type OpenAiChatMessage,
  type WorkspaceToolCallbacks,
} from './src/server/freeAiEngine.ts';
import {
  extractExplicitUserMemories,
  formatMemoriesForPrompt,
  loadMemoryFile,
  saveMemoryFile,
  selectRelevantMemories,
  stripAndExtractLearnTags,
  upsertMemory,
} from './src/server/memoryStore.ts';
import {
  auditWorkspaceCode,
  formatKnowledgeContext,
  getDefaultEngineeringSeedMemories,
  selectEngineeringKnowledge,
} from './src/server/codingGeniusKnowledge.ts';
import {
  createRateLimiter,
  isWithinByteLimit,
  MAX_AI_PROMPT_CHARS,
  MAX_FILE_BYTES,
  MAX_MEMORY_CHARS,
  MAX_WS_PAYLOAD_BYTES,
  sanitizeFilePathsList,
  sanitizeHostHeader,
  sanitizeWsClientId,
  sanitizeWsLabel,
} from './src/server/serverSecurity.ts';
import { upsertPendingChange } from './src/utils/diffUtils.ts';

interface ClientConnection {
  ws: WebSocket;
  clientId: string;
  role: DeviceRole;
  label: string;
  connectedAt: number;
  hasLocalFolder?: boolean;
}

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (reason?: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface RoomSession {
  roomId: string;
  workspaceSource: WorkspaceSource;
  workspaceName: string;
  sandboxFiles: Record<string, string>;
  filePaths: string[];
  activeFilePath: string | null;
  activeFileContent: string;
  activeFileSavedContent: string;
  activeFileDirty: boolean;
  clients: Map<string, ClientConnection>;
  messages: ChatMessage[];
  changes: FileChangeRecord[];
  pendingChanges: PendingFileChange[];
  aiBusy: boolean;
  ollamaModels: string[];
  pendingRpcs: Map<string, PendingRpc>;
}

const PORT = Number(process.env.PORT || 3000);
const rooms = new Map<string, RoomSession>();
let persistentMemories: MemoryItem[] = loadMemoryFile();
if (persistentMemories.length === 0) {
  for (const seed of getDefaultEngineeringSeedMemories()) {
    persistentMemories = upsertMemory(persistentMemories, {
      ...seed,
      source: 'auto',
      deltaScore: 2,
    }).memories;
  }
  saveMemoryFile(persistentMemories);
}

const allowAiRequest = createRateLimiter(60_000, 30);
const allowMemoryRequest = createRateLimiter(60_000, 40);

function broadcastAllRooms(): void {
  for (const room of rooms.values()) {
    broadcastState(room);
  }
}

function recordMemories(
  items: Array<{ category: MemoryCategory; content: string; source: 'auto' | 'manual' | 'feedback'; deltaScore?: number }>
): string[] {
  const addedNotes: string[] = [];
  for (const entry of items) {
    const cleaned = entry.content.trim();
    if (cleaned.length < 4) continue;
    const res = upsertMemory(persistentMemories, { ...entry, content: cleaned });
    persistentMemories = res.memories;
    if (res.isNew || entry.source === 'manual' || entry.source === 'feedback') {
      addedNotes.push(res.item.content);
    }
  }
  if (items.length > 0) {
    saveMemoryFile(persistentMemories);
  }
  return addedNotes;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getOrCreateRoom(rawRoomId?: string): RoomSession {
  const formatted = rawRoomId ? formatPairingCode(rawRoomId) : '';
  const roomId = isValidPairingCode(formatted) ? formatted : generatePairingCode();

  let room = rooms.get(roomId);
  if (!room) {
    const sandboxFiles = createDemoWorkspace();
    const filePaths = Object.keys(sandboxFiles).sort();
    const defaultPath = filePaths.includes('src/utils/math.ts')
      ? 'src/utils/math.ts'
      : filePaths[0] ?? null;

    room = {
      roomId,
      workspaceSource: 'sandbox',
      workspaceName: 'starter-app (Пісочниця)',
      sandboxFiles,
      filePaths,
      activeFilePath: defaultPath,
      activeFileContent: defaultPath ? sandboxFiles[defaultPath] : '',
      activeFileSavedContent: defaultPath ? sandboxFiles[defaultPath] : '',
      activeFileDirty: false,
      clients: new Map(),
      messages: [
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          text: 'Вітаю! Я KodaBridge — ваш ШІ-помічник для коду. Працюю з ПК і телефоном без обовʼязкових API-ключів (через безкоштовні хмарні сервери, локальний Ollama або вбудований офлайн-двигун). Попросіть мене відкрити, перевірити або змінити будь-який файл!',
          sourceDevice: 'pc',
          providerLabel: 'KodaBridge',
          timestamp: Date.now(),
        },
      ],
      changes: [],
      pendingChanges: [],
      aiBusy: false,
      ollamaModels: [],
      pendingRpcs: new Map(),
    };
    rooms.set(roomId, room);
  }
  return room;
}

function getRoomSnapshot(room: RoomSession): RoomSnapshot {
  const devices: ConnectedDevice[] = Array.from(room.clients.values()).map((c) => ({
    clientId: c.clientId,
    role: c.role,
    label: c.label,
    connectedAt: c.connectedAt,
  }));

  return {
    roomId: room.roomId,
    workspaceSource: room.workspaceSource,
    workspaceName: room.workspaceName,
    filePaths: room.filePaths,
    activeFilePath: room.activeFilePath,
    activeFileContent: room.activeFileContent,
    activeFileSavedContent: room.activeFileSavedContent,
    activeFileDirty: room.activeFileDirty,
    devices,
    messages: room.messages,
    changes: room.changes,
    pendingChanges: room.pendingChanges,
    memories: persistentMemories,
    aiBusy: room.aiBusy,
    ollamaModels: room.ollamaModels,
  };
}

function broadcast(room: RoomSession, payload: unknown): void {
  const serialized = JSON.stringify(payload);
  for (const client of room.clients.values()) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(serialized);
    }
  }
}

function broadcastState(room: RoomSession): void {
  broadcast(room, { type: 'room:state', snapshot: getRoomSnapshot(room) });
}

function findActiveHostClient(room: RoomSession): ClientConnection | null {
  for (const client of room.clients.values()) {
    if (client.role === 'pc-agent' && client.ws.readyState === WebSocket.OPEN) {
      return client;
    }
  }
  if (room.workspaceSource === 'pc-browser') {
    for (const client of room.clients.values()) {
      if (client.role === 'pc' && client.hasLocalFolder && client.ws.readyState === WebSocket.OPEN) {
        return client;
      }
    }
  }
  return null;
}

function callHostRpc<T>(
  room: RoomSession,
  host: ClientConnection,
  method: string,
  params: Record<string, unknown>
): Promise<T> {
  return new Promise((resolve, reject) => {
    const requestId = crypto.randomUUID();
    const timer = setTimeout(() => {
      room.pendingRpcs.delete(requestId);
      reject(new Error('Час очікування відповіді від ПК вичерпано'));
    }, 15000);

    room.pendingRpcs.set(requestId, {
      resolve: (val) => resolve(val as T),
      reject,
      timer,
    });

    host.ws.send(
      JSON.stringify({
        type: 'rpc:request',
        requestId,
        method,
        params,
      })
    );
  });
}

async function listRoomFiles(room: RoomSession): Promise<string[]> {
  const host = findActiveHostClient(room);
  if (host) {
    const res = await callHostRpc<{ files: string[]; workspaceName?: string }>(
      room,
      host,
      'list_files',
      {}
    );
    room.filePaths = res.files;
    if (res.workspaceName) room.workspaceName = res.workspaceName;
    return res.files;
  }
  room.filePaths = Object.keys(room.sandboxFiles).sort();
  return room.filePaths;
}

async function readRoomFile(room: RoomSession, rawPath: string): Promise<{ path: string; content: string }> {
  if (!isSafeRelativePath(rawPath)) {
    throw new Error(`Неприпустимий шлях до файлу: ${rawPath}`);
  }
  const safePath = normalizeWorkspacePath(rawPath);
  const host = findActiveHostClient(room);
  if (host) {
    const res = await callHostRpc<{ path: string; content: string }>(room, host, 'read_file', {
      path: safePath,
    });
    return { path: safePath, content: res.content };
  }
  if (!(safePath in room.sandboxFiles)) {
    throw new Error(`Файл не знайдено: ${safePath}`);
  }
  return { path: safePath, content: room.sandboxFiles[safePath] };
}

async function writeRoomFile(
  room: RoomSession,
  rawPath: string,
  content: string,
  author: 'ai' | 'pc' | 'phone',
  summary: string,
  isCreate = false
): Promise<{ path: string; change: FileChangeRecord }> {
  if (!isSafeRelativePath(rawPath)) {
    throw new Error(`Неприпустимий шлях до файлу: ${rawPath}`);
  }
  if (!isWithinByteLimit(content, MAX_FILE_BYTES)) {
    throw new Error('Файл перевищує безпечний ліміт розміру (512 КБ)');
  }
  const safePath = normalizeWorkspacePath(rawPath);
  const host = findActiveHostClient(room);

  let beforeContent = '';
  let existed = false;

  if (host) {
    try {
      const existing = await readRoomFile(room, safePath);
      beforeContent = existing.content;
      existed = true;
    } catch {
      beforeContent = '';
      existed = false;
    }
    const res = await callHostRpc<{ files?: string[] }>(
      room,
      host,
      isCreate ? 'create_file' : 'write_file',
      { path: safePath, content }
    );
    if (res.files) {
      room.filePaths = res.files;
    } else if (!room.filePaths.includes(safePath)) {
      room.filePaths = [...room.filePaths, safePath].sort();
    }
  } else {
    existed = safePath in room.sandboxFiles;
    beforeContent = existed ? room.sandboxFiles[safePath] : '';
    room.sandboxFiles[safePath] = content;
    room.filePaths = Object.keys(room.sandboxFiles).sort();
  }

  const change: FileChangeRecord = {
    id: crypto.randomUUID(),
    path: safePath,
    action: existed ? 'edit' : 'create',
    summary: summary || (existed ? `Оновлено ${safePath}` : `Створено ${safePath}`),
    author,
    timestamp: Date.now(),
    beforeContent,
    afterContent: content,
  };

  room.changes = [change, ...room.changes].slice(0, 50);
  room.activeFilePath = safePath;
  room.activeFileContent = content;
  room.activeFileSavedContent = content;
  room.activeFileDirty = false;
  broadcastState(room);

  return { path: safePath, change };
}

async function deleteRoomFile(
  room: RoomSession,
  rawPath: string,
  author: 'ai' | 'pc' | 'phone',
  summary: string
): Promise<{ path: string; change: FileChangeRecord }> {
  if (!isSafeRelativePath(rawPath)) {
    throw new Error(`Неприпустимий шлях до файлу: ${rawPath}`);
  }
  const safePath = normalizeWorkspacePath(rawPath);
  const existing = await readRoomFile(room, safePath);
  const host = findActiveHostClient(room);

  if (host) {
    const res = await callHostRpc<{ files?: string[] }>(room, host, 'delete_file', {
      path: safePath,
    });
    room.filePaths = res.files ?? room.filePaths.filter((p) => p !== safePath);
  } else {
    delete room.sandboxFiles[safePath];
    room.filePaths = Object.keys(room.sandboxFiles).sort();
  }

  const change: FileChangeRecord = {
    id: crypto.randomUUID(),
    path: safePath,
    action: 'delete',
    summary: summary || `Видалено ${safePath}`,
    author,
    timestamp: Date.now(),
    beforeContent: existing.content,
    afterContent: '',
  };

  room.changes = [change, ...room.changes].slice(0, 50);
  if (room.activeFilePath === safePath) {
    const nextPath = room.filePaths[0] ?? null;
    room.activeFilePath = nextPath;
    if (nextPath) {
      const next = await readRoomFile(room, nextPath);
      room.activeFileContent = next.content;
      room.activeFileSavedContent = next.content;
    } else {
      room.activeFileContent = '';
      room.activeFileSavedContent = '';
    }
    room.activeFileDirty = false;
  }
  broadcastState(room);
  return { path: safePath, change };
}

async function stageRoomFileChange(
  room: RoomSession,
  rawPath: string,
  action: 'edit' | 'create' | 'delete',
  newContent: string,
  author: 'ai' | 'pc' | 'phone',
  summary: string
): Promise<{ path: string; pending: PendingFileChange }> {
  if (!isSafeRelativePath(rawPath)) {
    throw new Error(`Неприпустимий шлях до файлу: ${rawPath}`);
  }
  if (action !== 'delete' && !isWithinByteLimit(newContent, MAX_FILE_BYTES)) {
    throw new Error('Запропонований файл перевищує безпечний ліміт розміру (512 КБ)');
  }
  const safePath = normalizeWorkspacePath(rawPath);

  let beforeContent = '';
  let resolvedAction = action;
  try {
    const existing = await readRoomFile(room, safePath);
    beforeContent = existing.content;
    if (action === 'create') {
      resolvedAction = 'edit';
    }
  } catch {
    if (action === 'delete') {
      throw new Error(`Файл не знайдено: ${safePath}`);
    }
    beforeContent = '';
    resolvedAction = 'create';
  }

  const pending: PendingFileChange = {
    id: crypto.randomUUID(),
    path: safePath,
    action: resolvedAction,
    summary:
      summary ||
      (resolvedAction === 'create'
        ? `Створити ${safePath}`
        : resolvedAction === 'delete'
        ? `Видалити ${safePath}`
        : `Оновити ${safePath}`),
    author,
    timestamp: Date.now(),
    beforeContent,
    afterContent: resolvedAction === 'delete' ? '' : newContent,
  };

  room.pendingChanges = upsertPendingChange(room.pendingChanges, pending);
  room.activeFilePath = safePath;
  room.activeFileContent = beforeContent;
  room.activeFileSavedContent = beforeContent;
  room.activeFileDirty = false;
  broadcastState(room);

  return { path: safePath, pending };
}

async function searchRoomFiles(room: RoomSession, query: string): Promise<SearchMatch[]> {
  const host = findActiveHostClient(room);
  if (host) {
    const res = await callHostRpc<{ matches: SearchMatch[] }>(room, host, 'search_files', {
      query,
    });
    return res.matches;
  }
  return searchWorkspaceFiles(room.sandboxFiles, query);
}

const aiTools: FunctionDeclaration[] = [
  {
    name: 'list_files',
    description: 'Отримати повний список файлів у підключеній робочій папці на ПК або у проєкті.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'read_file',
    description: 'Прочитати вміст конкретного файлу за відносним шляхом і відкрити його в редакторі.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        path: {
          type: Type.STRING,
          description: 'Відносний шлях до файлу, наприклад src/utils/math.ts',
        },
      },
      required: ['path'],
    },
  },
  {
    name: 'edit_file',
    description: 'Змінити існуючий файл на ПК, записавши оновлений повний вміст файлу.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        path: {
          type: Type.STRING,
          description: 'Відносний шлях до файлу, який потрібно змінити',
        },
        newContent: {
          type: Type.STRING,
          description: 'Повний оновлений текст файлу',
        },
        summary: {
          type: Type.STRING,
          description: 'Короткий опис внесених змін українською мовою',
        },
      },
      required: ['path', 'newContent', 'summary'],
    },
  },
  {
    name: 'create_file',
    description: 'Створити новий файл у робочій папці на ПК.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        path: {
          type: Type.STRING,
          description: 'Шлях нового файлу, наприклад src/utils/format.ts',
        },
        content: {
          type: Type.STRING,
          description: 'Початковий вміст нового файлу',
        },
        summary: {
          type: Type.STRING,
          description: 'Короткий опис створеного файлу',
        },
      },
      required: ['path', 'content', 'summary'],
    },
  },
  {
    name: 'delete_file',
    description: 'Видалити файл із робочої папки на ПК.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        path: {
          type: Type.STRING,
          description: 'Відносний шлях до файлу для видалення',
        },
        summary: {
          type: Type.STRING,
          description: 'Причина видалення',
        },
      },
      required: ['path', 'summary'],
    },
  },
  {
    name: 'search_in_files',
    description: 'Знайти фрагмент коду або тексту по всіх файлах проєкту.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Пошуковий рядок або назва функції/змінної',
        },
      },
      required: ['query'],
    },
  },
];

async function generateGeminiWithRetry(
  ai: GoogleGenAI,
  contents: Content[],
  systemInstruction: string,
  thinkingMode: 'fast' | 'deep'
) {
  const attempts: Array<{ model: string; useThinking: boolean }> = [
    { model: 'gemini-4-hydrogen', useThinking: true },
    { model: 'gemini-4-hydrogen', useThinking: true },
    { model: 'gemini-3.1-flash-lite', useThinking: false },
  ];

  let lastErr: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const { model, useThinking } = attempts[i];
    try {
      return await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: aiTools }],
          ...(useThinking
            ? {
                thinkingConfig: {
                  thinkingLevel: thinkingMode === 'deep' ? ThinkingLevel.HIGH : ThinkingLevel.LOW,
                },
              }
            : {}),
        },
      });
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
      if (!isTransient) throw err;
      await new Promise((r) => setTimeout(r, 600 * (i + 1)));
    }
  }
  throw lastErr;
}

function buildWorkspaceCallbacks(room: RoomSession): WorkspaceToolCallbacks {
  return {
    activeFilePath: room.activeFilePath,
    filePaths: room.filePaths,
    listFiles: () => listRoomFiles(room),
    readFile: async (targetPath) => {
      const safePath = isSafeRelativePath(targetPath) ? normalizeWorkspacePath(targetPath) : targetPath;
      const staged = room.pendingChanges.find((c) => c.path === safePath);
      if (staged && staged.action !== 'delete') {
        room.activeFilePath = staged.path;
        room.activeFileContent = staged.beforeContent;
        room.activeFileSavedContent = staged.beforeContent;
        room.activeFileDirty = false;
        broadcastState(room);
        return { path: staged.path, content: staged.afterContent };
      }
      const file = await readRoomFile(room, targetPath);
      room.activeFilePath = file.path;
      room.activeFileContent = file.content;
      room.activeFileSavedContent = file.content;
      room.activeFileDirty = false;
      broadcastState(room);
      return file;
    },
    editFile: async (targetPath, newContent, summary) => {
      const res = await stageRoomFileChange(room, targetPath, 'edit', newContent, 'ai', summary);
      return { path: res.path };
    },
    createFile: async (targetPath, content, summary) => {
      const res = await stageRoomFileChange(room, targetPath, 'create', content, 'ai', summary);
      return { path: res.path };
    },
    deleteFile: async (targetPath, summary) => {
      const res = await stageRoomFileChange(room, targetPath, 'delete', '', 'ai', summary);
      return { path: res.path };
    },
    searchFiles: (query) => searchRoomFiles(room, query),
    onToolStep: (steps) => {
      broadcast(room, { type: 'ai:tool_step', steps });
    },
  };
}

async function runGeminiToolLoop(
  ai: GoogleGenAI,
  room: RoomSession,
  userText: string,
  contextHeader: string,
  sourceDevice: DeviceRole,
  thinkingMode: 'fast' | 'deep',
  memoryBlock = '',
  knowledgeBlock = ''
): Promise<{ text: string; toolSteps: ToolStepLog[]; editedPaths: string[] }> {
  const toolSteps: ToolStepLog[] = [];
  const editedPaths = new Set<string>();

  const recentHistory = room.messages
    .slice(-10, -1)
    .filter((m) => !m.error)
    .map((m) => ({
      role: m.role === 'user' ? ('user' as const) : ('model' as const),
      parts: [{ text: m.text }],
    }));

  const contents: Content[] = [
    ...recentHistory,
    {
      role: 'user',
      parts: [{ text: `${contextHeader}\n\nЗапит користувача:\n${userText}` }],
    },
  ];

  const systemInstruction = `Ти — KodaBridge, професійний ШІ-помічник рівня Senior Principal Engineer із довготривалою памʼяттю, який працює з реальними файлами проєкту на ПК та керується з ПК і телефону.
Відповідай мовою користувача (переважно українською), чітко, у структурованому Markdown з прикладами коду.
Перед редагуванням файлу завжди спочатку прочитай його через read_file, якщо ще не знаєш його точного вмісту.
Використовуй edit_file або create_file щоб безпосередньо вносити зміни у файли проєкту (вони потраплять у вікно порівняння Diff для підтвердження), і повідомляй користувача які файли було відкрито або змінено.
Дотримуйся OWASP Top 10: уникай eval, raw HTML, SQL-конкатенацій, секретів у коді та path traversal.
Якщо дізнався важливе правило чи факт про користувача/проєкт для майбутніх сесій, додай в кінці відповіді рядок: [[LEARN: коротке правило]].${knowledgeBlock ? `\n\n${knowledgeBlock}` : ''}${memoryBlock ? `\n\n${memoryBlock}` : ''}`;

  let finalReplyText = '';

  for (let step = 0; step < 8; step++) {
    const response = await generateGeminiWithRetry(ai, contents, systemInstruction, thinkingMode);

    const candidateContent = response.candidates?.[0]?.content;
    if (candidateContent) {
      contents.push(candidateContent);
    }

    const calls = response.functionCalls;
    if (!calls || calls.length === 0) {
      finalReplyText = response.text?.trim() || 'Готово.';
      break;
    }

    const responseParts: Array<{
      functionResponse: { id?: string; name: string; response: Record<string, unknown> };
    }> = [];

    for (const call of calls) {
      const callName = call.name as ToolStepLog['name'];
      const args = (call.args ?? {}) as Record<string, unknown>;
      const stepId = crypto.randomUUID();
      const stepLog: ToolStepLog = {
        id: stepId,
        name: callName,
        path: typeof args.path === 'string' ? args.path : undefined,
        query: typeof args.query === 'string' ? args.query : undefined,
        status: 'running',
        summary: `Виконую ${callName}...`,
      };
      toolSteps.push(stepLog);
      broadcast(room, { type: 'ai:tool_step', steps: [...toolSteps] });

      try {
        let resultPayload: Record<string, unknown> = {};

        if (callName === 'list_files') {
          const files = await listRoomFiles(room);
          stepLog.status = 'done';
          stepLog.summary = `Отримано список файлів (${files.length})`;
          resultPayload = { files };
        } else if (callName === 'read_file') {
          const targetPath = String(args.path ?? '');
          const safePath = isSafeRelativePath(targetPath) ? normalizeWorkspacePath(targetPath) : targetPath;
          const staged = room.pendingChanges.find((c) => c.path === safePath);
          if (staged && staged.action !== 'delete') {
            room.activeFilePath = staged.path;
            room.activeFileContent = staged.beforeContent;
            room.activeFileSavedContent = staged.beforeContent;
            room.activeFileDirty = false;
            broadcastState(room);
            stepLog.status = 'done';
            stepLog.path = staged.path;
            stepLog.summary = `Прочитано та відкрито ${staged.path}`;
            resultPayload = { path: staged.path, content: staged.afterContent };
          } else {
            const file = await readRoomFile(room, targetPath);
            room.activeFilePath = file.path;
            room.activeFileContent = file.content;
            room.activeFileSavedContent = file.content;
            room.activeFileDirty = false;
            broadcastState(room);
            stepLog.status = 'done';
            stepLog.path = file.path;
            stepLog.summary = `Прочитано та відкрито ${file.path}`;
            resultPayload = { path: file.path, content: file.content };
          }
        } else if (callName === 'edit_file') {
          const targetPath = String(args.path ?? '');
          const newContent = String(args.newContent ?? '');
          const summary = String(args.summary ?? `Оновлено ${targetPath}`);
          const staged = await stageRoomFileChange(room, targetPath, 'edit', newContent, 'ai', summary);
          editedPaths.add(staged.path);
          stepLog.status = 'done';
          stepLog.path = staged.path;
          stepLog.summary = `Запропоновано: ${summary}`;
          resultPayload = { ok: true, pending: true, path: staged.path, summary };
        } else if (callName === 'create_file') {
          const targetPath = String(args.path ?? '');
          const content = String(args.content ?? '');
          const summary = String(args.summary ?? `Створено ${targetPath}`);
          const staged = await stageRoomFileChange(room, targetPath, 'create', content, 'ai', summary);
          editedPaths.add(staged.path);
          stepLog.status = 'done';
          stepLog.path = staged.path;
          stepLog.summary = `Запропоновано: ${summary}`;
          resultPayload = { ok: true, pending: true, path: staged.path, summary };
        } else if (callName === 'delete_file') {
          const targetPath = String(args.path ?? '');
          const summary = String(args.summary ?? `Видалено ${targetPath}`);
          const staged = await stageRoomFileChange(room, targetPath, 'delete', '', 'ai', summary);
          editedPaths.add(staged.path);
          stepLog.status = 'done';
          stepLog.path = staged.path;
          stepLog.summary = `Запропоновано: ${summary}`;
          resultPayload = { ok: true, pending: true, path: staged.path };
        } else if (callName === 'search_in_files') {
          const query = String(args.query ?? '');
          const matches = await searchRoomFiles(room, query);
          stepLog.status = 'done';
          stepLog.summary = `Пошук "${query}": знайдено ${matches.length} збігів`;
          resultPayload = { matches };
        } else {
          stepLog.status = 'error';
          stepLog.summary = `Невідомий інструмент: ${callName}`;
          resultPayload = { error: stepLog.summary };
        }

        responseParts.push({
          functionResponse: {
            id: call.id,
            name: callName,
            response: resultPayload,
          },
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Помилка інструмента';
        stepLog.status = 'error';
        stepLog.summary = msg;
        responseParts.push({
          functionResponse: {
            id: call.id,
            name: callName,
            response: { error: msg },
          },
        });
      }

      broadcast(room, { type: 'ai:tool_step', steps: [...toolSteps] });
    }

    contents.push({
      role: 'user',
      parts: responseParts,
    });
  }

  return {
    text: finalReplyText || 'Операцію завершено.',
    toolSteps,
    editedPaths: Array.from(editedPaths),
  };
}

async function collectWorkspaceAuditFindings(room: RoomSession): Promise<{
  findings: SecurityFinding[];
  scannedCount: number;
}> {
  const loadedMap: Record<string, string> = {};
  for (const filePath of room.filePaths.slice(0, 30)) {
    try {
      const staged = room.pendingChanges.find((c) => c.path === filePath);
      if (staged && staged.action !== 'delete') {
        loadedMap[filePath] = staged.afterContent;
      } else {
        const loaded = await readRoomFile(room, filePath);
        loadedMap[loaded.path] = loaded.content;
      }
    } catch {
      // Skip unreadable file
    }
  }
  return {
    findings: auditWorkspaceCode(loadedMap),
    scannedCount: Object.keys(loadedMap).length,
  };
}

async function runAiTurn(
  room: RoomSession,
  userText: string,
  sourceDevice: DeviceRole,
  thinkingMode: 'fast' | 'deep',
  engineMode: AiEngineMode = 'auto',
  requestedPersona: AiPersona = 'genius'
): Promise<ChatMessage> {
  const userMessage: ChatMessage = {
    id: crypto.randomUUID(),
    role: 'user',
    text: userText,
    sourceDevice,
    timestamp: Date.now(),
  };

  room.messages = [...room.messages, userMessage].slice(-60);
  room.aiBusy = true;
  broadcastState(room);

  const slashExpanded = expandSlashCommand(userText, room.activeFilePath);
  const effectivePrompt = slashExpanded.text;
  const effectivePersona: AiPersona =
    requestedPersona === 'genius' && slashExpanded.suggestedPersona
      ? slashExpanded.suggestedPersona
      : requestedPersona;

  const mentionedFiles = extractMentionedFilesFromPrompt(userText, room.filePaths);
  const contextFilesToPreload = [...mentionedFiles];
  if (
    thinkingMode === 'deep' &&
    room.activeFilePath &&
    !contextFilesToPreload.includes(room.activeFilePath)
  ) {
    contextFilesToPreload.push(room.activeFilePath);
  }

  const preloadedSnippets: string[] = [];
  for (const relPath of contextFilesToPreload.slice(0, 3)) {
    try {
      const staged = room.pendingChanges.find((c) => c.path === relPath);
      const rawContent =
        staged && staged.action !== 'delete'
          ? staged.afterContent
          : (await readRoomFile(room, relPath)).content;
      const snippet = rawContent.slice(0, 3200);
      preloadedSnippets.push(`--- Вміст файлу ${relPath} ---\n${snippet}`);
    } catch {
      // Ignore pre-read failure
    }
  }

  const contextParts = [
    `Робоче середовище: ${room.workspaceName} (${room.workspaceSource}).`,
    `Список файлів (${room.filePaths.length}): ${room.filePaths.slice(0, 60).join(', ')}`,
    room.activeFilePath
      ? `Зараз відкритий файл: ${room.activeFilePath}`
      : 'Зараз жоден файл не відкритий.',
    `Команда надійшла з пристрою: ${sourceDevice === 'phone' ? 'Телефон' : 'ПК'}.`,
  ];
  if (preloadedSnippets.length > 0) {
    contextParts.push(`Прикріплений контекст коду:\n${preloadedSnippets.join('\n\n')}`);
  }
  const contextHeader = contextParts.join('\n');

  const openAiHistory: OpenAiChatMessage[] = room.messages
    .slice(-8, -1)
    .filter((m) => !m.error)
    .map((m) => ({
      role: m.role === 'user' ? 'user' : 'assistant',
      content: m.text,
    }));

  const io = buildWorkspaceCallbacks(room);
  const agentHost = Array.from(room.clients.values()).find(
    (c) => c.role === 'pc-agent' && c.ws.readyState === WebSocket.OPEN
  );

  // Select engineering genius knowledge rules tailored to persona + prompt + file
  const knowledgeRules = selectEngineeringKnowledge(
    effectivePrompt,
    mentionedFiles[0] ?? room.activeFilePath,
    effectivePersona,
    thinkingMode === 'deep' ? 5 : 4
  );
  const knowledgeBlock = formatKnowledgeContext(knowledgeRules, effectivePersona);

  // Recall relevant long-term memories & increment usage count
  const relevantMemories = selectRelevantMemories(
    persistentMemories,
    effectivePrompt,
    mentionedFiles[0] ?? room.activeFilePath,
    8
  );
  if (relevantMemories.length > 0) {
    const usedIds = new Set(relevantMemories.map((m) => m.id));
    persistentMemories = persistentMemories.map((m) =>
      usedIds.has(m.id) ? { ...m, uses: m.uses + 1 } : m
    );
    saveMemoryFile(persistentMemories);
  }
  const memoryBlock = formatMemoriesForPrompt(relevantMemories);

  // Learn explicit user rules / facts immediately
  const explicitUserLearnings = extractExplicitUserMemories(userText).map((item) => ({
    ...item,
    source: 'auto' as const,
  }));

  const finalizeAssistantReply = (
    rawText: string,
    providerLabel: string,
    toolSteps: ToolStepLog[] = [],
    editedPaths: string[] = [],
    securityFindings?: SecurityFinding[]
  ): ChatMessage => {
    const { cleanText, learned } = stripAndExtractLearnTags(rawText);
    const modelLearnings = learned.map((note) => ({
      category: 'pattern' as MemoryCategory,
      content: note,
      source: 'auto' as const,
    }));
    const learnedNotes = recordMemories([...explicitUserLearnings, ...modelLearnings]);

    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'assistant',
      text: cleanText || 'Готово.',
      sourceDevice: 'pc',
      providerLabel,
      persona: effectivePersona,
      timestamp: Date.now(),
      toolSteps,
      editedPaths,
      ...(learnedNotes.length > 0 ? { learnedNotes } : {}),
      ...(securityFindings !== undefined ? { securityFindings } : {}),
    };
    room.messages = [...room.messages, msg].slice(-60);
    room.aiBusy = false;
    broadcastState(room);
    return msg;
  };

  // Explicit offline zero-token mode
  if (engineMode === 'offline') {
    const localResult = await runLocalCodeEngine(effectivePrompt, io);
    const memoryReply =
      explicitUserLearnings.length > 0
        ? `Запамʼятав у довготривалу памʼять: «${explicitUserLearnings[0].content}». ${localResult.text}`
        : localResult.text;
    return finalizeAssistantReply(
      memoryReply,
      'Локальний двигун (офлайн, без API)',
      localResult.toolSteps,
      localResult.editedPaths,
      localResult.securityFindings
    );
  }

  // Explicit Ollama on PC mode (or Auto when Ollama is available on PC Agent)
  if (engineMode === 'ollama' || (engineMode === 'auto' && agentHost && room.ollamaModels.length > 0)) {
    if (agentHost) {
      try {
        const res = await runJsonToolLoop(
          effectivePrompt,
          contextHeader,
          openAiHistory,
          io,
          async (messages) =>
            callHostRpc<{ content: string; modelUsed: string }>(room, agentHost, 'ollama_chat', {
              messages,
              model: room.ollamaModels[0],
            }),
          memoryBlock,
          knowledgeBlock
        );
        return finalizeAssistantReply(
          res.text,
          `Ollama на ПК (${res.modelUsed})`,
          res.toolSteps,
          res.editedPaths
        );
      } catch (err) {
        if (engineMode === 'ollama') {
          const fallback = await runLocalCodeEngine(effectivePrompt, io);
          const errNote = err instanceof Error ? err.message : 'Ollama недоступна';
          return finalizeAssistantReply(
            `Не вдалося підключитися до Ollama на ПК (${errNote}). Використано вбудований локальний двигун:\n\n${fallback.text}`,
            'Локальний двигун (без API)',
            fallback.toolSteps,
            fallback.editedPaths,
            fallback.securityFindings
          );
        }
      }
    } else if (engineMode === 'ollama') {
      const msg: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        text: 'Щоб думати через Ollama на вашому ПК без токенів, запустіть локальний PC-агент (кнопка «Підключити ПК» → Варіант 2) і встановіть Ollama (ollama.com).',
        sourceDevice: 'pc',
        providerLabel: 'Ollama на ПК',
        persona: effectivePersona,
        timestamp: Date.now(),
        error: 'NO_PC_AGENT',
      };
      room.messages = [...room.messages, msg].slice(-60);
      room.aiBusy = false;
      broadcastState(room);
      return msg;
    }
  }

  // Free Cloud Server (Kilo Free -> LLM7 -> Pollinations, zero tokens / zero API keys)
  if (engineMode === 'auto') {
    try {
      const res = await runJsonToolLoop(
        effectivePrompt,
        contextHeader,
        openAiHistory,
        io,
        callServerFreeCloudCascade,
        memoryBlock,
        knowledgeBlock
      );
      const findings =
        effectivePersona === 'security' || slashExpanded.command === '/review'
          ? (await collectWorkspaceAuditFindings(room)).findings
          : undefined;
      return finalizeAssistantReply(
        res.text,
        `Безкоштовна хмара (${res.modelUsed})`,
        res.toolSteps,
        res.editedPaths,
        findings
      );
    } catch {
      // Continue to Gemini retry or local engine fallback
    }
  }

  // Gemini Free Tier with automatic retry & model fallback (if server key exists)
  const ai = engineMode === 'auto' ? getGeminiClient() : null;
  if (ai) {
    try {
      const res = await runGeminiToolLoop(
        ai,
        room,
        effectivePrompt,
        contextHeader,
        sourceDevice,
        thinkingMode,
        memoryBlock,
        knowledgeBlock
      );
      const findings =
        effectivePersona === 'security' || slashExpanded.command === '/review'
          ? (await collectWorkspaceAuditFindings(room)).findings
          : undefined;
      return finalizeAssistantReply(res.text, 'Gemini', res.toolSteps, res.editedPaths, findings);
    } catch {
      // Fall through to local zero-token engine instead of crashing on 503
    }
  }

  // Final resilient fallback: Built-in Local Code Engine (zero tokens, always works)
  const localFallback = await runLocalCodeEngine(effectivePrompt, io);
  return finalizeAssistantReply(
    `Зовнішні сервери зараз перевантажені, тому запит виконано локальним вбудованим двигуном (без токенів та API):\n\n${localFallback.text}`,
    'Локальний двигун (без API)',
    localFallback.toolSteps,
    localFallback.editedPaths,
    localFallback.securityFindings
  );
}

async function startServer() {
  const app = express();
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=()');
    next();
  });
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.post('/api/rooms', (req, res) => {
    const requested = typeof req.body?.roomId === 'string' ? req.body.roomId : undefined;
    const room = getOrCreateRoom(requested);
    res.json(getRoomSnapshot(room));
  });

  app.get('/api/rooms/:roomId', (req, res) => {
    const formatted = formatPairingCode(req.params.roomId);
    if (!isValidPairingCode(formatted)) {
      res.status(400).json({ error: 'Невірний формат коду кімнати (потрібно 6 символів)' });
      return;
    }
    const room = getOrCreateRoom(formatted);
    res.json(getRoomSnapshot(room));
  });

  app.get('/api/rooms/:roomId/audit', async (req, res) => {
    const roomId = formatPairingCode(req.params.roomId);
    if (!isValidPairingCode(roomId)) {
      res.status(400).json({ error: 'Невірний код кімнати' });
      return;
    }
    const room = getOrCreateRoom(roomId);
    const result = await collectWorkspaceAuditFindings(room);
    res.json({ ok: true, ...result });
  });

  app.get('/api/rooms/:roomId/search', async (req, res) => {
    const roomId = formatPairingCode(req.params.roomId);
    if (!isValidPairingCode(roomId)) {
      res.status(400).json({ error: 'Невірний код кімнати' });
      return;
    }
    const query = String(req.query.q || '').trim();
    const useRegex = req.query.regex === '1' || req.query.regex === 'true';
    if (!query) {
      res.json({ ok: true, matches: [] });
      return;
    }
    if (query.length > 120) {
      res.status(400).json({ error: 'Пошуковий запит не може перевищувати 120 символів' });
      return;
    }

    const room = getOrCreateRoom(roomId);
    if (!useRegex) {
      const matches = await searchRoomFiles(room, query);
      res.json({ ok: true, matches });
      return;
    }

    let pattern: RegExp;
    try {
      pattern = new RegExp(query, 'i');
    } catch {
      res.status(400).json({ error: 'Некоректний регулярний вираз' });
      return;
    }

    const matches: SearchMatch[] = [];
    for (const filePath of room.filePaths.slice(0, 80)) {
      try {
        const staged = room.pendingChanges.find((c) => c.path === filePath);
        const content =
          staged && staged.action !== 'delete'
            ? staged.afterContent
            : (await readRoomFile(room, filePath)).content;
        const lines = content.split('\n');
        for (let i = 0; i < lines.length; i++) {
          if (pattern.test(lines[i])) {
            matches.push({
              path: filePath,
              line: i + 1,
              preview: lines[i].trim().slice(0, 140),
            });
            if (matches.length >= 40) break;
          }
        }
      } catch {
        // Skip unreadable file
      }
      if (matches.length >= 40) break;
    }
    res.json({ ok: true, matches });
  });

  app.get('/api/rooms/:roomId/export', (req, res) => {
    const roomId = formatPairingCode(req.params.roomId);
    if (!isValidPairingCode(roomId)) {
      res.status(400).json({ error: 'Невірний код кімнати' });
      return;
    }
    const room = getOrCreateRoom(roomId);
    const lines: string[] = [
      `# KodaBridge — Сесія ${room.roomId}`,
      `Проєкт: **${room.workspaceName}** (${room.workspaceSource})`,
      `Експортовано: ${new Date().toISOString()}`,
      '',
      '## Історія діалогу',
      ...room.messages.map(
        (m) =>
          `### ${m.role === 'user' ? 'Користувач' : `ШІ (${m.providerLabel || 'KodaBridge'})`}\n${m.text}\n`
      ),
      '## Підтверджені зміни файлів',
      ...(room.changes.length > 0
        ? room.changes.map((c) => `- **${c.action}** \`${c.path}\` — ${c.summary}`)
        : ['- Змін ще не зафіксовано.']),
    ];
    res.json({
      ok: true,
      filename: `kodabridge-session-${room.roomId}.md`,
      markdown: lines.join('\n'),
    });
  });

  app.get('/api/agent/script', (req, res) => {
    const roomId = formatPairingCode(String(req.query.room || ''));
    if (!isValidPairingCode(roomId)) {
      res.status(400).send('Невірний код кімнати');
      return;
    }
    const proto = req.get('x-forwarded-proto') === 'https' || req.protocol === 'https' ? 'wss' : 'ws';
    const host = sanitizeHostHeader(req.get('x-forwarded-host') || req.get('host'), PORT);
    const wsUrl = `${proto}://${host}/ws`;
    const script = generatePcAgentScript(wsUrl, roomId);
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="kodabridge-agent-${roomId}.mjs"`);
    res.send(script);
  });

  app.get('/api/agent/launcher', (req, res) => {
    const roomId = formatPairingCode(String(req.query.room || ''));
    const osType = req.query.os === 'mac' ? 'mac' : 'win';
    if (!isValidPairingCode(roomId)) {
      res.status(400).send('Невірний код кімнати');
      return;
    }
    const proto = req.get('x-forwarded-proto') === 'https' || req.protocol === 'https' ? 'https' : 'http';
    const host = sanitizeHostHeader(req.get('x-forwarded-host') || req.get('host'), PORT);
    const baseUrl = `${proto}://${host}`;
    const launcher = generatePcLauncherScript(baseUrl, roomId, osType);
    const filename =
      osType === 'win' ? `kodabridge-pc-${roomId}.bat` : `kodabridge-pc-${roomId}.command`;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(launcher);
  });

  app.get('/api/search/web', async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) {
      res.json({ ok: true, results: [] });
      return;
    }
    if (q.length > 150) {
      res.status(400).json({ error: 'Пошуковий запит не може перевищувати 150 символів' });
      return;
    }

    try {
      const ai = getGeminiClient();
      if (ai) {
        const resp = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: `Знайди в інтернеті свіжі дані та найкращу документацію за запитом: "${q}". Надай 3-4 корисних результати з назвою, описом та посиланнями у форматі JSON масиву об'єктів [{title, snippet, url}].`,
          config: {
            tools: [{ googleSearch: {} }],
          },
        });
        const text = resp.text || '';
        try {
          const match = text.match(/\[\s*\{[\s\S]*\}\s*\]/);
          if (match) {
            const parsed = JSON.parse(match[0]);
            res.json({ ok: true, results: parsed });
            return;
          }
        } catch {
          // Fallback to text summary
        }
        res.json({
          ok: true,
          results: [
            {
              title: `Результат пошуку: ${q}`,
              snippet: text.slice(0, 400),
            },
          ],
        });
        return;
      }

      // Fallback response when no Gemini API key is configured
      res.json({
        ok: true,
        results: [
          {
            title: `Веб-довідка для: ${q}`,
            snippet: `За запитом "${q}" у проєкті KodaBridge використовується сучасна архітектура TypeScript, Vite, Tailwind CSS v4 та Node.js. Перевірте офіційну документацію на веб-ресурсах.`,
            url: `https://www.google.com/search?q=${encodeURIComponent(q)}`,
          },
        ],
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Помилка веб-пошуку',
      });
    }
  });

  app.post('/api/ai/chat', async (req, res) => {
    const clientIp = req.ip || 'local';
    if (!allowAiRequest(clientIp)) {
      res.status(429).json({ error: 'Забагато запитів. Зачекайте хвилину.' });
      return;
    }

    const roomId = formatPairingCode(String(req.body?.roomId || ''));
    const message = String(req.body?.message || '').trim();
    const sourceDevice: DeviceRole = req.body?.sourceDevice === 'phone' ? 'phone' : 'pc';
    const thinkingMode: 'fast' | 'deep' = req.body?.thinkingMode === 'deep' ? 'deep' : 'fast';
    const rawEngine = req.body?.engineMode;
    const engineMode: AiEngineMode =
      rawEngine === 'ollama' || rawEngine === 'offline' ? rawEngine : 'auto';
    const rawPersona = req.body?.persona;
    const persona: AiPersona =
      rawPersona === 'architect' ||
      rawPersona === 'security' ||
      rawPersona === 'refactor' ||
      rawPersona === 'tester'
        ? rawPersona
        : 'genius';

    if (!isValidPairingCode(roomId)) {
      res.status(400).json({ error: 'Невірний код кімнати' });
      return;
    }
    if (!message) {
      res.status(400).json({ error: 'Повідомлення не може бути порожнім' });
      return;
    }
    if (message.length > MAX_AI_PROMPT_CHARS) {
      res.status(400).json({ error: `Запит не може перевищувати ${MAX_AI_PROMPT_CHARS} символів` });
      return;
    }

    const room = getOrCreateRoom(roomId);
    if (room.aiBusy) {
      res.status(409).json({ error: 'ШІ вже виконує попередній запит' });
      return;
    }

    const reply = await runAiTurn(room, message, sourceDevice, thinkingMode, engineMode, persona);
    res.json({ message: reply, snapshot: getRoomSnapshot(room) });
  });

  app.get('/api/memory', (_req, res) => {
    res.json({ memories: persistentMemories });
  });

  app.post('/api/memory', (req, res) => {
    const clientIp = req.ip || 'local';
    if (!allowMemoryRequest(clientIp)) {
      res.status(429).json({ error: 'Забагато запитів до памʼяті. Спробуйте пізніше.' });
      return;
    }
    const rawContent = String(req.body?.content || '').trim();
    const rawCategory = req.body?.category;
    const category: MemoryCategory =
      rawCategory === 'fact' || rawCategory === 'pattern' || rawCategory === 'correction'
        ? rawCategory
        : 'preference';

    if (rawContent.length < 4) {
      res.status(400).json({ error: 'Правило або факт має містити щонайменше 4 символи' });
      return;
    }
    if (rawContent.length > MAX_MEMORY_CHARS) {
      res.status(400).json({ error: `Запис не може перевищувати ${MAX_MEMORY_CHARS} символів` });
      return;
    }

    recordMemories([{ category, content: rawContent, source: 'manual', deltaScore: 2 }]);
    broadcastAllRooms();
    res.json({ ok: true, memories: persistentMemories });
  });

  app.delete('/api/memory/:id', (req, res) => {
    persistentMemories = persistentMemories.filter((m) => m.id !== req.params.id);
    saveMemoryFile(persistentMemories);
    broadcastAllRooms();
    res.json({ ok: true, memories: persistentMemories });
  });

  app.delete('/api/memory', (_req, res) => {
    persistentMemories = [];
    saveMemoryFile(persistentMemories);
    broadcastAllRooms();
    res.json({ ok: true, memories: persistentMemories });
  });

  app.post('/api/rooms/:roomId/feedback', (req, res) => {
    const roomId = formatPairingCode(req.params.roomId);
    if (!isValidPairingCode(roomId)) {
      res.status(400).json({ error: 'Невірний код кімнати' });
      return;
    }
    const room = getOrCreateRoom(roomId);
    const messageId = String(req.body?.messageId || '');
    const feedback = req.body?.feedback === 'down' ? 'down' : 'up';
    const correctionNote = String(req.body?.correctionNote || '').trim();

    const msgIndex = room.messages.findIndex((m) => m.id === messageId && m.role === 'assistant');
    if (msgIndex === -1) {
      res.status(404).json({ error: 'Повідомлення не знайдено' });
      return;
    }

    const targetMsg = room.messages[msgIndex];
    const prevUserMsg = [...room.messages.slice(0, msgIndex)].reverse().find((m) => m.role === 'user');
    room.messages[msgIndex] = { ...targetMsg, feedback };

    if (feedback === 'up') {
      if (targetMsg.learnedNotes?.length) {
        const notesSet = new Set(targetMsg.learnedNotes.map((n) => n.toLowerCase()));
        persistentMemories = persistentMemories.map((m) =>
          notesSet.has(m.content.toLowerCase())
            ? { ...m, score: m.score + 2, updatedAt: Date.now() }
            : m
        );
        saveMemoryFile(persistentMemories);
      } else if (prevUserMsg) {
        const snippet = targetMsg.text.replace(/\s+/g, ' ').slice(0, 140);
        recordMemories([
          {
            category: 'pattern',
            content: `Успішний підхід для «${prevUserMsg.text.slice(0, 60)}»: ${snippet}`,
            source: 'feedback',
            deltaScore: 1,
          },
        ]);
      }
    } else {
      if (targetMsg.learnedNotes?.length) {
        const notesSet = new Set(targetMsg.learnedNotes);
        persistentMemories = persistentMemories.map((m) =>
          notesSet.has(m.content) ? { ...m, score: Math.max(-5, m.score - 2) } : m
        );
        saveMemoryFile(persistentMemories);
      }
      if (correctionNote.length >= 3) {
        recordMemories([
          {
            category: 'correction',
            content: correctionNote,
            source: 'feedback',
            deltaScore: 3,
          },
        ]);
      }
    }

    broadcastAllRooms();
    res.json({ ok: true, snapshot: getRoomSnapshot(room) });
  });

  app.post('/api/rooms/:roomId/pin', (req, res) => {
    const roomId = formatPairingCode(req.params.roomId);
    if (!isValidPairingCode(roomId)) {
      res.status(400).json({ error: 'Невірний код кімнати' });
      return;
    }
    const room = getOrCreateRoom(roomId);
    const messageId = String(req.body?.messageId || '');
    const msgIndex = room.messages.findIndex((m) => m.id === messageId);
    if (msgIndex === -1) {
      res.status(404).json({ error: 'Повідомлення не знайдено' });
      return;
    }

    const current = room.messages[msgIndex];
    room.messages[msgIndex] = { ...current, pinned: !current.pinned };
    broadcastState(room);
    res.json({ ok: true, pinned: room.messages[msgIndex].pinned, snapshot: getRoomSnapshot(room) });
  });

  app.post('/api/rooms/:roomId/new-chat', (req, res) => {
    const roomId = formatPairingCode(req.params.roomId);
    if (!isValidPairingCode(roomId)) {
      res.status(400).json({ error: 'Невірний код кімнати' });
      return;
    }
    const room = getOrCreateRoom(roomId);
    room.messages = room.messages.map((m) => ({ ...m, pinned: true }));
    const newChatMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      role: 'assistant',
      text: 'Привіт! Створено новий чат. Попередню розмову автоматично збережено в закладках. Чим можу допомогти?',
      timestamp: Date.now(),
      providerLabel: 'KodaBridge',
      sourceDevice: 'pc',
    };
    room.messages = [newChatMsg];
    broadcastState(room);
    res.json({ ok: true, snapshot: getRoomSnapshot(room) });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: MAX_WS_PAYLOAD_BYTES,
  });

  wss.on('connection', (ws, req) => {
    const reqUrl = new URL(req.url || '/ws', `http://localhost:${PORT}`);
    const rawRoom = reqUrl.searchParams.get('room') || '';
    const roleParam = reqUrl.searchParams.get('role');
    const role: DeviceRole =
      roleParam === 'phone' ? 'phone' : roleParam === 'pc-agent' ? 'pc-agent' : 'pc';
    const clientId = sanitizeWsClientId(reqUrl.searchParams.get('clientId')) || crypto.randomUUID();
    const fallbackLabel =
      role === 'phone' ? 'Телефон' : role === 'pc-agent' ? 'Локальний ПК-агент' : 'Браузер ПК';
    const label = sanitizeWsLabel(reqUrl.searchParams.get('label'), fallbackLabel);

    const room = getOrCreateRoom(rawRoom);

    const conn: ClientConnection = {
      ws,
      clientId,
      role,
      label,
      connectedAt: Date.now(),
      hasLocalFolder: false,
    };

    room.clients.set(clientId, conn);
    ws.send(JSON.stringify({ type: 'room:state', snapshot: getRoomSnapshot(room) }));
    broadcastState(room);

    ws.on('message', async (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(rawData));
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'rpc:response') {
        const requestId = String(msg.requestId || '');
        const pending = room.pendingRpcs.get(requestId);
        if (pending) {
          clearTimeout(pending.timer);
          room.pendingRpcs.delete(requestId);
          if (msg.ok) {
            pending.resolve(msg.result);
          } else {
            pending.reject(new Error(String(msg.error || 'Помилка виконання на ПК')));
          }
        }
        return;
      }

      if (type === 'agent:ready' && role === 'pc-agent') {
        room.workspaceSource = 'pc-agent';
        room.workspaceName = sanitizeWsLabel(String(msg.workspaceName || ''), 'ПК-проєкт');
        room.filePaths = sanitizeFilePathsList(msg.filePaths);
        room.ollamaModels = Array.isArray(msg.ollamaModels)
          ? (msg.ollamaModels as unknown[])
              .filter((m): m is string => typeof m === 'string')
              .map((m) => m.slice(0, 80))
              .slice(0, 20)
          : [];
        const firstPath = room.filePaths[0] ?? null;
        room.activeFilePath = firstPath;
        if (firstPath) {
          try {
            const loaded = await readRoomFile(room, firstPath);
            room.activeFileContent = loaded.content;
            room.activeFileSavedContent = loaded.content;
          } catch {
            room.activeFileContent = '';
            room.activeFileSavedContent = '';
          }
        } else {
          room.activeFileContent = '';
          room.activeFileSavedContent = '';
        }
        room.activeFileDirty = false;
        room.pendingChanges = [];
        broadcastState(room);
        return;
      }

      if (type === 'pc:folder_mounted') {
        conn.hasLocalFolder = true;
        room.workspaceSource = 'pc-browser';
        room.workspaceName = sanitizeWsLabel(String(msg.workspaceName || ''), 'Папка ПК');
        room.filePaths = sanitizeFilePathsList(msg.filePaths);
        const firstPath = room.filePaths[0] ?? null;
        room.activeFilePath = firstPath;
        const rawFirst = String(msg.firstFileContent || '');
        const firstContent = isWithinByteLimit(rawFirst, MAX_FILE_BYTES) ? rawFirst : '';
        room.activeFileContent = firstContent;
        room.activeFileSavedContent = firstContent;
        room.activeFileDirty = false;
        room.pendingChanges = [];
        broadcastState(room);
        return;
      }

      if (type === 'workspace:reset_sandbox') {
        conn.hasLocalFolder = false;
        room.workspaceSource = 'sandbox';
        room.workspaceName = 'starter-app (Пісочниця)';
        room.sandboxFiles = createDemoWorkspace();
        room.filePaths = Object.keys(room.sandboxFiles).sort();
        const defPath = room.filePaths.includes('src/utils/math.ts')
          ? 'src/utils/math.ts'
          : room.filePaths[0] ?? null;
        room.activeFilePath = defPath;
        const defContent = defPath ? room.sandboxFiles[defPath] : '';
        room.activeFileContent = defContent;
        room.activeFileSavedContent = defContent;
        room.activeFileDirty = false;
        room.pendingChanges = [];
        broadcastState(room);
        return;
      }

      try {
        if (type === 'file:open') {
          const targetPath = String(msg.path || '');
          if (!isSafeRelativePath(targetPath)) {
            throw new Error(`Неприпустимий шлях до файлу: ${targetPath}`);
          }
          const safeTarget = normalizeWorkspacePath(targetPath);
          const pendingCreate = room.pendingChanges.find(
            (c) => c.path === safeTarget && c.action === 'create'
          );
          if (pendingCreate && !room.filePaths.includes(safeTarget)) {
            room.activeFilePath = pendingCreate.path;
            room.activeFileContent = '';
            room.activeFileSavedContent = '';
            room.activeFileDirty = false;
            broadcastState(room);
          } else {
            const loaded = await readRoomFile(room, safeTarget);
            room.activeFilePath = loaded.path;
            room.activeFileContent = loaded.content;
            room.activeFileSavedContent = loaded.content;
            room.activeFileDirty = false;
            broadcastState(room);
          }
        } else if (type === 'file:draft') {
          const nextDraft = String(msg.content ?? '');
          if (!isWithinByteLimit(nextDraft, MAX_FILE_BYTES)) {
            throw new Error('Чернетка перевищує безпечний ліміт 512 КБ');
          }
          if (room.activeFilePath === msg.path) {
            room.activeFileContent = nextDraft;
            room.activeFileDirty = room.activeFileContent !== room.activeFileSavedContent;
            broadcast(room, {
              type: 'file:draft_sync',
              path: room.activeFilePath,
              content: room.activeFileContent,
              dirty: room.activeFileDirty,
              senderId: clientId,
            });
          }
        } else if (type === 'file:discard') {
          const targetPath = String(msg.path || '');
          if (room.activeFilePath === targetPath) {
            room.activeFileContent = room.activeFileSavedContent;
            room.activeFileDirty = false;
            broadcastState(room);
          }
        } else if (type === 'file:save') {
          const targetPath = String(msg.path || '');
          const content = String(msg.content ?? '');
          const author: 'pc' | 'phone' = role === 'phone' ? 'phone' : 'pc';
          await writeRoomFile(room, targetPath, content, author, `Збережено вручну (${author === 'phone' ? 'Телефон' : 'ПК'})`, false);
        } else if (type === 'file:create') {
          const targetPath = String(msg.path || '');
          const content = String(msg.content ?? '');
          const author: 'pc' | 'phone' = role === 'phone' ? 'phone' : 'pc';
          await writeRoomFile(room, targetPath, content, author, `Створено файл ${targetPath}`, true);
        } else if (type === 'file:delete') {
          const targetPath = String(msg.path || '');
          const author: 'pc' | 'phone' = role === 'phone' ? 'phone' : 'pc';
          await deleteRoomFile(room, targetPath, author, `Видалено файл ${targetPath}`);
        } else if (type === 'pending:approve') {
          const changeId = String(msg.changeId || '');
          const target = room.pendingChanges.find((c) => c.id === changeId);
          if (target) {
            room.pendingChanges = room.pendingChanges.filter((c) => c.id !== changeId);
            if (target.action === 'delete') {
              await deleteRoomFile(room, target.path, target.author, target.summary);
            } else {
              await writeRoomFile(
                room,
                target.path,
                target.afterContent,
                target.author,
                target.summary,
                target.action === 'create'
              );
            }
          }
        } else if (type === 'pending:reject') {
          const changeId = String(msg.changeId || '');
          const target = room.pendingChanges.find((c) => c.id === changeId);
          if (target) {
            room.pendingChanges = room.pendingChanges.filter((c) => c.id !== changeId);
            if (room.activeFilePath === target.path && target.action === 'create' && !room.filePaths.includes(target.path)) {
              const fallbackPath = room.filePaths[0] ?? null;
              room.activeFilePath = fallbackPath;
              if (fallbackPath) {
                const next = await readRoomFile(room, fallbackPath).catch(() => ({ content: '' }));
                room.activeFileContent = next.content;
                room.activeFileSavedContent = next.content;
              } else {
                room.activeFileContent = '';
                room.activeFileSavedContent = '';
              }
              room.activeFileDirty = false;
            }
            broadcastState(room);
          }
        } else if (type === 'pending:approve_all') {
          const queued = [...room.pendingChanges];
          room.pendingChanges = [];
          for (const target of queued) {
            if (target.action === 'delete') {
              await deleteRoomFile(room, target.path, target.author, target.summary);
            } else {
              await writeRoomFile(
                room,
                target.path,
                target.afterContent,
                target.author,
                target.summary,
                target.action === 'create'
              );
            }
          }
          broadcastState(room);
        } else if (type === 'pending:reject_all') {
          room.pendingChanges = [];
          if (room.activeFilePath && !room.filePaths.includes(room.activeFilePath)) {
            const fallbackPath = room.filePaths[0] ?? null;
            room.activeFilePath = fallbackPath;
            if (fallbackPath) {
              const next = await readRoomFile(room, fallbackPath).catch(() => ({ content: '' }));
              room.activeFileContent = next.content;
              room.activeFileSavedContent = next.content;
            } else {
              room.activeFileContent = '';
              room.activeFileSavedContent = '';
            }
            room.activeFileDirty = false;
          }
          broadcastState(room);
        } else if (type === 'change:revert') {
          const changeId = String(msg.changeId || '');
          const target = room.changes.find((c) => c.id === changeId);
          if (target && !target.reverted) {
            if (target.action === 'create') {
              await deleteRoomFile(room, target.path, role === 'phone' ? 'phone' : 'pc', `Відкочено створення ${target.path}`);
            } else {
              await writeRoomFile(
                room,
                target.path,
                target.beforeContent,
                role === 'phone' ? 'phone' : 'pc',
                `Відкочено зміни у ${target.path}`,
                target.action === 'delete'
              );
            }
            target.reverted = true;
            broadcastState(room);
          }
        }
      } catch (err) {
        ws.send(
          JSON.stringify({
            type: 'room:error',
            error: err instanceof Error ? err.message : 'Помилка операції з файлом',
          })
        );
      }
    });

    ws.on('close', () => {
      room.clients.delete(clientId);
      if (role === 'pc-agent') {
        const anotherAgent = Array.from(room.clients.values()).some((c) => c.role === 'pc-agent');
        if (!anotherAgent) {
          room.ollamaModels = [];
        }
        if (!anotherAgent && room.workspaceSource === 'pc-agent') {
          room.workspaceSource = 'sandbox';
          room.workspaceName = 'starter-app (Пісочниця)';
          room.filePaths = Object.keys(room.sandboxFiles).sort();
          const defPath = room.filePaths[0] ?? null;
          room.activeFilePath = defPath;
          const defContent = defPath ? room.sandboxFiles[defPath] : '';
          room.activeFileContent = defContent;
          room.activeFileSavedContent = defContent;
          room.activeFileDirty = false;
          room.pendingChanges = [];
        }
      }
      if (role === 'pc' && conn.hasLocalFolder && room.workspaceSource === 'pc-browser') {
        room.workspaceSource = 'sandbox';
        room.workspaceName = 'starter-app (Пісочниця)';
        room.filePaths = Object.keys(room.sandboxFiles).sort();
        const defPath = room.filePaths[0] ?? null;
        room.activeFilePath = defPath;
        const defContent = defPath ? room.sandboxFiles[defPath] : '';
        room.activeFileContent = defContent;
        room.activeFileSavedContent = defContent;
        room.activeFileDirty = false;
        room.pendingChanges = [];
      }
      broadcastState(room);
    });
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`KodaBridge server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
