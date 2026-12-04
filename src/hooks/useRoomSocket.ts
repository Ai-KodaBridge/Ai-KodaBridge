import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AiEngineMode,
  AiPersona,
  ChatAttachmentSummary,
  DeviceRole,
  KanbanTaskPriority,
  KanbanTaskStatus,
  RoomSnapshot,
  SearchMatch,
  SecurityFinding,
  ToolStepLog,
} from '../shared/types';
import { formatPairingCode, isValidPairingCode } from '../shared/workspaceUtils';
import {
  deleteLocalDirectoryFile,
  listDirectoryFiles,
  pickLocalDirectory,
  readLocalDirectoryFile,
  searchLocalDirectoryFiles,
  writeLocalDirectoryFile,
} from '../utils/pcFileSystem';

function getOrCreateClientId(): string {
  const key = 'kodabridge_client_id';
  const existing = sessionStorage.getItem(key);
  if (existing) return existing;
  const created =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);
  sessionStorage.setItem(key, created);
  return created;
}

export function detectInitialDeviceRole(): DeviceRole {
  if (typeof window === 'undefined') return 'pc';
  const params = new URLSearchParams(window.location.search);
  const roleParam = params.get('role');
  if (roleParam === 'phone') return 'phone';
  if (roleParam === 'pc') return 'pc';
  return window.innerWidth < 900 ? 'phone' : 'pc';
}

export function resolveInitialRoomCode(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const pairParam = formatPairingCode(params.get('pair') || '');
  if (isValidPairingCode(pairParam)) {
    localStorage.setItem('kodabridge_room_id', pairParam);
    return pairParam;
  }
  const saved = formatPairingCode(localStorage.getItem('kodabridge_room_id') || '');
  return isValidPairingCode(saved) ? saved : null;
}

export function useRoomSocket() {
  const [role, setRole] = useState<DeviceRole>(detectInitialDeviceRole);
  const [roomId, setRoomId] = useState<string | null>(resolveInitialRoomCode);
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [liveToolSteps, setLiveToolSteps] = useState<ToolStepLog[]>([]);
  const [errorToast, setErrorToast] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const dirHandleRef = useRef<FileSystemDirectoryHandle | null>(null);
  const clientIdRef = useRef<string>(getOrCreateClientId());
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Ensure a room exists on initial load
  useEffect(() => {
    let active = true;
    async function initRoom() {
      if (roomId && isValidPairingCode(roomId)) return;
      try {
        const res = await fetch('/api/rooms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        const data = (await res.json()) as RoomSnapshot;
        if (active && data.roomId) {
          localStorage.setItem('kodabridge_room_id', data.roomId);
          setRoomId(data.roomId);
          setSnapshot(data);
        }
      } catch {
        if (active) setErrorToast('Не вдалося ініціалізувати кімнату');
      }
    }
    initRoom();
    return () => {
      active = false;
    };
  }, [roomId]);

  const sendWs = useCallback((payload: unknown) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  // Connect WebSocket whenever roomId or role changes
  useEffect(() => {
    if (!roomId || !isValidPairingCode(roomId)) return;
    let disposed = false;

    function connect() {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const label = role === 'phone' ? 'Мобільний пульт' : 'Робочий стіл ПК';
      const wsUrl = `${proto}//${window.location.host}/ws?room=${encodeURIComponent(
        roomId!
      )}&role=${encodeURIComponent(role)}&clientId=${encodeURIComponent(
        clientIdRef.current
      )}&label=${encodeURIComponent(label)}`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        setConnected(true);
        if (dirHandleRef.current && role === 'pc') {
          listDirectoryFiles(dirHandleRef.current).then(async (files) => {
            const firstPath = files[0];
            const firstContent = firstPath
              ? await readLocalDirectoryFile(dirHandleRef.current!, firstPath).catch(() => '')
              : '';
            ws.send(
              JSON.stringify({
                type: 'pc:folder_mounted',
                workspaceName: dirHandleRef.current!.name,
                filePaths: files,
                firstFileContent: firstContent,
              })
            );
          });
        }
      };

      ws.onmessage = async (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }

        if (msg.type === 'room:state' && msg.snapshot) {
          const next = msg.snapshot as RoomSnapshot;
          setSnapshot(next);
          if (!next.aiBusy) {
            setLiveToolSteps([]);
          }
        } else if (msg.type === 'ai:tool_step' && Array.isArray(msg.steps)) {
          setLiveToolSteps(msg.steps as ToolStepLog[]);
        } else if (msg.type === 'file:draft_sync') {
          if (msg.senderId !== clientIdRef.current) {
            setSnapshot((prev) => {
              if (!prev || prev.activeFilePath !== msg.path) return prev;
              const nextContent = String(msg.content ?? '');
              return {
                ...prev,
                activeFileContent: nextContent,
                activeFileDirty:
                  typeof msg.dirty === 'boolean'
                    ? msg.dirty
                    : nextContent !== prev.activeFileSavedContent,
              };
            });
          }
        } else if (msg.type === 'room:error') {
          setErrorToast(String(msg.error || 'Помилка синхронізації'));
        } else if (msg.type === 'rpc:request') {
          const requestId = String(msg.requestId || '');
          const method = String(msg.method || '');
          const params = (msg.params ?? {}) as Record<string, unknown>;
          const handle = dirHandleRef.current;

          if (!handle) {
            ws.send(
              JSON.stringify({
                type: 'rpc:response',
                requestId,
                ok: false,
                error: 'Локальна папка ПК не підключена',
              })
            );
            return;
          }

          try {
            let result: unknown = {};
            if (method === 'list_files') {
              const files = await listDirectoryFiles(handle);
              result = { files, workspaceName: handle.name };
            } else if (method === 'read_file') {
              const content = await readLocalDirectoryFile(handle, String(params.path || ''));
              result = { path: params.path, content };
            } else if (method === 'write_file' || method === 'create_file') {
              const files = await writeLocalDirectoryFile(
                handle,
                String(params.path || ''),
                String(params.content ?? ''),
                method === 'create_file'
              );
              result = { path: params.path, files };
            } else if (method === 'delete_file') {
              const files = await deleteLocalDirectoryFile(handle, String(params.path || ''));
              result = { path: params.path, files };
            } else if (method === 'search_files') {
              const matches = await searchLocalDirectoryFiles(handle, String(params.query || ''));
              result = { matches };
            }
            ws.send(JSON.stringify({ type: 'rpc:response', requestId, ok: true, result }));
          } catch (err) {
            ws.send(
              JSON.stringify({
                type: 'rpc:response',
                requestId,
                ok: false,
                error: err instanceof Error ? err.message : 'Помилка доступу до диска',
              })
            );
          }
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setConnected(false);
        reconnectTimerRef.current = setTimeout(connect, 2000);
      };
    }

    connect();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [roomId, role]);

  const joinRoom = useCallback((rawCode: string) => {
    const formatted = formatPairingCode(rawCode);
    if (!isValidPairingCode(formatted)) {
      setErrorToast('Код підключення має містити 6 латинських літер або цифр');
      return false;
    }
    dirHandleRef.current = null;
    localStorage.setItem('kodabridge_room_id', formatted);
    setRoomId(formatted);
    return true;
  }, []);

  const mountPcFolder = useCallback(async () => {
    try {
      const handle = await pickLocalDirectory();
      dirHandleRef.current = handle;
      const files = await listDirectoryFiles(handle);
      const firstPath = files[0];
      const firstFileContent = firstPath
        ? await readLocalDirectoryFile(handle, firstPath).catch(() => '')
        : '';

      setRole('pc');
      sendWs({
        type: 'pc:folder_mounted',
        workspaceName: handle.name,
        filePaths: files,
        firstFileContent,
      });
      return true;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return false;
      }
      setErrorToast(err instanceof Error ? err.message : 'Не вдалося відкрити папку на ПК');
      return false;
    }
  }, [sendWs]);

  const resetToSandbox = useCallback(() => {
    dirHandleRef.current = null;
    sendWs({ type: 'workspace:reset_sandbox' });
  }, [sendWs]);

  const openFile = useCallback(
    (path: string, projectId?: string) => {
      sendWs({ type: 'file:open', path, ...(projectId ? { projectId } : {}) });
    },
    [sendWs]
  );

  const updateDraft = useCallback(
    (path: string, content: string) => {
      setSnapshot((prev) =>
        prev && prev.activeFilePath === path
          ? {
              ...prev,
              activeFileContent: content,
              activeFileDirty: content !== prev.activeFileSavedContent,
            }
          : prev
      );
      sendWs({ type: 'file:draft', path, content });
    },
    [sendWs]
  );

  const discardDraft = useCallback(
    (path: string) => {
      setSnapshot((prev) =>
        prev && prev.activeFilePath === path
          ? {
              ...prev,
              activeFileContent: prev.activeFileSavedContent,
              activeFileDirty: false,
            }
          : prev
      );
      sendWs({ type: 'file:discard', path });
    },
    [sendWs]
  );

  const saveFile = useCallback(
    (path: string, content: string) => {
      sendWs({ type: 'file:save', path, content });
    },
    [sendWs]
  );

  const approvePendingChange = useCallback(
    (changeId: string) => {
      sendWs({ type: 'pending:approve', changeId });
    },
    [sendWs]
  );

  const rejectPendingChange = useCallback(
    (changeId: string) => {
      sendWs({ type: 'pending:reject', changeId });
    },
    [sendWs]
  );

  const approveAllPendingChanges = useCallback(() => {
    sendWs({ type: 'pending:approve_all' });
  }, [sendWs]);

  const rejectAllPendingChanges = useCallback(() => {
    sendWs({ type: 'pending:reject_all' });
  }, [sendWs]);

  const createFile = useCallback(
    (path: string, content = '', projectId?: string) => {
      sendWs({ type: 'file:create', path, content, ...(projectId ? { projectId } : {}) });
    },
    [sendWs]
  );

  const deleteFile = useCallback(
    (path: string, projectId?: string) => {
      sendWs({ type: 'file:delete', path, ...(projectId ? { projectId } : {}) });
    },
    [sendWs]
  );

  const revertChange = useCallback(
    (changeId: string) => {
      sendWs({ type: 'change:revert', changeId });
    },
    [sendWs]
  );

  const sendAiMessage = useCallback(
    async (
      message: string,
      thinkingMode: 'fast' | 'deep',
      engineMode: AiEngineMode = 'auto',
      persona: AiPersona = 'genius',
      attachmentIds: string[] = []
    ) => {
      const trimmed = message.trim();
      if (!roomId || (!trimmed && attachmentIds.length === 0)) return;

      const sourceDevice = role === 'phone' ? 'phone' : 'pc';

      try {
        const res = await fetch('/api/ai/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            roomId,
            message: trimmed,
            attachmentIds,
            sourceDevice,
            thinkingMode,
            engineMode,
            persona,
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setErrorToast(data.error || 'Помилка запиту до ШІ');
        }
      } catch {
        setErrorToast('Не вдалося зʼєднатися із сервером');
      }
    },
    [roomId, role]
  );

  const uploadChatAttachments = useCallback(
    async (files: File[]): Promise<ChatAttachmentSummary[]> => {
      if (!roomId || files.length === 0) return [];
      const formData = new FormData();
      for (const file of files.slice(0, 8)) {
        formData.append('files', file);
      }
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/attachments`, {
          method: 'POST',
          body: formData,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorToast(data.error || 'Не вдалося завантажити файли');
          return [];
        }
        return Array.isArray(data.attachments) ? (data.attachments as ChatAttachmentSummary[]) : [];
      } catch {
        setErrorToast('Помилка мережі при завантаженні файлів');
        return [];
      }
    },
    [roomId]
  );

  const deleteChatAttachment = useCallback(
    async (attachmentId: string) => {
      if (!roomId) return;
      await fetch(
        `/api/rooms/${encodeURIComponent(roomId)}/attachments/${encodeURIComponent(attachmentId)}`,
        { method: 'DELETE' }
      ).catch(() => undefined);
    },
    [roomId]
  );

  const importArchiveAsProject = useCallback(
    async (attachmentId: string) => {
      if (!roomId) return false;
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(roomId)}/attachments/${encodeURIComponent(attachmentId)}/import-project`,
          { method: 'POST' }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorToast(data.error || 'Не вдалося імпортувати архів як проєкт');
          return false;
        }
        if (data.snapshot) setSnapshot(data.snapshot);
        return true;
      } catch {
        setErrorToast('Помилка імпорту архіву в проєкт');
        return false;
      }
    },
    [roomId]
  );

  const exportSessionMarkdown = useCallback(async (): Promise<{
    filename: string;
    markdown: string;
  } | null> => {
    if (!roomId) return null;
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/export`);
      if (!res.ok) return null;
      const data = (await res.json()) as { ok?: boolean; filename?: string; markdown?: string };
      if (data.ok && data.markdown && data.filename) {
        return { filename: data.filename, markdown: data.markdown };
      }
      return null;
    } catch {
      return null;
    }
  }, [roomId]);

  const addMemory = useCallback(async (category: string, content: string) => {
    try {
      const res = await fetch('/api/memory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category, content }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErrorToast(data.error || 'Не вдалося зберегти правило в памʼять');
        return false;
      }
      return true;
    } catch {
      setErrorToast('Помилка мережі при збереженні памʼяті');
      return false;
    }
  }, []);

  const deleteMemory = useCallback(async (id: string) => {
    try {
      await fetch(`/api/memory/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch {
      setErrorToast('Не вдалося видалити запис із памʼяті');
    }
  }, []);

  const clearMemories = useCallback(async () => {
    try {
      await fetch('/api/memory', { method: 'DELETE' });
    } catch {
      setErrorToast('Не вдалося очистити памʼять');
    }
  }, []);

  const sendFeedback = useCallback(
    async (messageId: string, feedback: 'up' | 'down', correctionNote?: string) => {
      if (!roomId) return;
      try {
        await fetch(`/api/rooms/${encodeURIComponent(roomId)}/feedback`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messageId, feedback, correctionNote }),
        });
      } catch {
        setErrorToast('Не вдалося надіслати відгук для навчання ШІ');
      }
    },
    [roomId]
  );

  const searchProject = useCallback(
    async (
      query: string,
      useRegex = false
    ): Promise<{ ok: boolean; matches: SearchMatch[]; error?: string }> => {
      if (!roomId || !query.trim()) return { ok: true, matches: [] };
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(roomId)}/search?q=${encodeURIComponent(
            query.trim()
          )}&regex=${useRegex ? '1' : '0'}`
        );
        const data = (await res.json()) as { matches?: SearchMatch[]; error?: string };
        if (!res.ok) {
          return { ok: false, matches: [], error: data.error || 'Помилка пошуку' };
        }
        return { ok: true, matches: data.matches ?? [] };
      } catch {
        return { ok: false, matches: [], error: 'Помилка мережі під час пошуку' };
      }
    },
    [roomId]
  );

  const togglePinMessage = useCallback(
    async (messageId: string) => {
      if (!roomId) return;
      try {
        await fetch(`/api/rooms/${encodeURIComponent(roomId)}/pin`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messageId }),
        });
      } catch {
        setErrorToast('Не вдалося оновити закладку');
      }
    },
    [roomId]
  );

  const runProjectAudit = useCallback(async (): Promise<{
    findings: SecurityFinding[];
    scannedCount: number;
  } | null> => {
    if (!roomId) return null;
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/audit`);
      if (!res.ok) return null;
      const data = (await res.json()) as { findings?: SecurityFinding[]; scannedCount?: number };
      return {
        findings: data.findings ?? [],
        scannedCount: data.scannedCount ?? 0,
      };
    } catch {
      return null;
    }
  }, [roomId]);

  const startNewChat = useCallback(async () => {
    if (!roomId) return;
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/new-chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.snapshot) setSnapshot(data.snapshot);
    } catch {
      setErrorToast('Не вдалося створити новий чат');
    }
  }, [roomId]);

  const selectChatSession = useCallback(
    async (sessionId: string) => {
      if (!roomId) return false;
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(roomId)}/chats/${encodeURIComponent(sessionId)}/select`,
          { method: 'POST' }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorToast(data.error || 'Не вдалося відкрити сесію чату');
          return false;
        }
        if (data.snapshot) setSnapshot(data.snapshot);
        return true;
      } catch {
        setErrorToast('Не вдалося перемкнути сесію чату');
        return false;
      }
    },
    [roomId]
  );

  const deleteChatSession = useCallback(
    async (sessionId: string) => {
      if (!roomId) return false;
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(roomId)}/chats/${encodeURIComponent(sessionId)}`,
          { method: 'DELETE' }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorToast(data.error || 'Не вдалося видалити сесію чату');
          return false;
        }
        if (data.snapshot) setSnapshot(data.snapshot);
        return true;
      } catch {
        setErrorToast('Не вдалося видалити сесію чату');
        return false;
      }
    },
    [roomId]
  );

  const createProject = useCallback(
    async (name: string, template: 'empty' | 'ts-app' | 'api' = 'ts-app') => {
      if (!roomId) return false;
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/projects`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, template }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorToast(data.error || 'Не вдалося створити проєкт');
          return false;
        }
        if (data.snapshot) setSnapshot(data.snapshot);
        return true;
      } catch {
        setErrorToast('Помилка мережі при створенні проєкту');
        return false;
      }
    },
    [roomId]
  );

  const selectProject = useCallback(
    async (projectId: string) => {
      if (!roomId) return false;
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(roomId)}/projects/${encodeURIComponent(projectId)}/select`,
          { method: 'POST' }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorToast(data.error || 'Не вдалося переключити проєкт');
          return false;
        }
        if (data.snapshot) setSnapshot(data.snapshot);
        return true;
      } catch {
        setErrorToast('Помилка переключення проєкту');
        return false;
      }
    },
    [roomId]
  );

  const deleteProject = useCallback(
    async (projectId: string) => {
      if (!roomId) return false;
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(roomId)}/projects/${encodeURIComponent(projectId)}`,
          { method: 'DELETE' }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorToast(data.error || 'Не вдалося видалити проєкт');
          return false;
        }
        if (data.snapshot) setSnapshot(data.snapshot);
        return true;
      } catch {
        setErrorToast('Помилка видалення проєкту');
        return false;
      }
    },
    [roomId]
  );

  const searchGithubRepos = useCallback(
    async (query: string) => {
      if (!query.trim()) return { ok: true, repos: [] };
      try {
        const res = await fetch(
          `/api/github/search?q=${encodeURIComponent(query.trim())}&roomId=${encodeURIComponent(roomId || '')}`
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, repos: [], error: data.error || 'Помилка пошуку GitHub' };
        }
        return { ok: true, repos: data.repos ?? [] };
      } catch {
        return { ok: false, repos: [], error: 'Помилка мережі при пошуку на GitHub' };
      }
    },
    [roomId]
  );

  const connectGithub = useCallback(
    async (params: { repo: string; branch?: string; token?: string; clearToken?: boolean }) => {
      if (!roomId) return { ok: false, error: 'Немає активної кімнати' };
      try {
        const res = await fetch('/api/github/connect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ roomId, ...params }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: data.error || 'Помилка налаштування GitHub' };
        }
        if (data.snapshot) setSnapshot(data.snapshot);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Помилка мережі GitHub' };
      }
    },
    [roomId]
  );

  const importGithubRepo = useCallback(
    async (params: { repo: string; branch?: string; token?: string }) => {
      if (!roomId) return { ok: false, error: 'Немає активної кімнати' };
      try {
        const res = await fetch('/api/github/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ roomId, ...params }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: data.error || 'Не вдалося імпортувати репозиторій' };
        }
        if (data.snapshot) setSnapshot(data.snapshot);
        return { ok: true, importedCount: data.importedCount ?? 0 };
      } catch {
        return { ok: false, error: 'Помилка мережі при імпорті з GitHub' };
      }
    },
    [roomId]
  );

  const commitFileToGithub = useCallback(
    async (params: {
      repo?: string;
      branch?: string;
      path: string;
      content?: string;
      message: string;
      token?: string;
    }) => {
      if (!roomId) return { ok: false, error: 'Немає активної кімнати' };
      try {
        const res = await fetch('/api/github/commit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ roomId, ...params }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { ok: false, error: data.error || 'Не вдалося закомітити файл у GitHub' };
        }
        if (data.snapshot) setSnapshot(data.snapshot);
        return { ok: true, result: data.result };
      } catch {
        return { ok: false, error: 'Помилка мережі при записі у GitHub' };
      }
    },
    [roomId]
  );

  const createTask = useCallback(
    async (input: {
      title: string;
      description?: string;
      priority?: KanbanTaskPriority;
      targetFiles?: string[];
      persona?: AiPersona;
    }) => {
      if (!roomId) return false;
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/tasks`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...input,
            createdBy: role === 'phone' ? 'phone' : 'pc',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorToast(data.error || 'Не вдалося додати задачу');
          return false;
        }
        if (data.snapshot) setSnapshot(data.snapshot);
        return true;
      } catch {
        setErrorToast('Помилка мережі при створенні задачі');
        return false;
      }
    },
    [roomId, role]
  );

  const updateTask = useCallback(
    async (
      taskId: string,
      patch: {
        title?: string;
        description?: string;
        status?: KanbanTaskStatus;
        priority?: KanbanTaskPriority;
        targetFiles?: string[];
        persona?: AiPersona;
      }
    ) => {
      if (!roomId) return false;
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(roomId)}/tasks/${encodeURIComponent(taskId)}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(patch),
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorToast(data.error || 'Не вдалося оновити задачу');
          return false;
        }
        if (data.snapshot) setSnapshot(data.snapshot);
        return true;
      } catch {
        setErrorToast('Помилка мережі при оновленні задачі');
        return false;
      }
    },
    [roomId]
  );

  const deleteTask = useCallback(
    async (taskId: string) => {
      if (!roomId) return false;
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(roomId)}/tasks/${encodeURIComponent(taskId)}`,
          { method: 'DELETE' }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorToast(data.error || 'Не вдалося видалити задачу');
          return false;
        }
        if (data.snapshot) setSnapshot(data.snapshot);
        return true;
      } catch {
        setErrorToast('Помилка мережі при видаленні задачі');
        return false;
      }
    },
    [roomId]
  );

  const runTaskWithAi = useCallback(
    async (
      taskId: string,
      opts?: { thinkingMode?: 'fast' | 'deep'; engineMode?: AiEngineMode }
    ) => {
      if (!roomId) return false;
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(roomId)}/tasks/${encodeURIComponent(taskId)}/run`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sourceDevice: role === 'phone' ? 'phone' : 'pc',
              thinkingMode: opts?.thinkingMode ?? 'fast',
              engineMode: opts?.engineMode ?? 'auto',
            }),
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorToast(data.error || 'Не вдалося виконати задачу з ШІ');
          return false;
        }
        if (data.snapshot) setSnapshot(data.snapshot);
        return true;
      } catch {
        setErrorToast('Помилка мережі при запуску задачі');
        return false;
      }
    },
    [roomId, role]
  );

  const runNextQueuedTask = useCallback(
    async (opts?: { thinkingMode?: 'fast' | 'deep'; engineMode?: AiEngineMode }) => {
      if (!roomId) return false;
      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/tasks/run-next`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sourceDevice: role === 'phone' ? 'phone' : 'pc',
            thinkingMode: opts?.thinkingMode ?? 'fast',
            engineMode: opts?.engineMode ?? 'auto',
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorToast(data.error || 'Не вдалося запустити задачу з черги');
          return false;
        }
        if (data.snapshot) setSnapshot(data.snapshot);
        return true;
      } catch {
        setErrorToast('Помилка мережі при запуску черги');
        return false;
      }
    },
    [roomId, role]
  );

  return {
    role,
    setRole,
    roomId,
    snapshot,
    connected,
    liveToolSteps,
    errorToast,
    clearError: () => setErrorToast(null),
    joinRoom,
    mountPcFolder,
    resetToSandbox,
    openFile,
    updateDraft,
    discardDraft,
    saveFile,
    approvePendingChange,
    rejectPendingChange,
    approveAllPendingChanges,
    rejectAllPendingChanges,
    createFile,
    deleteFile,
    revertChange,
    sendAiMessage,
    uploadChatAttachments,
    deleteChatAttachment,
    importArchiveAsProject,
    exportSessionMarkdown,
    addMemory,
    deleteMemory,
    clearMemories,
    sendFeedback,
    searchProject,
    togglePinMessage,
    runProjectAudit,
    startNewChat,
    selectChatSession,
    deleteChatSession,
    createProject,
    selectProject,
    deleteProject,
    searchGithubRepos,
    connectGithub,
    importGithubRepo,
    commitFileToGithub,
    createTask,
    updateTask,
    deleteTask,
    runTaskWithAi,
    runNextQueuedTask,
  };
}

