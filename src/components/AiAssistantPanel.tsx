import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AtSign,
  Bookmark,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  Download,
  FileArchive,
  FileCode2,
  FileDiff,
  FileText,
  History,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  Music,
  Paperclip,
  Plus,
  QrCode,
  Send,
  ShieldAlert,
  Slash,
  Smartphone,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
  Video,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AiEngineMode,
  AiPersona,
  ChatAttachmentSummary,
  ChatMessage,
  ChatSessionSummary,
  ConnectedDevice,
  PendingFileChange,
  ToolStepLog,
} from '../shared/types';
import { PROMPT_TEMPLATES } from '../utils/codeTools';
import { ChatAttachmentList, formatAttachmentSize } from './ChatAttachmentList';
import { ChatMarkdown } from './ChatMarkdown';

interface AiAssistantPanelProps {
  messages: ChatMessage[];
  chatSessions?: ChatSessionSummary[];
  activeChatSessionId?: string;
  aiBusy: boolean;
  liveToolSteps: ToolStepLog[];
  devices: ConnectedDevice[];
  activeFilePath: string | null;
  filePaths: string[];
  pendingChanges: PendingFileChange[];
  ollamaModels: string[];
  memoryCount: number;
  onSendMessage: (
    message: string,
    thinkingMode: 'fast' | 'deep',
    engineMode: AiEngineMode,
    persona: AiPersona,
    attachmentIds?: string[]
  ) => void;
  onUploadAttachments?: (files: File[]) => Promise<ChatAttachmentSummary[]>;
  onDeleteAttachment?: (attachmentId: string) => void | Promise<void>;
  onImportArchiveProject?: (attachmentId: string) => Promise<boolean> | void;
  onSendFeedback: (messageId: string, feedback: 'up' | 'down', correctionNote?: string) => void;
  onTogglePinMessage: (messageId: string) => void;
  onOpenFile: (path: string) => void;
  onApplyCodeToFile: (code: string) => void;
  onApproveAllPending: () => void;
  onRejectAllPending: () => void;
  onExportSession: () => Promise<{ filename: string; markdown: string } | null>;
  onOpenConnect: () => void;
  onOpenMemory: () => void;
  onOpenAudit: () => void;
  onStartNewChat: () => void;
  onSelectChatSession?: (sessionId: string) => void | Promise<boolean>;
  onDeleteChatSession?: (sessionId: string) => void | Promise<boolean>;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const PERSONA_OPTIONS: Array<{ id: AiPersona; label: string }> = [
  { id: 'genius', label: 'Універсал' },
  { id: 'architect', label: 'Архітектор' },
  { id: 'security', label: 'Безпека' },
  { id: 'refactor', label: 'Рефактор' },
  { id: 'tester', label: 'Тести' },
];

const SLASH_COMMANDS = [
  { cmd: '/review', desc: 'Код-ревʼю та перевірка OWASP Top 10' },
  { cmd: '/fix', desc: 'Знайти та виправити помилки у файлі' },
  { cmd: '/test', desc: 'Згенерувати модульні тести (node:test)' },
  { cmd: '/refactor', desc: 'Чиста архітектура, SOLID і суворий TS' },
  { cmd: '/arch', desc: 'Системний огляд та архітектура модулів' },
  { cmd: '/explain', desc: 'Пояснити призначення і логіку коду' },
];

function formatSessionTime(ts: number): string {
  try {
    const d = new Date(ts);
    const now = new Date();
    const isSameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    if (isSameDay) {
      return d.toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit' });
  } catch {
    return '';
  }
}

export const AiAssistantPanel: React.FC<AiAssistantPanelProps> = ({
  messages,
  chatSessions = [],
  activeChatSessionId,
  aiBusy,
  liveToolSteps,
  devices,
  activeFilePath,
  filePaths,
  pendingChanges,
  ollamaModels,
  memoryCount,
  onSendMessage,
  onUploadAttachments,
  onDeleteAttachment,
  onImportArchiveProject,
  onSendFeedback,
  onTogglePinMessage,
  onOpenFile,
  onApplyCodeToFile,
  onApproveAllPending,
  onRejectAllPending,
  onExportSession,
  onOpenConnect,
  onOpenMemory,
  onOpenAudit,
  onStartNewChat,
  onSelectChatSession,
  onDeleteChatSession,
}) => {
  const [input, setInput] = useState('');
  const [engineMode, setEngineMode] = useState<AiEngineMode>('auto');
  const [thinkingMode, setThinkingMode] = useState<'fast' | 'deep'>('fast');
  const [persona, setPersona] = useState<AiPersona>('genius');
  const [listening, setListening] = useState(false);
  const [correctingId, setCorrectingId] = useState<string | null>(null);
  const [correctionText, setCorrectionText] = useState('');
  const [forceSlashMenu, setForceSlashMenu] = useState(false);
  const [forceMentionMenu, setForceMentionMenu] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [onlyPinned, setOnlyPinned] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [showSessions, setShowSessions] = useState(false);
  const [sessionSearch, setSessionSearch] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachmentSummary[]>([]);
  const [uploadingAttachments, setUploadingAttachments] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragCounterRef = useRef(0);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    if (scrollRef.current && !onlyPinned) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, liveToolSteps, aiBusy, onlyPinned]);

  const pcCount = devices.filter((d) => d.role === 'pc' || d.role === 'pc-agent').length;
  const phoneCount = devices.filter((d) => d.role === 'phone').length;
  const pinnedCount = useMemo(() => messages.filter((m) => m.pinned).length, [messages]);
  const activeMessagesCount = useMemo(() => messages.filter((m) => !m.archived).length, [messages]);
  const visibleMessages = useMemo(
    () => (onlyPinned ? messages.filter((m) => m.pinned) : messages.filter((m) => !m.archived)),
    [messages, onlyPinned]
  );

  const filteredSessions = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    if (!q) return chatSessions;
    return chatSessions.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        s.preview.toLowerCase().includes(q) ||
        (s.projectName ?? '').toLowerCase().includes(q)
    );
  }, [chatSessions, sessionSearch]);

  const speechSupported =
    typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

  const activeSlashFilter = useMemo(() => {
    const trimmed = input.trimStart();
    if (trimmed.startsWith('/') && !trimmed.includes(' ')) {
      return trimmed.toLowerCase();
    }
    return null;
  }, [input]);

  const activeMentionFilter = useMemo(() => {
    const match = input.match(/(?:^|\s)@([^\s]*)$/);
    return match ? match[1].toLowerCase() : null;
  }, [input]);

  const showSlashMenu = forceSlashMenu || activeSlashFilter !== null;
  const showMentionMenu = !showSlashMenu && (forceMentionMenu || activeMentionFilter !== null);

  const filteredSlashCommands = useMemo(() => {
    if (!activeSlashFilter) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter((item) => item.cmd.startsWith(activeSlashFilter));
  }, [activeSlashFilter]);

  const filteredMentionFiles = useMemo(() => {
    const query = activeMentionFilter ?? '';
    return filePaths.filter((p) => p.toLowerCase().includes(query)).slice(0, 8);
  }, [filePaths, activeMentionFilter]);

  const toggleVoice = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) return;

    const rec = new Ctor();
    rec.lang = 'uk-UA';
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const handleSelectSlash = (cmd: string) => {
    setForceSlashMenu(false);
    setInput(`${cmd} `);
    textareaRef.current?.focus();
  };

  const handleSelectMention = (filePath: string) => {
    setForceMentionMenu(false);
    setInput((prev) => {
      if (/(?:^|\s)@([^\s]*)$/.test(prev)) {
        return prev.replace(/(^|\s)@([^\s]*)$/, `$1@${filePath} `);
      }
      return prev ? `${prev.trimEnd()} @${filePath} ` : `@${filePath} `;
    });
    textareaRef.current?.focus();
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const result = await onExportSession();
      if (result) {
        const blob = new Blob([result.markdown], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = result.filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
      }
    } finally {
      setExporting(false);
    }
  };

  const handleFilesAdded = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (!files.length || !onUploadAttachments) return;
    const remainingSlots = Math.max(0, 8 - pendingAttachments.length);
    if (remainingSlots === 0) return;

    setUploadingAttachments(true);
    try {
      const uploaded = await onUploadAttachments(files.slice(0, remainingSlots));
      if (uploaded.length > 0) {
        setPendingAttachments((prev) => [...prev, ...uploaded].slice(0, 8));
      }
    } finally {
      setUploadingAttachments(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRemovePendingAttachment = (attId: string) => {
    setPendingAttachments((prev) => prev.filter((item) => item.id !== attId));
    onDeleteAttachment?.(attId);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if ((!input.trim() && pendingAttachments.length === 0) || aiBusy || uploadingAttachments) return;
    setForceSlashMenu(false);
    setForceMentionMenu(false);
    setOnlyPinned(false);
    const attIds = pendingAttachments.map((a) => a.id);
    onSendMessage(input.trim(), thinkingMode, engineMode, persona, attIds);
    setInput('');
    setPendingAttachments([]);
  };

  const starterCards = [
    {
      title: 'Аудит безпеки',
      subtitle: 'OWASP Top 10 і перевірка коду',
      prompt: '/review',
      persona: 'security' as AiPersona,
    },
    {
      title: 'Написати тести',
      subtitle: activeFilePath ? `Для ${activeFilePath}` : 'Модульні тести node:test',
      prompt: '/test',
      persona: 'tester' as AiPersona,
    },
    {
      title: 'Архітектура',
      subtitle: 'Аналіз модулів та структури',
      prompt: '/arch',
      persona: 'architect' as AiPersona,
    },
    {
      title: 'Рефакторинг',
      subtitle: 'SOLID та суворий TypeScript',
      prompt: '/refactor',
      persona: 'refactor' as AiPersona,
    },
  ];

  const quickPrompts = activeFilePath
    ? [
        { label: '/review', text: '/review' },
        { label: '/test', text: '/test' },
        { label: 'Пояснити файл', text: `Поясни що робить файл @${activeFilePath}` },
        { label: 'Коментарі', text: `Додай зрозумілі JSDoc-коментарі у ${activeFilePath}` },
      ]
    : [
        { label: '/review', text: '/review' },
        { label: '/arch', text: '/arch' },
        { label: 'Створити утиліту', text: 'Створи файл src/utils/string.ts з функціями форматування тексту' },
      ];

  return (
    <section
      aria-label="ШІ-помічник для коду"
      onDragEnter={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          dragCounterRef.current += 1;
          setIsDraggingOver(true);
        }
      }}
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
        }
      }}
      onDragLeave={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
          if (dragCounterRef.current === 0) setIsDraggingOver(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragCounterRef.current = 0;
        setIsDraggingOver(false);
        if (e.dataTransfer?.files?.length) {
          void handleFilesAdded(e.dataTransfer.files);
        }
      }}
      className="relative flex flex-col h-full bg-[var(--kb-surface)] lg:border-l border-[var(--kb-border)]"
    >
      {isDraggingOver && (
        <div
          data-testid="chat-dropzone-overlay"
          className="absolute inset-2 z-40 rounded-2xl border-2 border-dashed border-[var(--kb-accent)] bg-[var(--kb-bg)]/90 backdrop-blur-xs flex flex-col items-center justify-center gap-2 p-6 text-center pointer-events-none"
        >
          <Upload className="w-8 h-8 text-[var(--kb-accent-text)]" />
          <p className="text-sm font-semibold text-[var(--kb-text)]">
            Відпустіть файли, щоб передати їх ШІ
          </p>
          <p className="text-xs text-[var(--kb-text-muted)]">
            Фото, відео, аудіо, документи, код або .zip / .tar.gz архіви
          </p>
        </div>
      )}
      {/* Panel Header */}
      <div className="px-3 py-2 border-b border-[var(--kb-border)] flex items-center justify-between gap-1.5 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <h2 className="text-[13px] sm:text-sm font-semibold text-[var(--kb-text)] whitespace-nowrap">Чат ШІ</h2>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowSessions(false);
              setOnlyPinned(false);
              onStartNewChat();
            }}
            aria-label="Новий чат"
            title="Створити новий чат (поточний зберігається в сесіях)"
            className="px-2 py-1 text-[11px] font-semibold bg-[var(--kb-accent)] text-[var(--kb-on-accent)] hover:bg-[var(--kb-accent-hover)] rounded-lg flex items-center gap-1 cursor-pointer min-h-[28px] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>Новий чат</span>
          </button>

          <button
            type="button"
            data-testid="chat-sessions-btn"
            onClick={() => setShowSessions((v) => !v)}
            aria-label="Попередні сесії чату"
            aria-expanded={showSessions}
            title="Попередні сесії спілкування з ШІ"
            className={`px-2 py-1 text-[11px] font-medium border rounded-lg flex items-center gap-1 cursor-pointer min-h-[28px] whitespace-nowrap transition-colors ${
              showSessions
                ? 'bg-[var(--kb-accent-soft)] border-[var(--kb-accent-border)] text-[var(--kb-accent-text)]'
                : 'bg-[var(--kb-elevated)] border-[var(--kb-border)] text-[var(--kb-text-body)] hover:opacity-90'
            }`}
          >
            <History className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden min-[420px]:inline">Сесії</span>
            {chatSessions.length > 0 && (
              <span className="px-1 py-0.2 rounded bg-[var(--kb-bg)]/80 text-[10px] font-mono leading-tight">
                {chatSessions.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowControls((v) => !v)}
            aria-label="Параметри ШІ"
            title="Налаштування ШІ"
            className={`w-7 h-7 text-xs font-medium border rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
              showControls
                ? 'bg-[var(--kb-accent-soft)] border-[var(--kb-accent-border)] text-[var(--kb-accent-text)]'
                : 'bg-[var(--kb-elevated)] border-[var(--kb-border)] text-[var(--kb-text-body)] hover:opacity-90'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onOpenAudit}
            aria-label="Аудит безпеки"
            title="Аудит безпеки"
            className="w-7 h-7 text-xs font-medium text-[var(--kb-text-body)] bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] rounded-lg flex items-center justify-center cursor-pointer"
          >
            <ShieldAlert className="w-3.5 h-3.5 text-[var(--kb-warning)]" />
          </button>

          <button
            type="button"
            onClick={handleExport}
            disabled={exporting}
            aria-label="Експортувати діалог"
            title="Експорт (.md)"
            className="w-7 h-7 text-xs font-medium text-[var(--kb-text-body)] bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] rounded-lg flex items-center justify-center cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setOnlyPinned((v) => !v)}
            aria-pressed={onlyPinned}
            aria-label="Закладки"
            title="Закладки"
            className={`h-7 px-1.5 text-[11px] font-medium rounded-lg border flex items-center gap-0.5 cursor-pointer transition-colors ${
              onlyPinned
                ? 'bg-[var(--kb-accent-soft)] border-[var(--kb-accent-border)] text-[var(--kb-accent-text)]'
                : 'bg-[var(--kb-elevated)] border-[var(--kb-border)] text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]'
            }`}
          >
            <Bookmark className="w-3 h-3 shrink-0" />
            {pinnedCount > 0 && <span>{pinnedCount}</span>}
          </button>
        </div>
      </div>

      {/* Collapsible Previous Chat Sessions Drawer */}
      {showSessions && (
        <div
          data-testid="chat-sessions-panel"
          className="border-b border-[var(--kb-border)] bg-[var(--kb-bg)]/95 flex flex-col max-h-72 animate-in slide-in-from-top-1 duration-150"
        >
          <div className="px-3 py-2 border-b border-[var(--kb-border-subtle)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--kb-text)]">
              <History className="w-3.5 h-3.5 text-[var(--kb-accent-text)] shrink-0" />
              <span>Попередні сесії ({chatSessions.length})</span>
            </div>
            <button
              type="button"
              onClick={() => setShowSessions(false)}
              aria-label="Закрити список сесій"
              className="p-1 rounded text-[var(--kb-text-muted)] hover:text-[var(--kb-text)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {chatSessions.length > 3 && (
            <div className="px-3 py-1.5 border-b border-[var(--kb-border-subtle)]">
              <input
                type="text"
                value={sessionSearch}
                onChange={(e) => setSessionSearch(e.target.value)}
                placeholder="Пошук сесій..."
                aria-label="Пошук сесій чату"
                className="w-full px-2.5 py-1 text-xs bg-[var(--kb-surface)] border border-[var(--kb-border)] focus:border-[var(--kb-accent)] rounded-md text-[var(--kb-text)] placeholder:text-[var(--kb-text-muted)] outline-none"
              />
            </div>
          )}

          <div className="overflow-y-auto divide-y divide-[var(--kb-border-subtle)]">
            {filteredSessions.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-[var(--kb-text-muted)]">
                Збережених сесій не знайдено.
              </div>
            ) : (
              filteredSessions.map((session) => {
                const isActive =
                  session.isActive || (Boolean(activeChatSessionId) && session.id === activeChatSessionId);
                return (
                  <div
                    key={session.id}
                    className={`flex items-center gap-1.5 px-3 py-2 transition-colors ${
                      isActive ? 'bg-[var(--kb-accent-soft)]/50' : 'hover:bg-[var(--kb-elevated)]/60'
                    }`}
                  >
                    <button
                      type="button"
                      data-testid={`chat-session-${session.id}`}
                      onClick={() => {
                        setShowSessions(false);
                        setOnlyPinned(false);
                        if (!isActive) {
                          onSelectChatSession?.(session.id);
                        }
                      }}
                      className="flex-1 min-w-0 text-left space-y-0.5 cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <MessageSquare
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isActive ? 'text-[var(--kb-accent-text)]' : 'text-[var(--kb-text-muted)]'
                          }`}
                        />
                        <span className="text-xs font-semibold text-[var(--kb-text)] truncate">
                          {session.title}
                        </span>
                        {isActive && (
                          <span className="px-1.5 py-0.5 rounded bg-[var(--kb-accent)] text-[var(--kb-on-accent)] text-[10px] font-semibold shrink-0">
                            Активна
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--kb-text-muted)] truncate pl-5">
                        {session.preview}
                      </p>
                      <div className="flex items-center gap-2 text-[10px] text-[var(--kb-text-muted)] pl-5">
                        <span>{formatSessionTime(session.updatedAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{session.messagesCount} повід.</span>
                        {session.projectName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono truncate">{session.projectName}</span>
                          </>
                        )}
                      </div>
                    </button>

                    {!isActive && chatSessions.length > 1 && onDeleteChatSession && (
                      <button
                        type="button"
                        data-testid={`delete-chat-session-${session.id}`}
                        onClick={() => onDeleteChatSession(session.id)}
                        aria-label={`Видалити сесію ${session.title}`}
                        title="Видалити сесію"
                        className="p-1.5 rounded-md text-[var(--kb-text-muted)] hover:text-[var(--kb-danger)] hover:bg-[var(--kb-danger-soft)] shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Optional Collapsible Controls Bar */}
      {showControls && (
        <div className="px-3 py-2 border-b border-[var(--kb-border)] bg-[var(--kb-bg)]/80 flex flex-col gap-2 animate-in slide-in-from-top-1 duration-150">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div
              role="group"
              aria-label="Вибір сервера ШІ"
              className="flex items-center p-0.5 bg-[var(--kb-bg)] border border-[var(--kb-border)] rounded-lg"
            >
              {(
                [
                  { id: 'auto', label: 'Хмара' },
                  { id: 'ollama', label: ollamaModels.length > 0 ? `Ollama (${ollamaModels.length})` : 'Ollama' },
                  { id: 'offline', label: 'Офлайн' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setEngineMode(opt.id)}
                  className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    engineMode === opt.id
                      ? 'bg-[var(--kb-elevated)] text-[var(--kb-text)]'
                      : 'text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div
              role="group"
              aria-label="Глибина мислення ШІ"
              className="flex items-center p-0.5 bg-[var(--kb-bg)] border border-[var(--kb-border)] rounded-lg"
            >
              <button
                type="button"
                onClick={() => setThinkingMode('fast')}
                className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  thinkingMode === 'fast'
                    ? 'bg-[var(--kb-elevated)] text-[var(--kb-text)]'
                    : 'text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]'
                }`}
              >
                Швидко
              </button>
              <button
                type="button"
                onClick={() => setThinkingMode('deep')}
                className={`px-2 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap flex items-center gap-1 cursor-pointer ${
                  thinkingMode === 'deep'
                    ? 'bg-[var(--kb-elevated)] text-[var(--kb-accent-text)]'
                    : 'text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                <span>Глибоко</span>
              </button>
            </div>
          </div>

          <div
            role="group"
            aria-label="Спеціалізація ШІ"
            className="flex items-center gap-1 flex-wrap"
          >
            {PERSONA_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPersona(opt.id)}
                className={`px-2 py-1 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  persona === opt.id
                    ? 'bg-[var(--kb-accent-soft)] border-[var(--kb-accent-border)] text-[var(--kb-text)]'
                    : 'bg-[var(--kb-bg)] border-[var(--kb-border)] text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {quickPrompts.map((item) => (
              <button
                key={item.label}
                type="button"
                disabled={aiBusy}
                onClick={() => onSendMessage(item.text, thinkingMode, engineMode, persona)}
                className="px-2.5 py-1 text-xs text-[var(--kb-text-body)] bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] rounded-md whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Batch Pending Changes Bar */}
      {pendingChanges.length > 0 && (
        <div
          data-testid="batch-pending-bar"
          className="px-3.5 py-2 border-b border-[var(--kb-accent-border)] bg-[var(--kb-accent-soft)] flex items-center justify-between gap-2 text-xs"
        >
          <button
            type="button"
            onClick={() => onOpenFile(pendingChanges[0].path)}
            className="flex items-center gap-1.5 text-[var(--kb-accent-text)] hover:underline font-medium min-w-0 truncate cursor-pointer"
          >
            <FileDiff className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {pendingChanges.length === 1
                ? `Diff: ${pendingChanges[0].path}`
                : `${pendingChanges.length} файлів у черзі Diff`}
            </span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onRejectAllPending}
              className="px-2 py-1 rounded bg-[var(--kb-surface)] hover:bg-[var(--kb-danger-soft)] border border-[var(--kb-danger-border)] text-[var(--kb-danger)] flex items-center gap-1 cursor-pointer"
              aria-label="Відхилити всі зміни"
            >
              <X className="w-3 h-3" />
              <span>Відхилити</span>
            </button>
            <button
              type="button"
              onClick={onApproveAllPending}
              className="px-2 py-1 rounded bg-[var(--kb-success-btn)] hover:bg-[var(--kb-success-btn-hover)] text-white flex items-center gap-1 cursor-pointer"
              aria-label="Застосувати всі зміни"
            >
              <Check className="w-3 h-3" />
              <span>Застосувати всі</span>
            </button>
          </div>
        </div>
      )}

      {/* Messages Stream */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4">
        {onlyPinned && visibleMessages.length === 0 ? (
          <div className="py-10 text-center space-y-2 text-xs text-[var(--kb-text-muted)]">
            <Bookmark className="w-6 h-6 mx-auto opacity-60" />
            <p>Закладок поки немає. Натисніть значок закладки біля корисної відповіді ШІ.</p>
          </div>
        ) : (
          visibleMessages.map((msg) => (
            <article
              key={msg.id}
              className={`flex flex-col gap-1.5 ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div className="text-[11px] text-[var(--kb-text-muted)] flex items-center gap-1.5 flex-wrap w-full justify-between">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span>{msg.role === 'user' ? 'Ви' : 'KodaBridge ШІ'}</span>
                  {msg.role === 'user' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{msg.sourceDevice === 'phone' ? 'З телефону' : 'З ПК'}</span>
                    </>
                  )}
                  {msg.role === 'assistant' && msg.providerLabel && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{msg.providerLabel}</span>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onTogglePinMessage(msg.id)}
                  aria-label={msg.pinned ? 'Прибрати із закладок' : 'Зберегти в закладки'}
                  title={msg.pinned ? 'У закладках' : 'Додати в закладки'}
                  className={`p-1 rounded cursor-pointer transition-colors ${
                    msg.pinned
                      ? 'text-[var(--kb-accent-text)]'
                      : 'text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]'
                  }`}
                >
                  <Bookmark className={`w-3.5 h-3.5 ${msg.pinned ? 'fill-current' : ''}`} />
                </button>
              </div>

              <div
                className={`max-w-[94%] min-w-0 rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-[var(--kb-accent)] text-[var(--kb-on-accent)]'
                    : msg.error
                    ? 'bg-[var(--kb-danger-soft)] border border-[var(--kb-danger-border)] text-[var(--kb-danger-text)]'
                    : 'w-full bg-[var(--kb-bg)] border border-[var(--kb-border)] text-[var(--kb-text-body)]'
                }`}
              >
                {msg.attachments && msg.attachments.length > 0 && (
                  <ChatAttachmentList
                    attachments={msg.attachments}
                    isUserMessage={msg.role === 'user'}
                    onImportArchiveProject={onImportArchiveProject}
                  />
                )}
                <ChatMarkdown
                  text={msg.text}
                  isUser={msg.role === 'user'}
                  activeFilePath={activeFilePath}
                  securityFindings={msg.securityFindings}
                  onApplyCodeToFile={onApplyCodeToFile}
                  onOpenFile={onOpenFile}
                />
              </div>

              {/* Learned memories during this turn */}
              {msg.learnedNotes && msg.learnedNotes.length > 0 && (
                <div className="max-w-[94%] px-2.5 py-1.5 rounded-lg bg-[var(--kb-accent-soft)] border border-[var(--kb-accent-border)] text-[11px] text-[var(--kb-accent-text)] flex items-center gap-1.5">
                  <Brain className="w-3.5 h-3.5 shrink-0" />
                  <span>Запамʼятано: {msg.learnedNotes[0]}</span>
                </div>
              )}

              {/* Tool execution steps */}
              {msg.toolSteps && msg.toolSteps.length > 0 && (
                <div className="w-full max-w-[94%] space-y-1 pt-0.5">
                  {msg.toolSteps.map((step) => (
                    <div
                      key={step.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--kb-bg)] border border-[var(--kb-border)] text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {step.status === 'done' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--kb-success)] shrink-0" />
                        ) : step.status === 'error' ? (
                          <XCircle className="w-3.5 h-3.5 text-[var(--kb-danger)] shrink-0" />
                        ) : (
                          <Wrench className="w-3.5 h-3.5 text-[var(--kb-accent-text)] shrink-0" />
                        )}
                        <span className="text-[var(--kb-text-body)] truncate">{step.summary}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {step.url && (
                          <a
                            href={step.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[var(--kb-accent-text)] hover:underline font-mono shrink-0"
                          >
                            URL
                          </a>
                        )}
                        {step.path && !step.path.includes(':') && (
                          <button
                            type="button"
                            onClick={() => onOpenFile(step.path!)}
                            className="text-[var(--kb-accent-text)] hover:underline font-mono shrink-0 cursor-pointer"
                          >
                            Відкрити
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Feedback & Continuous Learning buttons */}
              {msg.role === 'assistant' && msg.providerLabel !== 'KodaBridge' && !msg.error && (
                <div className="flex flex-col gap-1.5 pt-0.5 w-full max-w-[94%]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCorrectingId(null);
                        onSendFeedback(msg.id, 'up');
                      }}
                      aria-label="Корисна відповідь — запамʼятати підхід"
                      className={`px-2 py-1 rounded-md text-[11px] border flex items-center gap-1 cursor-pointer transition-colors ${
                        msg.feedback === 'up'
                          ? 'bg-[var(--kb-success-soft)] border-[var(--kb-success-border)] text-[var(--kb-success)]'
                          : 'bg-[var(--kb-bg)] border-[var(--kb-border)] text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]'
                      }`}
                    >
                      <ThumbsUp className="w-3 h-3" />
                      <span>Корисно</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setCorrectingId((prev) => (prev === msg.id ? null : msg.id));
                        setCorrectionText('');
                        onSendFeedback(msg.id, 'down');
                      }}
                      aria-label="Не підійшло — виправити ШІ"
                      className={`px-2 py-1 rounded-md text-[11px] border flex items-center gap-1 cursor-pointer transition-colors ${
                        msg.feedback === 'down'
                          ? 'bg-[var(--kb-warning-soft)] border-[var(--kb-warning-border)] text-[var(--kb-warning)]'
                          : 'bg-[var(--kb-bg)] border-[var(--kb-border)] text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]'
                      }`}
                    >
                      <ThumbsDown className="w-3 h-3" />
                      <span>Виправити</span>
                    </button>
                  </div>

                  {correctingId === msg.id && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!correctionText.trim()) return;
                        onSendFeedback(msg.id, 'down', correctionText.trim());
                        setCorrectingId(null);
                        setCorrectionText('');
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={correctionText}
                        onChange={(e) => setCorrectionText(e.target.value)}
                        placeholder="Як краще робити наступного разу?"
                        className="flex-1 px-2.5 py-1 text-xs bg-[var(--kb-bg)] border border-[var(--kb-border)] focus:border-[var(--kb-accent)] rounded-md text-[var(--kb-text)] outline-none"
                      />
                      <button
                        type="submit"
                        className="px-2.5 py-1 text-xs font-semibold bg-[var(--kb-accent)] text-[var(--kb-on-accent)] rounded-md cursor-pointer"
                      >
                        Навчити
                      </button>
                    </form>
                  )}
                </div>
              )}
            </article>
          ))
        )}

        {/* Starter Suggestion Grid */}
        {!onlyPinned && activeMessagesCount <= 1 && !aiBusy && (
          <div className="grid grid-cols-2 gap-2 pt-1" data-testid="starter-cards">
            {starterCards.map((card) => (
              <button
                key={card.title}
                type="button"
                onClick={() => {
                  setPersona(card.persona);
                  onSendMessage(card.prompt, thinkingMode, engineMode, card.persona);
                }}
                className="text-left p-3 rounded-xl bg-[var(--kb-bg)] hover:bg-[var(--kb-elevated)] border border-[var(--kb-border)] transition-colors cursor-pointer space-y-1"
              >
                <div className="text-xs font-semibold text-[var(--kb-text)] flex items-center gap-1.5">
                  {card.persona === 'security' && <ShieldAlert className="w-3.5 h-3.5 text-[var(--kb-warning)]" />}
                  <span>{card.title}</span>
                </div>
                <p className="text-[11px] text-[var(--kb-text-muted)] line-clamp-2">{card.subtitle}</p>
              </button>
            ))}
          </div>
        )}

        {/* Live AI Progress */}
        {aiBusy && (
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs text-[var(--kb-text-muted)]">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--kb-accent-text)]" />
              <span>ШІ аналізує код та працює з файлами...</span>
            </div>
            {liveToolSteps.map((step) => (
              <div
                key={step.id}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--kb-bg)] border border-[var(--kb-border)] text-xs text-[var(--kb-text-body)]"
              >
                {step.status === 'running' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--kb-accent-text)] shrink-0" />
                ) : step.status === 'done' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[var(--kb-success)] shrink-0" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 text-[var(--kb-danger)] shrink-0" />
                )}
                <span className="truncate">{step.summary}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Prompt Composer with / Slash, @ File & Templates Library */}
      <div className="relative border-t border-[var(--kb-border)] bg-[var(--kb-bg)]">
        {showTemplates && (
          <div
            data-testid="prompt-templates-popover"
            className="absolute bottom-full left-3 right-3 mb-2 rounded-xl border border-[var(--kb-border)] bg-[var(--kb-surface)] shadow-2xl overflow-hidden z-30"
          >
            <div className="px-3 py-1.5 text-[11px] font-semibold text-[var(--kb-text-muted)] border-b border-[var(--kb-border)] flex items-center justify-between">
              <span>Структуровані шаблони запитів</span>
              <button
                type="button"
                onClick={() => setShowTemplates(false)}
                className="text-[var(--kb-text-muted)] hover:text-[var(--kb-text)] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="divide-y divide-[var(--kb-border-subtle)] max-h-52 overflow-y-auto">
              {PROMPT_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setPersona(tpl.persona);
                    setInput(tpl.buildPrompt(activeFilePath));
                    setShowTemplates(false);
                    textareaRef.current?.focus();
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-[var(--kb-elevated)] cursor-pointer space-y-0.5"
                >
                  <div className="text-xs font-semibold text-[var(--kb-text)]">{tpl.title}</div>
                  <div className="text-[11px] text-[var(--kb-text-muted)] truncate">
                    {tpl.buildPrompt(activeFilePath)}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {showSlashMenu && filteredSlashCommands.length > 0 && (
          <div
            role="listbox"
            aria-label="Швидкі команди ШІ"
            className="absolute bottom-full left-3 right-3 mb-2 rounded-xl border border-[var(--kb-border)] bg-[var(--kb-surface)] shadow-2xl overflow-hidden z-30"
          >
            <div className="px-3 py-1.5 text-[11px] font-semibold text-[var(--kb-text-muted)] border-b border-[var(--kb-border)]">
              Команди (/)
            </div>
            <div className="max-h-48 overflow-y-auto divide-y divide-[var(--kb-border-subtle)]">
              {filteredSlashCommands.map((item) => (
                <button
                  key={item.cmd}
                  type="button"
                  onClick={() => handleSelectSlash(item.cmd)}
                  className="w-full px-3 py-2 text-left hover:bg-[var(--kb-elevated)] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="font-mono text-xs font-semibold text-[var(--kb-accent-text)]">{item.cmd}</span>
                  <span className="text-xs text-[var(--kb-text-body)] truncate">{item.desc}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {showMentionMenu && filteredMentionFiles.length > 0 && (
          <div
            role="listbox"
            aria-label="Прикріпити файл через @"
            className="absolute bottom-full left-3 right-3 mb-2 rounded-xl border border-[var(--kb-border)] bg-[var(--kb-surface)] shadow-2xl overflow-hidden z-30"
          >
            <div className="px-3 py-1.5 text-[11px] font-semibold text-[var(--kb-text-muted)] border-b border-[var(--kb-border)]">
              Прикріпити файл у контекст (@)
            </div>
            <div className="max-h-48 overflow-y-auto divide-y divide-[var(--kb-border-subtle)]">
              {filteredMentionFiles.map((filePath) => (
                <button
                  key={filePath}
                  type="button"
                  onClick={() => handleSelectMention(filePath)}
                  className="w-full px-3 py-2 text-left hover:bg-[var(--kb-elevated)] font-mono text-xs text-[var(--kb-text-body)] truncate cursor-pointer"
                >
                  {filePath}
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-3 space-y-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            data-testid="chat-file-input"
            aria-label="Завантажити фото, відео, файли або архіви"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                void handleFilesAdded(e.target.files);
              }
            }}
          />

          {(pendingAttachments.length > 0 || uploadingAttachments) && (
            <div
              data-testid="pending-attachments-bar"
              className="flex items-center gap-1.5 flex-wrap pb-1"
            >
              {pendingAttachments.map((att) => {
                const Icon =
                  att.kind === 'image'
                    ? ImageIcon
                    : att.kind === 'video'
                    ? Video
                    : att.kind === 'audio'
                    ? Music
                    : att.kind === 'archive'
                    ? FileArchive
                    : att.kind === 'code'
                    ? FileCode2
                    : FileText;
                return (
                  <div
                    key={att.id}
                    data-testid={`pending-attachment-${att.id}`}
                    className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[var(--kb-surface)] border border-[var(--kb-border)] text-xs max-w-[230px]"
                  >
                    {att.kind === 'image' && att.mimeType !== 'image/svg+xml' && att.previewUrl ? (
                      <img
                        src={att.previewUrl}
                        alt={att.name}
                        className="w-5 h-5 rounded object-cover shrink-0"
                      />
                    ) : (
                      <Icon className="w-3.5 h-3.5 text-[var(--kb-accent-text)] shrink-0" />
                    )}
                    <span className="truncate font-medium text-[var(--kb-text)]">{att.name}</span>
                    <span className="text-[10px] text-[var(--kb-text-muted)] shrink-0">
                      {att.kind === 'archive' && att.archiveFileCount !== undefined
                        ? `${att.archiveFileCount} ф.`
                        : formatAttachmentSize(att.size)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemovePendingAttachment(att.id)}
                      aria-label={`Видалити вкладення ${att.name}`}
                      className="p-0.5 rounded text-[var(--kb-text-muted)] hover:text-[var(--kb-danger)] cursor-pointer shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}

              {uploadingAttachments && (
                <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-[var(--kb-surface)] border border-[var(--kb-accent-border)] text-xs text-[var(--kb-accent-text)]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Завантаження...</span>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-1.5 min-w-0">
            <div className="flex items-center gap-1 flex-wrap">
              <button
                type="button"
                data-testid="attach-files-btn"
                disabled={uploadingAttachments}
                onClick={() => fileInputRef.current?.click()}
                title="Додати фото, відео, аудіо, документи, код або архіви (.zip/.tar.gz)"
                aria-label="Прикріпити фото, відео, файл або архів"
                className="px-2 py-1 text-xs font-medium text-[var(--kb-accent-text)] bg-[var(--kb-accent-soft)] hover:opacity-90 border border-[var(--kb-accent-border)] rounded-md flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <Paperclip className="w-3 h-3" />
                <span>Додати</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setForceMentionMenu((v) => !v);
                  setForceSlashMenu(false);
                  setShowTemplates(false);
                }}
                className="px-2 py-1 text-xs text-[var(--kb-text-body)] bg-[var(--kb-surface)] hover:bg-[var(--kb-elevated)] border border-[var(--kb-border)] rounded-md flex items-center gap-1 cursor-pointer"
              >
                <AtSign className="w-3 h-3 text-[var(--kb-accent-text)]" />
                <span>Файл</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setForceSlashMenu((v) => !v);
                  setForceMentionMenu(false);
                  setShowTemplates(false);
                }}
                className="px-2 py-1 text-xs text-[var(--kb-text-body)] bg-[var(--kb-surface)] hover:bg-[var(--kb-elevated)] border border-[var(--kb-border)] rounded-md flex items-center gap-1 cursor-pointer"
              >
                <Slash className="w-3 h-3 text-[var(--kb-accent-text)]" />
                <span>Команда</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowTemplates((v) => !v);
                  setForceSlashMenu(false);
                  setForceMentionMenu(false);
                }}
                data-testid="prompt-templates-btn"
                className="px-2 py-1 text-xs text-[var(--kb-text-body)] bg-[var(--kb-surface)] hover:bg-[var(--kb-elevated)] border border-[var(--kb-border)] rounded-md flex items-center gap-1 cursor-pointer"
              >
                <BookOpen className="w-3 h-3 text-[var(--kb-accent-text)]" />
                <span>Шаблони</span>
              </button>
            </div>
            {activeFilePath && (
              <span className="hidden sm:inline text-[11px] font-mono text-[var(--kb-text-muted)] truncate max-w-[100px]">
                {activeFilePath}
              </span>
            )}
          </div>

          <label htmlFor="ai-prompt-input" className="sr-only">
            Команда для ШІ-помічника
          </label>
          <div className="flex items-end gap-2">
            <textarea
              ref={textareaRef}
              id="ai-prompt-input"
              rows={2}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setForceSlashMenu(false);
                setForceMentionMenu(false);
              }}
              onPaste={(e) => {
                if (e.clipboardData?.files?.length) {
                  e.preventDefault();
                  void handleFilesAdded(e.clipboardData.files);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit(e);
                }
              }}
              placeholder="Напишіть команду, перетягніть фото/відео/архів, або /review..."
              className="flex-1 px-3 py-2 text-sm bg-[var(--kb-surface)] border border-[var(--kb-border)] focus:border-[var(--kb-accent)] rounded-lg text-[var(--kb-text)] placeholder:text-[var(--kb-text-muted)] outline-none resize-none"
            />

            <div className="flex flex-col gap-1.5 shrink-0">
              {speechSupported && (
                <button
                  type="button"
                  onClick={toggleVoice}
                  aria-label={listening ? 'Зупинити голосовий ввід' : 'Голосовий ввід'}
                  className={`p-2 rounded-lg border transition-colors cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center ${
                    listening
                      ? 'bg-[var(--kb-danger-soft)] border-[var(--kb-danger-border)] text-[var(--kb-danger)]'
                      : 'bg-[var(--kb-elevated)] border-[var(--kb-border)] text-[var(--kb-text-body)] hover:text-[var(--kb-text)]'
                  }`}
                >
                  {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </button>
              )}

              <button
                type="submit"
                disabled={
                  aiBusy ||
                  uploadingAttachments ||
                  (!input.trim() && pendingAttachments.length === 0)
                }
                aria-label="Надіслати команду ШІ"
                className="p-2 bg-[var(--kb-accent)] hover:bg-[var(--kb-accent-hover)] disabled:opacity-40 text-[var(--kb-on-accent)] rounded-lg transition-colors cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </form>
      </div>
    </section>
  );
};
