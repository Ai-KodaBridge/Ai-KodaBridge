export type DeviceRole = 'pc' | 'phone' | 'pc-agent';

export type WorkspaceSource = 'sandbox' | 'pc-browser' | 'pc-agent';

export interface FileTreeNode {
  name: string;
  path: string;
  type: 'file' | 'folder';
  children?: FileTreeNode[];
}

export interface DiffLine {
  type: 'context' | 'added' | 'removed';
  oldLine: number | null;
  newLine: number | null;
  content: string;
}

export interface FileChangeRecord {
  id: string;
  path: string;
  action: 'edit' | 'create' | 'delete';
  summary: string;
  author: 'ai' | 'pc' | 'phone';
  timestamp: number;
  beforeContent: string;
  afterContent: string;
  reverted?: boolean;
}

export interface PendingFileChange {
  id: string;
  path: string;
  action: 'edit' | 'create' | 'delete';
  summary: string;
  author: 'ai' | 'pc' | 'phone';
  timestamp: number;
  beforeContent: string;
  afterContent: string;
}

export interface ToolStepLog {
  id: string;
  name: 'list_files' | 'read_file' | 'edit_file' | 'create_file' | 'delete_file' | 'search_in_files';
  path?: string;
  query?: string;
  status: 'running' | 'done' | 'error';
  summary: string;
}

export type AiEngineMode = 'auto' | 'ollama' | 'offline';

export type AiPersona = 'genius' | 'architect' | 'security' | 'refactor' | 'tester';

export interface SecurityFinding {
  path: string;
  line: number;
  severity: 'high' | 'medium' | 'low';
  category: string;
  message: string;
  suggestion: string;
}

export type MemoryCategory = 'preference' | 'fact' | 'pattern' | 'correction';

export interface MemoryItem {
  id: string;
  category: MemoryCategory;
  content: string;
  keywords: string[];
  source: 'auto' | 'manual' | 'feedback';
  score: number;
  uses: number;
  createdAt: number;
  updatedAt: number;
}

export type ThemeId = 'obsidian' | 'light' | 'midnight' | 'emerald' | 'cyberpunk' | 'solarized';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sourceDevice: DeviceRole;
  timestamp: number;
  providerLabel?: string;
  persona?: AiPersona;
  toolSteps?: ToolStepLog[];
  editedPaths?: string[];
  learnedNotes?: string[];
  securityFindings?: SecurityFinding[];
  feedback?: 'up' | 'down';
  pinned?: boolean;
  error?: string;
}

export interface ConnectedDevice {
  clientId: string;
  role: DeviceRole;
  label: string;
  connectedAt: number;
}

export interface SearchMatch {
  path: string;
  line: number;
  preview: string;
}

export interface RoomSnapshot {
  roomId: string;
  workspaceSource: WorkspaceSource;
  workspaceName: string;
  filePaths: string[];
  activeFilePath: string | null;
  activeFileContent: string;
  activeFileSavedContent: string;
  activeFileDirty: boolean;
  devices: ConnectedDevice[];
  messages: ChatMessage[];
  changes: FileChangeRecord[];
  pendingChanges: PendingFileChange[];
  memories: MemoryItem[];
  aiBusy: boolean;
  ollamaModels: string[];
}

export interface CustomSkill {
  id: string;
  title: string;
  description: string;
  systemPromptAddition: string;
  enabled: boolean;
}

export interface ChatSessionHistory {
  id: string;
  title: string;
  updatedAt: number;
  messagesCount: number;
}

