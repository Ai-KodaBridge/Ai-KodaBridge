export type DeviceRole = 'pc' | 'phone' | 'pc-agent';

export type WorkspaceSource = 'sandbox' | 'pc-browser' | 'pc-agent' | 'github';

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

export type AiToolName =
  | 'list_files'
  | 'read_file'
  | 'edit_file'
  | 'create_file'
  | 'delete_file'
  | 'search_in_files'
  | 'web_search'
  | 'browse_url'
  | 'github_search'
  | 'github_read'
  | 'github_write';

export interface ToolStepLog {
  id: string;
  name: AiToolName;
  path?: string;
  query?: string;
  url?: string;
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

export type AttachmentKind = 'image' | 'video' | 'audio' | 'archive' | 'code' | 'document' | 'file';

export interface ArchiveEntrySummary {
  path: string;
  size: number;
}

export interface ChatAttachmentSummary {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: AttachmentKind;
  previewUrl?: string;
  archiveEntries?: ArchiveEntrySummary[];
  archiveFileCount?: number;
  textPreview?: string;
}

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
  attachments?: ChatAttachmentSummary[];
  feedback?: 'up' | 'down';
  pinned?: boolean;
  archived?: boolean;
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

export interface ProjectSummary {
  id: string;
  name: string;
  source: WorkspaceSource;
  fileCount: number;
  filePaths: string[];
  pendingCount?: number;
  taskCount?: number;
  githubRepo?: string;
  githubBranch?: string;
}

export type KanbanTaskStatus = 'todo' | 'in_progress' | 'review' | 'done';

export type KanbanTaskPriority = 'low' | 'medium' | 'high';

export interface KanbanTask {
  id: string;
  title: string;
  description?: string;
  status: KanbanTaskStatus;
  priority: KanbanTaskPriority;
  targetFiles?: string[];
  persona?: AiPersona;
  createdBy: DeviceRole;
  createdAt: number;
  updatedAt: number;
  aiSummary?: string;
  editedPaths?: string[];
  linkedMessageId?: string;
  error?: string;
}

export interface RoomSnapshot {
  roomId: string;
  activeProjectId: string;
  projects: ProjectSummary[];
  workspaceSource: WorkspaceSource;
  workspaceName: string;
  filePaths: string[];
  activeFilePath: string | null;
  activeFileContent: string;
  activeFileSavedContent: string;
  activeFileDirty: boolean;
  devices: ConnectedDevice[];
  messages: ChatMessage[];
  activeChatSessionId: string;
  chatSessions: ChatSessionSummary[];
  changes: FileChangeRecord[];
  pendingChanges: PendingFileChange[];
  tasks: KanbanTask[];
  memories: MemoryItem[];
  aiBusy: boolean;
  ollamaModels: string[];
  githubConnected: boolean;
  githubHasToken: boolean;
  githubRepo?: string;
  githubBranch?: string;
}

export interface WebSearchResult {
  title: string;
  snippet: string;
  url?: string;
  source?: string;
}

export interface WebBrowseLink {
  text: string;
  url: string;
}

export interface WebBrowseResult {
  url: string;
  title: string;
  contentType?: string;
  textContent: string;
  links: WebBrowseLink[];
  fetchedAt?: number;
}

export interface GithubRepoSummary {
  fullName: string;
  description: string;
  stars: number;
  language: string | null;
  defaultBranch: string;
  url: string;
  isPrivate?: boolean;
}

export interface CustomSkill {
  id: string;
  title: string;
  description: string;
  systemPromptAddition: string;
  enabled: boolean;
}

export interface ChatSessionRecord {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  projectName?: string;
}

export interface ChatSessionSummary {
  id: string;
  title: string;
  preview: string;
  createdAt: number;
  updatedAt: number;
  messagesCount: number;
  projectName?: string;
  isActive: boolean;
}
