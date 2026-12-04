import { useCallback, useEffect, useMemo, useState } from 'react';
import { Brain, Code2, FolderGit2, FolderTree, Globe, History, Kanban, Link2, Menu, MessageSquareCode, Palette, Play, Shield, Wrench, X } from 'lucide-react';
import { AiAssistantPanel } from './components/AiAssistantPanel';
import { AuditModal } from './components/AuditModal';
import { ChangeHistoryView } from './components/ChangeHistoryView';
import { CodeEditorPanel } from './components/CodeEditorPanel';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { FileTreeSidebar } from './components/FileTreeSidebar';
import { GitHubModal } from './components/GitHubModal';
import { KanbanBoardView } from './components/KanbanBoardView';
import { MemoryView } from './components/MemoryView';
import { OfflineIndicator } from './components/PWAInstallButton';
import { PairingModal } from './components/PairingModal';
import { ProjectPreviewRunner } from './components/ProjectPreviewRunner';
import { SkillsManagerView } from './components/SkillsManagerView';
import { TopBar } from './components/TopBar';
import { WebSearchView } from './components/WebSearchView';
import { useRoomSocket } from './hooks/useRoomSocket';
import type { SecurityFinding, ThemeId } from './shared/types';
import { THEMES, applyThemeToDocument, resolveInitialTheme } from './utils/themeConfig';

export type DesktopSection = 'workbench' | 'chat' | 'tasks' | 'memory' | 'skills' | 'websearch' | 'preview' | 'changes';
type MobileTab = 'chat' | 'tasks' | 'files' | 'code' | 'memory' | 'skills' | 'websearch' | 'preview' | 'changes' | 'connect';

const SECTION_STORAGE_KEY = 'kodabridge_desktop_section';
const MOBILE_TAB_STORAGE_KEY = 'kodabridge_mobile_tab';

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = () => setIsDesktop(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isDesktop;
}

function resolveInitialSection(): DesktopSection {
  if (typeof window === 'undefined') return 'workbench';
  const param = new URLSearchParams(window.location.search).get('tab');
  if (param === 'tasks') return 'tasks';
  if (param === 'memory') return 'memory';
  if (param === 'skills') return 'skills';
  if (param === 'websearch') return 'websearch';
  if (param === 'preview') return 'preview';
  if (param === 'chat') return 'chat';
  if (param === 'changes') return 'changes';
  const saved = localStorage.getItem(SECTION_STORAGE_KEY);
  if (
    saved === 'workbench' ||
    saved === 'chat' ||
    saved === 'tasks' ||
    saved === 'memory' ||
    saved === 'skills' ||
    saved === 'websearch' ||
    saved === 'preview' ||
    saved === 'changes'
  ) {
    return saved;
  }
  return 'workbench';
}

function resolveInitialMobileTab(): MobileTab {
  if (typeof window === 'undefined') return 'chat';
  const param = new URLSearchParams(window.location.search).get('tab');
  if (param === 'tasks') return 'tasks';
  if (param === 'memory') return 'memory';
  if (param === 'skills') return 'skills';
  if (param === 'websearch') return 'websearch';
  if (param === 'preview') return 'preview';
  if (param === 'files') return 'files';
  if (param === 'code') return 'code';
  if (param === 'changes') return 'changes';
  if (param === 'connect') return 'connect';
  const saved = localStorage.getItem(MOBILE_TAB_STORAGE_KEY);
  if (
    saved === 'chat' ||
    saved === 'tasks' ||
    saved === 'files' ||
    saved === 'code' ||
    saved === 'memory' ||
    saved === 'skills' ||
    saved === 'websearch' ||
    saved === 'preview' ||
    saved === 'changes' ||
    saved === 'connect'
  ) {
    return saved;
  }
  return 'chat';
}

export default function App() {
  const isDesktop = useIsDesktop();
  const {
    role,
    setRole,
    roomId,
    snapshot,
    connected,
    liveToolSteps,
    errorToast,
    clearError,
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
  } = useRoomSocket();

  const [desktopSection, setDesktopSection] = useState<DesktopSection>(resolveInitialSection);
  const [mobileTab, setMobileTab] = useState<MobileTab>(resolveInitialMobileTab);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [githubModalOpen, setGithubModalOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [activeTheme, setActiveTheme] = useState<ThemeId>(resolveInitialTheme);

  useEffect(() => {
    applyThemeToDocument(activeTheme);
  }, [activeTheme]);

  useEffect(() => {
    try {
      localStorage.setItem(SECTION_STORAGE_KEY, desktopSection);
    } catch {
      // ignore
    }
  }, [desktopSection]);

  useEffect(() => {
    try {
      localStorage.setItem(MOBILE_TAB_STORAGE_KEY, mobileTab);
    } catch {
      // ignore
    }
  }, [mobileTab]);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const devices = snapshot?.devices ?? [];
  const memories = snapshot?.memories ?? [];
  const tasks = snapshot?.tasks ?? [];
  const openTaskCount = useMemo(() => tasks.filter((t) => t.status !== 'done').length, [tasks]);
  const pendingChanges = snapshot?.pendingChanges ?? [];
  const pcConnected = devices.some((d) => d.role === 'pc' || d.role === 'pc-agent');
  const phoneConnected = devices.some((d) => d.role === 'phone');

  const pendingChangeForActiveFile = useMemo(() => {
    if (!snapshot?.activeFilePath || !pendingChanges.length) return undefined;
    return pendingChanges.find((c) => c.path === snapshot.activeFilePath);
  }, [snapshot?.activeFilePath, pendingChanges]);

  const latestChangeForActiveFile = useMemo(() => {
    if (!snapshot?.activeFilePath || !snapshot.changes.length) return undefined;
    return snapshot.changes.find((c) => c.path === snapshot.activeFilePath && !c.reverted);
  }, [snapshot?.activeFilePath, snapshot?.changes]);

  const handleOpenFile = (path: string, projectId?: string) => {
    openFile(path, projectId);
    setDesktopSection('workbench');
    setMobileTab('code');
  };

  const handleApplyCodeFromChat = (code: string) => {
    if (!snapshot?.activeFilePath) return;
    updateDraft(snapshot.activeFilePath, code);
    setDesktopSection('workbench');
    setMobileTab('code');
  };

  const handleInsertSnippet = (snippetCode: string) => {
    if (!snapshot?.activeFilePath) return;
    const current = snapshot.activeFileContent ?? '';
    const separator = current.length === 0 || current.endsWith('\n') ? '' : '\n\n';
    updateDraft(snapshot.activeFilePath, `${current}${separator}${snippetCode}`);
    setDesktopSection('workbench');
    setMobileTab('code');
  };

  const handleExportDownload = useCallback(async () => {
    const result = await exportSessionMarkdown();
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
  }, [exportSessionMarkdown]);

  const handleFixAuditFinding = (finding: SecurityFinding) => {
    setDesktopSection('workbench');
    setMobileTab('chat');
    sendAiMessage(
      `Виправ у @${finding.path} (рядок ${finding.line}) проблему «${finding.category}»: ${finding.message}. ${finding.suggestion}`,
      'deep',
      'auto',
      'security'
    );
  };

  return (
    <div className="h-dvh w-full flex flex-col bg-[var(--kb-bg)] text-[var(--kb-text-body)] overflow-hidden">
      <TopBar
        activeSection={desktopSection}
        onSelectSection={setDesktopSection}
        onOpenConnectModal={() => {
          if (!isDesktop) {
            setMobileTab('connect');
          } else {
            setConnectModalOpen(true);
          }
        }}
        onOpenGithubModal={() => setGithubModalOpen(true)}
        onOpenCommandPalette={() => setPaletteOpen(true)}
        activeTheme={activeTheme}
        onSelectTheme={setActiveTheme}
        roomId={roomId}
        connected={connected}
        pcConnected={pcConnected}
        phoneConnected={phoneConnected}
        githubConnected={snapshot?.githubConnected ?? false}
        memoryCount={memories.length}
        openTaskCount={openTaskCount}
      />

      {errorToast && (
        <div
          role="alert"
          className="px-4 py-2.5 bg-[var(--kb-danger-soft)] border-b border-[var(--kb-danger-border)] text-xs text-[var(--kb-danger-text)] flex items-center justify-between gap-3 shrink-0"
        >
          <span>{errorToast}</span>
          <button
            type="button"
            onClick={clearError}
            aria-label="Закрити повідомлення про помилку"
            className="p-1 hover:opacity-80 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {isDesktop ? (
        <main className="flex flex-1 min-h-0 overflow-hidden">
          {desktopSection === 'changes' ? (
            <ChangeHistoryView
              changes={snapshot?.changes ?? []}
              onOpenFile={handleOpenFile}
              onRevertChange={revertChange}
            />
          ) : desktopSection === 'tasks' ? (
            <KanbanBoardView
              projectName={snapshot?.workspaceName ?? 'Проєкт'}
              projects={snapshot?.projects ?? []}
              activeProjectId={snapshot?.activeProjectId}
              tasks={tasks}
              filePaths={snapshot?.filePaths ?? []}
              pendingChanges={pendingChanges}
              aiBusy={snapshot?.aiBusy ?? false}
              onSelectProject={selectProject}
              onCreateTask={createTask}
              onUpdateTask={updateTask}
              onDeleteTask={deleteTask}
              onRunTaskWithAi={runTaskWithAi}
              onRunNextTask={runNextQueuedTask}
              onOpenFile={handleOpenFile}
              onOpenChat={() => setDesktopSection('chat')}
            />
          ) : desktopSection === 'memory' ? (
            <MemoryView
              memories={memories}
              onAddMemory={addMemory}
              onDeleteMemory={deleteMemory}
              onClearMemories={clearMemories}
            />
          ) : desktopSection === 'skills' ? (
            <SkillsManagerView />
          ) : desktopSection === 'websearch' ? (
            <WebSearchView
              onSendMessage={(q, mode) => {
                setDesktopSection('workbench');
                sendAiMessage(q, mode);
              }}
              aiBusy={snapshot?.aiBusy ?? false}
            />
          ) : desktopSection === 'preview' ? (
            <ProjectPreviewRunner
              filePaths={snapshot?.filePaths ?? []}
              activeFilePath={snapshot?.activeFilePath ?? null}
              activeFileContent={snapshot?.activeFileContent ?? ''}
            />
          ) : desktopSection === 'chat' ? (
            <div className="w-full h-full">
              <AiAssistantPanel
                messages={snapshot?.messages ?? []}
                chatSessions={snapshot?.chatSessions ?? []}
                activeChatSessionId={snapshot?.activeChatSessionId}
                aiBusy={snapshot?.aiBusy ?? false}
                liveToolSteps={liveToolSteps}
                devices={devices}
                activeFilePath={snapshot?.activeFilePath ?? null}
                filePaths={snapshot?.filePaths ?? []}
                pendingChanges={pendingChanges}
                ollamaModels={snapshot?.ollamaModels ?? []}
                memoryCount={memories.length}
                onSendMessage={sendAiMessage}
                onUploadAttachments={uploadChatAttachments}
                onDeleteAttachment={deleteChatAttachment}
                onImportArchiveProject={async (attId) => {
                  const ok = await importArchiveAsProject(attId);
                  if (ok) setDesktopSection('workbench');
                  return ok;
                }}
                onSendFeedback={sendFeedback}
                onTogglePinMessage={togglePinMessage}
                onOpenFile={handleOpenFile}
                onApplyCodeToFile={handleApplyCodeFromChat}
                onApproveAllPending={approveAllPendingChanges}
                onRejectAllPending={rejectAllPendingChanges}
                onExportSession={exportSessionMarkdown}
                onOpenConnect={() => setConnectModalOpen(true)}
                onOpenMemory={() => setDesktopSection('memory')}
                onOpenAudit={() => setAuditOpen(true)}
                onStartNewChat={startNewChat}
                onSelectChatSession={selectChatSession}
                onDeleteChatSession={deleteChatSession}
              />
            </div>
          ) : (
            <>
              <div className="w-[270px] shrink-0 h-full">
                <FileTreeSidebar
                  workspaceName={snapshot?.workspaceName ?? 'Завантаження...'}
                  workspaceSource={snapshot?.workspaceSource ?? 'sandbox'}
                  projects={snapshot?.projects ?? []}
                  activeProjectId={snapshot?.activeProjectId}
                  filePaths={snapshot?.filePaths ?? []}
                  pendingChanges={pendingChanges}
                  activeFilePath={snapshot?.activeFilePath ?? null}
                  onSelectFile={handleOpenFile}
                  onCreateFile={(path, projectId) => createFile(path, '', projectId)}
                  onDeleteFile={(path, projectId) => deleteFile(path, projectId)}
                  onSelectProject={selectProject}
                  onCreateProject={createProject}
                  onDeleteProject={deleteProject}
                  onOpenConnect={() => setConnectModalOpen(true)}
                  onOpenGithub={() => setGithubModalOpen(true)}
                  onSearchProject={searchProject}
                  onInsertSnippet={handleInsertSnippet}
                />
              </div>

              <div className="flex-1 min-w-0 h-full flex">
                <CodeEditorPanel
                  activeFilePath={snapshot?.activeFilePath ?? null}
                  content={snapshot?.activeFileContent ?? ''}
                  savedContent={snapshot?.activeFileSavedContent ?? ''}
                  dirty={snapshot?.activeFileDirty ?? false}
                  pendingChangeForFile={pendingChangeForActiveFile}
                  latestChangeForFile={latestChangeForActiveFile}
                  onChangeContent={updateDraft}
                  onDiscardDraft={discardDraft}
                  onSaveFile={saveFile}
                  onApprovePendingChange={approvePendingChange}
                  onRejectPendingChange={rejectPendingChange}
                  onRevertChange={revertChange}
                />
              </div>

              <div className="w-[400px] shrink-0 h-full">
                <AiAssistantPanel
                  messages={snapshot?.messages ?? []}
                  chatSessions={snapshot?.chatSessions ?? []}
                  activeChatSessionId={snapshot?.activeChatSessionId}
                  aiBusy={snapshot?.aiBusy ?? false}
                  liveToolSteps={liveToolSteps}
                  devices={devices}
                  activeFilePath={snapshot?.activeFilePath ?? null}
                  filePaths={snapshot?.filePaths ?? []}
                  pendingChanges={pendingChanges}
                  ollamaModels={snapshot?.ollamaModels ?? []}
                  memoryCount={memories.length}
                  onSendMessage={sendAiMessage}
                  onUploadAttachments={uploadChatAttachments}
                  onDeleteAttachment={deleteChatAttachment}
                  onImportArchiveProject={importArchiveAsProject}
                  onSendFeedback={sendFeedback}
                  onTogglePinMessage={togglePinMessage}
                  onOpenFile={handleOpenFile}
                  onApplyCodeToFile={handleApplyCodeFromChat}
                  onApproveAllPending={approveAllPendingChanges}
                  onRejectAllPending={rejectAllPendingChanges}
                  onExportSession={exportSessionMarkdown}
                  onOpenConnect={() => setConnectModalOpen(true)}
                  onOpenMemory={() => setDesktopSection('memory')}
                  onOpenAudit={() => setAuditOpen(true)}
                  onStartNewChat={startNewChat}
                  onSelectChatSession={selectChatSession}
                  onDeleteChatSession={deleteChatSession}
                />
              </div>
            </>
          )}
        </main>
      ) : (
        <>
          <main className="flex flex-1 min-h-0 overflow-hidden pb-[calc(64px+env(safe-area-inset-bottom))]">
            {mobileTab === 'chat' && (
              <div className="w-full h-full">
                <AiAssistantPanel
                  messages={snapshot?.messages ?? []}
                  chatSessions={snapshot?.chatSessions ?? []}
                  activeChatSessionId={snapshot?.activeChatSessionId}
                  aiBusy={snapshot?.aiBusy ?? false}
                  liveToolSteps={liveToolSteps}
                  devices={devices}
                  activeFilePath={snapshot?.activeFilePath ?? null}
                  filePaths={snapshot?.filePaths ?? []}
                  pendingChanges={pendingChanges}
                  ollamaModels={snapshot?.ollamaModels ?? []}
                  memoryCount={memories.length}
                  onSendMessage={sendAiMessage}
                  onUploadAttachments={uploadChatAttachments}
                  onDeleteAttachment={deleteChatAttachment}
                  onImportArchiveProject={async (attId) => {
                    const ok = await importArchiveAsProject(attId);
                    if (ok) setMobileTab('files');
                    return ok;
                  }}
                  onSendFeedback={sendFeedback}
                  onTogglePinMessage={togglePinMessage}
                  onOpenFile={handleOpenFile}
                  onApplyCodeToFile={handleApplyCodeFromChat}
                  onApproveAllPending={approveAllPendingChanges}
                  onRejectAllPending={rejectAllPendingChanges}
                  onExportSession={exportSessionMarkdown}
                  onOpenConnect={() => setMobileTab('connect')}
                  onOpenMemory={() => setMobileTab('memory')}
                  onOpenAudit={() => setAuditOpen(true)}
                  onStartNewChat={startNewChat}
                  onSelectChatSession={selectChatSession}
                  onDeleteChatSession={deleteChatSession}
                />
              </div>
            )}

            {mobileTab === 'files' && (
              <div className="w-full h-full">
                <FileTreeSidebar
                  workspaceName={snapshot?.workspaceName ?? 'Завантаження...'}
                  workspaceSource={snapshot?.workspaceSource ?? 'sandbox'}
                  projects={snapshot?.projects ?? []}
                  activeProjectId={snapshot?.activeProjectId}
                  filePaths={snapshot?.filePaths ?? []}
                  pendingChanges={pendingChanges}
                  activeFilePath={snapshot?.activeFilePath ?? null}
                  onSelectFile={handleOpenFile}
                  onCreateFile={(path, projectId) => createFile(path, '', projectId)}
                  onDeleteFile={(path, projectId) => deleteFile(path, projectId)}
                  onSelectProject={selectProject}
                  onCreateProject={createProject}
                  onDeleteProject={deleteProject}
                  onOpenConnect={() => setMobileTab('connect')}
                  onOpenGithub={() => setGithubModalOpen(true)}
                  onSearchProject={searchProject}
                  onInsertSnippet={handleInsertSnippet}
                />
              </div>
            )}

            {mobileTab === 'code' && (
              <div className="w-full h-full flex">
                <CodeEditorPanel
                  activeFilePath={snapshot?.activeFilePath ?? null}
                  content={snapshot?.activeFileContent ?? ''}
                  savedContent={snapshot?.activeFileSavedContent ?? ''}
                  dirty={snapshot?.activeFileDirty ?? false}
                  pendingChangeForFile={pendingChangeForActiveFile}
                  latestChangeForFile={latestChangeForActiveFile}
                  onChangeContent={updateDraft}
                  onDiscardDraft={discardDraft}
                  onSaveFile={saveFile}
                  onApprovePendingChange={approvePendingChange}
                  onRejectPendingChange={rejectPendingChange}
                  onRevertChange={revertChange}
                />
              </div>
            )}

            {mobileTab === 'tasks' && (
              <div className="w-full h-full flex">
                <KanbanBoardView
                  projectName={snapshot?.workspaceName ?? 'Проєкт'}
                  projects={snapshot?.projects ?? []}
                  activeProjectId={snapshot?.activeProjectId}
                  tasks={tasks}
                  filePaths={snapshot?.filePaths ?? []}
                  pendingChanges={pendingChanges}
                  aiBusy={snapshot?.aiBusy ?? false}
                  onSelectProject={selectProject}
                  onCreateTask={createTask}
                  onUpdateTask={updateTask}
                  onDeleteTask={deleteTask}
                  onRunTaskWithAi={runTaskWithAi}
                  onRunNextTask={runNextQueuedTask}
                  onOpenFile={handleOpenFile}
                  onOpenChat={() => setMobileTab('chat')}
                />
              </div>
            )}

            {mobileTab === 'memory' && (
              <div className="w-full h-full flex">
                <MemoryView
                  memories={memories}
                  onAddMemory={addMemory}
                  onDeleteMemory={deleteMemory}
                  onClearMemories={clearMemories}
                />
              </div>
            )}

            {mobileTab === 'skills' && (
              <div className="w-full h-full flex">
                <SkillsManagerView />
              </div>
            )}

            {mobileTab === 'websearch' && (
              <div className="w-full h-full flex">
                <WebSearchView
                  onSendMessage={(q, mode) => {
                    setMobileTab('chat');
                    sendAiMessage(q, mode);
                  }}
                  aiBusy={snapshot?.aiBusy ?? false}
                />
              </div>
            )}

            {mobileTab === 'preview' && (
              <div className="w-full h-full flex">
                <ProjectPreviewRunner
                  filePaths={snapshot?.filePaths ?? []}
                  activeFilePath={snapshot?.activeFilePath ?? null}
                  activeFileContent={snapshot?.activeFileContent ?? ''}
                />
              </div>
            )}

            {mobileTab === 'changes' && (
              <div className="w-full h-full flex">
                <ChangeHistoryView
                  changes={snapshot?.changes ?? []}
                  onOpenFile={handleOpenFile}
                  onRevertChange={revertChange}
                />
              </div>
            )}

            {mobileTab === 'connect' && (
              <div className="w-full h-full">
                <PairingModal
                  isOpen={true}
                  inlineMode={true}
                  onClose={() => setMobileTab('chat')}
                  roomId={roomId}
                  role={role}
                  onChangeRole={setRole}
                  workspaceSource={snapshot?.workspaceSource ?? 'sandbox'}
                  workspaceName={snapshot?.workspaceName ?? 'Пісочниця'}
                  devices={devices}
                  onJoinRoom={(code) => {
                    const ok = joinRoom(code);
                    if (ok) setMobileTab('chat');
                    return ok;
                  }}
                  onMountPcFolder={mountPcFolder}
                  onResetSandbox={resetToSandbox}
                />
              </div>
            )}
          </main>

          {/* Mobile Bottom Tab Bar (5 Clean Columns) */}
          <nav
            aria-label="Мобільна навігація"
            className="fixed bottom-0 left-0 right-0 z-40 h-[60px] pb-[env(safe-area-inset-bottom)] bg-[var(--kb-surface)]/95 backdrop-blur-md border-t border-[var(--kb-border)] grid grid-cols-5 items-center px-1 shadow-lg"
          >
            <button
              type="button"
              onClick={() => { setMobileTab('chat'); setMobileMoreOpen(false); }}
              className={`flex flex-col items-center justify-center h-full rounded-lg transition-colors cursor-pointer ${
                mobileTab === 'chat' && !mobileMoreOpen ? 'text-[var(--kb-accent-text)] font-semibold' : 'text-[var(--kb-text-muted)]'
              }`}
            >
              <MessageSquareCode className="w-5 h-5" />
              <span className="text-[10px] mt-0.5 whitespace-nowrap">Чат</span>
            </button>

            <button
              type="button"
              onClick={() => { setMobileTab('files'); setMobileMoreOpen(false); }}
              className={`flex flex-col items-center justify-center h-full rounded-lg transition-colors cursor-pointer ${
                mobileTab === 'files' && !mobileMoreOpen ? 'text-[var(--kb-accent-text)] font-semibold' : 'text-[var(--kb-text-muted)]'
              }`}
            >
              <FolderTree className="w-5 h-5" />
              <span className="text-[10px] mt-0.5 whitespace-nowrap">Файли</span>
            </button>

            <button
              type="button"
              onClick={() => { setMobileTab('code'); setMobileMoreOpen(false); }}
              className={`relative flex flex-col items-center justify-center h-full rounded-lg transition-colors cursor-pointer ${
                mobileTab === 'code' && !mobileMoreOpen ? 'text-[var(--kb-accent-text)] font-semibold' : 'text-[var(--kb-text-muted)]'
              }`}
            >
              <Code2 className="w-5 h-5" />
              <span className="text-[10px] mt-0.5 whitespace-nowrap">
                {pendingChanges.length > 0 ? `Код (${pendingChanges.length})` : 'Код'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => { setMobileTab('preview'); setMobileMoreOpen(false); }}
              className={`flex flex-col items-center justify-center h-full rounded-lg transition-colors cursor-pointer ${
                mobileTab === 'preview' && !mobileMoreOpen ? 'text-[var(--kb-accent-text)] font-semibold' : 'text-[var(--kb-text-muted)]'
              }`}
            >
              <Play className="w-5 h-5" />
              <span className="text-[10px] mt-0.5 whitespace-nowrap">Запуск</span>
            </button>

            <button
              type="button"
              onClick={() => setMobileMoreOpen(true)}
              className={`flex flex-col items-center justify-center h-full rounded-lg transition-colors cursor-pointer ${
                mobileMoreOpen ? 'text-[var(--kb-accent-text)] font-semibold' : 'text-[var(--kb-text-muted)]'
              }`}
            >
              <Menu className="w-5 h-5" />
              <span className="text-[10px] mt-0.5 whitespace-nowrap">Меню</span>
            </button>
          </nav>

          {/* Mobile More Menu Sheet Modal */}
          {mobileMoreOpen && (
            <div
              role="dialog"
              aria-label="Мобільне меню додатку"
              className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex flex-col justify-end animate-in fade-in duration-200"
              onClick={() => setMobileMoreOpen(false)}
            >
              <div
                className="w-full bg-[var(--kb-surface)] rounded-t-2xl border-t border-[var(--kb-border)] p-4 space-y-4 max-h-[85vh] overflow-y-auto shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between pb-2 border-b border-[var(--kb-border)]">
                  <div className="text-sm font-bold text-[var(--kb-text)] flex items-center gap-2">
                    <Menu className="w-4 h-4 text-[var(--kb-accent-text)]" />
                    <span>Всі інструменти та розділи</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMoreOpen(false)}
                    aria-label="Закрити меню"
                    className="p-1 rounded-lg text-[var(--kb-text-muted)] hover:text-[var(--kb-text)] cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => { setMobileTab('tasks'); setMobileMoreOpen(false); }}
                    className="flex items-center gap-3 p-3 rounded-xl bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] text-left cursor-pointer"
                  >
                    <Kanban className="w-5 h-5 text-[var(--kb-accent-text)] shrink-0" />
                    <div>
                      <div className="text-xs font-semibold">Завдання (Канбан)</div>
                      <div className="text-[10px] text-[var(--kb-text-muted)] tabular-nums">
                        Активних задач: {openTaskCount}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => { setMobileTab('websearch'); setMobileMoreOpen(false); }}
                    className="flex items-center gap-3 p-3 rounded-xl bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] text-left cursor-pointer"
                  >
                    <Globe className="w-5 h-5 text-[var(--kb-accent-text)] shrink-0" />
                    <div>
                      <div className="text-xs font-semibold">Web Пошук</div>
                      <div className="text-[10px] text-[var(--kb-text-muted)]">Гугл інфо та пошук</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => { setMobileTab('memory'); setMobileMoreOpen(false); }}
                    className="flex items-center gap-3 p-3 rounded-xl bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] text-left cursor-pointer"
                  >
                    <Brain className="w-5 h-5 text-[var(--kb-accent-text)] shrink-0" />
                    <div>
                      <div className="text-xs font-semibold">Памʼять</div>
                      <div className="text-[10px] text-[var(--kb-text-muted)]">Збережені факти ({memories.length})</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => { setMobileTab('skills'); setMobileMoreOpen(false); }}
                    className="flex items-center gap-3 p-3 rounded-xl bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] text-left cursor-pointer"
                  >
                    <Wrench className="w-5 h-5 text-[var(--kb-accent-text)] shrink-0" />
                    <div>
                      <div className="text-xs font-semibold">Скіли ШІ</div>
                      <div className="text-[10px] text-[var(--kb-text-muted)]">Автоматичне навчання</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => { setMobileTab('changes'); setMobileMoreOpen(false); }}
                    className="flex items-center gap-3 p-3 rounded-xl bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] text-left cursor-pointer"
                  >
                    <History className="w-5 h-5 text-[var(--kb-accent-text)] shrink-0" />
                    <div>
                      <div className="text-xs font-semibold">Історія змін</div>
                      <div className="text-[10px] text-[var(--kb-text-muted)]">Зміни коду та diff</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => { setMobileTab('connect'); setMobileMoreOpen(false); }}
                    className="flex items-center gap-3 p-3 rounded-xl bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] text-left cursor-pointer"
                  >
                    <Link2 className="w-5 h-5 text-[var(--kb-accent-text)] shrink-0" />
                    <div>
                      <div className="text-xs font-semibold">Звʼязок з ПК</div>
                      <div className="text-[10px] text-[var(--kb-text-muted)]">Підключення додатку</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => { setGithubModalOpen(true); setMobileMoreOpen(false); }}
                    className="flex items-center gap-3 p-3 rounded-xl bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] text-left cursor-pointer"
                  >
                    <FolderGit2 className="w-5 h-5 text-[var(--kb-accent-text)] shrink-0" />
                    <div>
                      <div className="text-xs font-semibold">GitHub</div>
                      <div className="text-[10px] text-[var(--kb-text-muted)]">Імпорт і коміти</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => { setAuditOpen(true); setMobileMoreOpen(false); }}
                    className="flex items-center gap-3 p-3 rounded-xl bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] text-left cursor-pointer"
                  >
                    <Shield className="w-5 h-5 text-[var(--kb-success)] shrink-0" />
                    <div>
                      <div className="text-xs font-semibold">Аудит безпеки</div>
                      <div className="text-[10px] text-[var(--kb-text-muted)]">Перевірка коду</div>
                    </div>
                  </button>
                </div>

                <div className="pt-2 border-t border-[var(--kb-border)]">
                  <div className="text-xs font-semibold mb-2 flex items-center gap-1.5 text-[var(--kb-text-muted)]">
                    <Palette className="w-3.5 h-3.5" />
                    <span>Тема оформлення</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {THEMES.map((th) => {
                      const selected = th.id === activeTheme;
                      return (
                        <button
                          key={th.id}
                          type="button"
                          onClick={() => {
                            setActiveTheme(th.id);
                          }}
                          className={`px-3 py-2 rounded-lg text-xs font-medium text-left flex items-center gap-2 cursor-pointer transition-colors ${
                            selected
                              ? 'bg-[var(--kb-accent-soft)] text-[var(--kb-text)] border border-[var(--kb-accent)]'
                              : 'bg-[var(--kb-elevated)] text-[var(--kb-text-body)] hover:opacity-90'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0 border border-[var(--kb-border)]"
                            style={{ backgroundColor: th.swatchAccent }}
                          />
                          <span className="truncate">{th.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      <OfflineIndicator />

      {/* Desktop Pairing & PC Access Modal */}
      <PairingModal
        isOpen={connectModalOpen}
        onClose={() => setConnectModalOpen(false)}
        roomId={roomId}
        role={role}
        onChangeRole={setRole}
        workspaceSource={snapshot?.workspaceSource ?? 'sandbox'}
        workspaceName={snapshot?.workspaceName ?? 'Пісочниця'}
        devices={devices}
        onJoinRoom={(code) => {
          const ok = joinRoom(code);
          if (ok) setConnectModalOpen(false);
          return ok;
        }}
        onMountPcFolder={mountPcFolder}
        onResetSandbox={resetToSandbox}
      />

      {/* Global Command Palette (Ctrl+K / Cmd+K) */}
      <CommandPaletteModal
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        filePaths={snapshot?.filePaths ?? []}
        activeTheme={activeTheme}
        onSelectTheme={setActiveTheme}
        onOpenFile={handleOpenFile}
        onRunSlashCommand={(cmd, persona) => {
          setDesktopSection('chat');
          setMobileTab('chat');
          sendAiMessage(cmd, 'fast', 'auto', persona ?? 'genius');
        }}
        onOpenSection={(section) => {
          setDesktopSection(section);
          if (!isDesktop) setMobileTab(section as MobileTab);
        }}
        onOpenAudit={() => setAuditOpen(true)}
        onOpenConnect={() => {
          if (!isDesktop) {
            setMobileTab('connect');
          } else {
            setConnectModalOpen(true);
          }
        }}
        onExportSession={handleExportDownload}
      />

      {/* Workspace Security Audit Modal */}
      <AuditModal
        isOpen={auditOpen}
        onClose={() => setAuditOpen(false)}
        onRunAudit={runProjectAudit}
        onOpenFile={handleOpenFile}
        onFixWithAi={handleFixAuditFinding}
      />

      {/* GitHub Search, Import & Commit Modal */}
      <GitHubModal
        isOpen={githubModalOpen}
        onClose={() => setGithubModalOpen(false)}
        githubConnected={snapshot?.githubConnected ?? false}
        githubHasToken={snapshot?.githubHasToken ?? false}
        githubRepo={snapshot?.githubRepo}
        githubBranch={snapshot?.githubBranch}
        activeFilePath={snapshot?.activeFilePath ?? null}
        filePaths={snapshot?.filePaths ?? []}
        onSearchRepos={searchGithubRepos}
        onConnectGithub={connectGithub}
        onImportRepo={importGithubRepo}
        onCommitFile={commitFileToGithub}
      />
    </div>
  );
}
