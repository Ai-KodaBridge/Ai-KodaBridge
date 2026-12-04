export function generatePcAgentScript(wsUrl: string, roomId: string): string {
  return `#!/usr/bin/env node
/**
 * KodaBridge Local PC Agent
 * Підключає локальну папку вашого ПК до кімнати ${roomId}.
 * Запуск (Node.js 22+):
 *   node kodabridge-agent.mjs /шлях/до/вашого/проєкту
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const targetArg = process.argv[2] || '.';
const rootDir = path.resolve(process.cwd(), targetArg);
const wsEndpoint = ${JSON.stringify(wsUrl)};
const roomId = ${JSON.stringify(roomId)};

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.cache',
  '.turbo',
  'coverage',
  '.playwright-cli',
]);

const MAX_FILE_BYTES = 512 * 1024;

async function resolveSafe(relPath) {
  const cleaned = String(relPath || '')
    .replace(/\\\\/g, '/')
    .replace(/^\\/+/, '')
    .trim();
  if (!cleaned || cleaned.includes('\\0') || cleaned === '.') {
    throw new Error('Неприпустимий шлях до файлу');
  }
  const resolved = path.resolve(rootDir, cleaned);
  if (resolved !== rootDir && !resolved.startsWith(rootDir + path.sep)) {
    throw new Error('Доступ за межі обраної папки заборонено');
  }
  const realRoot = await fs.realpath(rootDir).catch(() => rootDir);
  try {
    const realTarget = await fs.realpath(resolved);
    if (realTarget !== realRoot && !realTarget.startsWith(realRoot + path.sep)) {
      throw new Error('Символічне посилання виходить за межі робочої папки');
    }
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      const realParent = await fs.realpath(path.dirname(resolved)).catch(() => path.dirname(resolved));
      if (realParent !== realRoot && !realParent.startsWith(realRoot + path.sep)) {
        throw new Error('Директорія призначення виходить за межі робочої папки');
      }
    } else if (err && err.message && err.message.includes('межі')) {
      throw err;
    }
  }
  return resolved;
}

async function listWorkspaceFiles(dir = rootDir, prefix = '') {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const rel = prefix ? prefix + '/' + entry.name : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = await listWorkspaceFiles(full, rel);
      results.push(...nested);
    } else if (entry.isFile()) {
      results.push(rel);
    }
    if (results.length >= 1500) break;
  }
  return results.sort();
}

async function handleRpc(method, params) {
  switch (method) {
    case 'list_files': {
      const files = await listWorkspaceFiles();
      return { files, workspaceName: path.basename(rootDir) };
    }
    case 'read_file': {
      const fullPath = await resolveSafe(params.path);
      const stat = await fs.stat(fullPath);
      if (stat.size > MAX_FILE_BYTES) {
        throw new Error('Файл завеликий для читання (' + stat.size + ' байт)');
      }
      const content = await fs.readFile(fullPath, 'utf8');
      return { path: params.path, content };
    }
    case 'write_file':
    case 'create_file': {
      const fullPath = await resolveSafe(params.path);
      const nextText = String(params.content ?? '');
      if (Buffer.byteLength(nextText, 'utf8') > MAX_FILE_BYTES) {
        throw new Error('Вміст файлу перевищує безпечний ліміт 512 КБ');
      }
      let beforeContent = '';
      try {
        beforeContent = await fs.readFile(fullPath, 'utf8');
      } catch {
        beforeContent = '';
      }
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.writeFile(fullPath, nextText, 'utf8');
      const files = await listWorkspaceFiles();
      return { path: params.path, beforeContent, afterContent: nextText, files };
    }
    case 'delete_file': {
      const fullPath = await resolveSafe(params.path);
      let beforeContent = '';
      try {
        beforeContent = await fs.readFile(fullPath, 'utf8');
      } catch {}
      await fs.unlink(fullPath);
      const files = await listWorkspaceFiles();
      return { path: params.path, beforeContent, files };
    }
    case 'search_files': {
      const query = String(params.query || '').trim().toLowerCase();
      if (!query) return { matches: [] };
      const files = await listWorkspaceFiles();
      const matches = [];
      for (const rel of files) {
        try {
          const full = await resolveSafe(rel);
          const stat = await fs.stat(full);
          if (stat.size > 200 * 1024) continue;
          const text = await fs.readFile(full, 'utf8');
          const lines = text.split('\\n');
          for (let i = 0; i < lines.length; i++) {
            if (lines[i].toLowerCase().includes(query)) {
              matches.push({ path: rel, line: i + 1, preview: lines[i].trim().slice(0, 140) });
              if (matches.length >= 40) return { matches };
            }
          }
        } catch {}
      }
      return { matches };
    }
    case 'ollama_chat': {
      const models = await detectOllamaModels();
      const chosenModel = params.model || models[0] || 'llama3.2';
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 35000);
      const res = await fetch('http://127.0.0.1:11434/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: chosenModel,
          messages: params.messages || [],
          stream: false,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) {
        throw new Error('Ollama повернула HTTP ' + res.status);
      }
      const data = await res.json();
      return {
        content: data?.message?.content || '',
        modelUsed: chosenModel,
      };
    }
    default:
      throw new Error('Невідомий RPC-метод: ' + method);
  }
}

async function detectOllamaModels() {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const res = await fetch('http://127.0.0.1:11434/api/tags', { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.models) ? data.models.map((m) => m.name).filter(Boolean) : [];
  } catch {
    return [];
  }
}

async function connect() {
  if (typeof WebSocket === 'undefined') {
    console.error('Потрібен Node.js 22+ із вбудованим WebSocket.');
    process.exit(1);
  }

  const label = os.hostname() + ' (' + path.basename(rootDir) + ')';
  const url =
    wsEndpoint +
    '?room=' +
    encodeURIComponent(roomId) +
    '&role=pc-agent&label=' +
    encodeURIComponent(label);

  console.log('Підключення до KodaBridge...');
  console.log('Папка ПК:', rootDir);
  console.log('Кімната:', roomId);

  const ws = new WebSocket(url);

  ws.addEventListener('open', async () => {
    console.log('Зʼєднано! Тепер телефон і браузер можуть відкривати й редагувати файли у цій папці.');
    const [files, ollamaModels] = await Promise.all([
      listWorkspaceFiles(),
      detectOllamaModels(),
    ]);
    if (ollamaModels.length > 0) {
      console.log('Виявлено локальний Ollama на ПК:', ollamaModels.join(', '));
    }
    ws.send(
      JSON.stringify({
        type: 'agent:ready',
        workspaceName: path.basename(rootDir),
        filePaths: files,
        ollamaModels,
      })
    );
  });

  ws.addEventListener('message', async (event) => {
    let msg;
    try {
      msg = JSON.parse(String(event.data));
    } catch {
      return;
    }

    if (msg.type === 'rpc:request') {
      try {
        const result = await handleRpc(msg.method, msg.params || {});
        ws.send(JSON.stringify({ type: 'rpc:response', requestId: msg.requestId, ok: true, result }));
      } catch (err) {
        ws.send(
          JSON.stringify({
            type: 'rpc:response',
            requestId: msg.requestId,
            ok: false,
            error: err instanceof Error ? err.message : 'Помилка виконання на ПК',
          })
        );
      }
    }
  });

  ws.addEventListener('close', () => {
    console.log('Зʼєднання закрито. Повторна спроба через 3 секунди...');
    setTimeout(connect, 3000);
  });

  ws.addEventListener('error', (err) => {
    console.error('Помилка WebSocket:', err.message || err);
  });
}

connect();
`;
}

export function generatePcLauncherScript(
  baseUrl: string,
  roomId: string,
  osType: 'win' | 'mac'
): string {
  const scriptUrl = `${baseUrl}/api/agent/script?room=${encodeURIComponent(roomId)}`;
  if (osType === 'win') {
    return `@echo off
chcp 65001 >nul
title KodaBridge PC Connector (${roomId})
echo KodaBridge - Легкий клієнт підключення ПК до хмарного ШІ
echo Введіть шлях до папки проєкту (або натисніть Enter для поточної папки):
set /p PROJECT_DIR="Папка: "
if "%PROJECT_DIR%"=="" set PROJECT_DIR=%CD%
curl -sS "${scriptUrl}" -o "%TEMP%\\kodabridge-agent-${roomId}.mjs"
if errorlevel 1 (
  echo Помилка завантаження агента. Перевірте інтернет або Node.js 22+.
  pause
  exit /b 1
)
node "%TEMP%\\kodabridge-agent-${roomId}.mjs" "%PROJECT_DIR%"
pause
`;
  }
  return `#!/bin/bash
echo "KodaBridge — Легкий клієнт підключення ПК до хмарного ШІ (кімната ${roomId})"
read -p "Вкажіть шлях до папки проєкту (Enter = поточна папка): " PROJECT_DIR
PROJECT_DIR=\${PROJECT_DIR:-.}
AGENT_PATH="/tmp/kodabridge-agent-${roomId}.mjs"
curl -sS "${scriptUrl}" -o "$AGENT_PATH"
node "$AGENT_PATH" "$PROJECT_DIR"
`;
}

