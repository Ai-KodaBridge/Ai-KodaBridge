import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Code2,
  FileCode2,
  FilePlus2,
  Folder,
  FolderGit2,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Loader2,
  Package,
  Plus,
  Regex,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  FileTreeNode,
  PendingFileChange,
  ProjectSummary,
  SearchMatch,
  WorkspaceSource,
} from '../shared/types';
import { buildFileTree, isSafeRelativePath } from '../shared/workspaceUtils';
import { BUILTIN_CODE_SNIPPETS, type CodeSnippet } from '../utils/codeTools';

interface FileTreeSidebarProps {
  workspaceName: string;
  workspaceSource: WorkspaceSource;
  projects?: ProjectSummary[];
  activeProjectId?: string;
  filePaths: string[];
  pendingChanges?: PendingFileChange[];
  activeFilePath: string | null;
  onSelectFile: (path: string, projectId?: string) => void;
  onCreateFile: (path: string, projectId?: string) => void;
  onDeleteFile: (path: string, projectId?: string) => void;
  onSelectProject?: (projectId: string) => void;
  onCreateProject?: (name: string, template: 'empty' | 'ts-app' | 'api') => Promise<boolean>;
  onDeleteProject?: (projectId: string) => void;
  onOpenConnect: () => void;
  onOpenGithub?: () => void;
  onSearchProject: (
    query: string,
    useRegex?: boolean
  ) => Promise<{ ok: boolean; matches: SearchMatch[]; error?: string }>;
  onInsertSnippet: (code: string) => void;
}

type SidebarTab = 'files' | 'search' | 'snippets';
const CUSTOM_SNIPPETS_KEY = 'kodabridge_custom_snippets';

function loadCustomSnippets(): CodeSnippet[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(CUSTOM_SNIPPETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const FileTreeSidebar: React.FC<FileTreeSidebarProps> = ({
  workspaceName,
  workspaceSource,
  projects = [],
  activeProjectId,
  filePaths,
  pendingChanges = [],
  activeFilePath,
  onSelectFile,
  onCreateFile,
  onDeleteFile,
  onSelectProject,
  onCreateProject,
  onDeleteProject,
  onOpenConnect,
  onOpenGithub,
  onSearchProject,
  onInsertSnippet,
}) => {
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('files');
  const [search, setSearch] = useState('');
  const [creatingForProjectId, setCreatingForProjectId] = useState<string | null>(null);
  const [newFilePath, setNewFilePath] = useState('');
  const [newFileError, setNewFileError] = useState<string | null>(null);
  const [creatingProject, setCreatingProject] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectTemplate, setNewProjectTemplate] = useState<'ts-app' | 'api' | 'empty'>('ts-app');
  const [collapsedProjects, setCollapsedProjects] = useState<Set<string>>(new Set());
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());

  // Global cross-file search state
  const [projectQuery, setProjectQuery] = useState('');
  const [useRegex, setUseRegex] = useState(false);
  const [searchingProject, setSearchingProject] = useState(false);
  const [projectMatches, setProjectMatches] = useState<SearchMatch[]>([]);
  const [projectSearchError, setProjectSearchError] = useState<string | null>(null);
  const [hasSearchedProject, setHasSearchedProject] = useState(false);

  // Snippets vault state
  const [customSnippets, setCustomSnippets] = useState<CodeSnippet[]>(loadCustomSnippets);
  const [addingSnippet, setAddingSnippet] = useState(false);
  const [snippetTitle, setSnippetTitle] = useState('');
  const [snippetCode, setSnippetCode] = useState('');
  const [insertedId, setInsertedId] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_SNIPPETS_KEY, JSON.stringify(customSnippets));
    } catch {
      // Ignore storage quota errors
    }
  }, [customSnippets]);

  const resolvedActiveProjectId = activeProjectId || projects[0]?.id || 'default';

  useEffect(() => {
    if (!resolvedActiveProjectId) return;
    setCollapsedProjects((prev) => {
      if (!prev.has(resolvedActiveProjectId)) return prev;
      const next = new Set(prev);
      next.delete(resolvedActiveProjectId);
      return next;
    });
  }, [resolvedActiveProjectId]);

  const pendingByPath = useMemo(() => {
    const map = new Map<string, PendingFileChange>();
    for (const p of pendingChanges) {
      map.set(p.path, p);
    }
    return map;
  }, [pendingChanges]);

  const projectTrees = useMemo(() => {
    const baseProjects: ProjectSummary[] =
      projects.length > 0
        ? projects
        : [
            {
              id: resolvedActiveProjectId,
              name: workspaceName,
              source: workspaceSource,
              fileCount: filePaths.length,
              filePaths,
            },
          ];

    const q = search.trim().toLowerCase();

    return baseProjects
      .map((proj) => {
        const isCurrent = proj.id === resolvedActiveProjectId;
        const pathSet = new Set<string>(
          proj.filePaths && proj.filePaths.length > 0
            ? proj.filePaths
            : isCurrent
            ? filePaths
            : []
        );
        if (isCurrent) {
          for (const p of filePaths) pathSet.add(p);
          for (const p of pendingChanges) pathSet.add(p.path);
        }
        const sortedPaths = Array.from(pathSet).sort();
        const filteredPaths = q
          ? sortedPaths.filter((p) => p.toLowerCase().includes(q))
          : sortedPaths;
        const tree = buildFileTree(filteredPaths);
        return {
          project: proj,
          isCurrent,
          totalCount: sortedPaths.length,
          filteredCount: filteredPaths.length,
          tree,
        };
      })
      .filter((entry) => !q || entry.filteredCount > 0 || entry.project.name.toLowerCase().includes(q));
  }, [projects, resolvedActiveProjectId, workspaceName, workspaceSource, filePaths, pendingChanges, search]);

  const toggleProjectCollapse = (projectId: string) => {
    setCollapsedProjects((prev) => {
      const next = new Set(prev);
      if (next.has(projectId)) {
        next.delete(projectId);
      } else {
        next.add(projectId);
      }
      return next;
    });
  };

  const toggleFolder = (scopedFolderKey: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(scopedFolderKey)) {
        next.delete(scopedFolderKey);
      } else {
        next.add(scopedFolderKey);
      }
      return next;
    });
  };

  const handleCreateSubmit = (e: React.FormEvent, targetProjectId: string) => {
    e.preventDefault();
    const trimmed = newFilePath.trim();
    if (!isSafeRelativePath(trimmed)) {
      setNewFileError('Вкажіть коректний відносний шлях, наприклад src/helpers.ts');
      return;
    }
    onCreateFile(trimmed, targetProjectId);
    setNewFilePath('');
    setNewFileError(null);
    setCreatingForProjectId(null);
  };

  const handleProjectSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectQuery.trim()) {
      setProjectMatches([]);
      setHasSearchedProject(false);
      setProjectSearchError(null);
      return;
    }
    setSearchingProject(true);
    setProjectSearchError(null);
    const res = await onSearchProject(projectQuery, useRegex);
    setSearchingProject(false);
    setHasSearchedProject(true);
    if (!res.ok) {
      setProjectSearchError(res.error || 'Помилка пошуку');
      setProjectMatches([]);
    } else {
      setProjectMatches(res.matches);
    }
  };

  const handleSaveCustomSnippet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!snippetTitle.trim() || !snippetCode.trim()) return;
    const item: CodeSnippet = {
      id: `custom-${Date.now()}`,
      title: snippetTitle.trim(),
      language: 'Custom',
      description: 'Збережений користувачем фрагмент',
      code: snippetCode,
    };
    setCustomSnippets((prev) => [item, ...prev]);
    setSnippetTitle('');
    setSnippetCode('');
    setAddingSnippet(false);
  };

  const handleCreateProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newProjectName.trim();
    if (!trimmed || !onCreateProject) return;
    const ok = await onCreateProject(trimmed, newProjectTemplate);
    if (ok) {
      setNewProjectName('');
      setCreatingProject(false);
    }
  };

  const renderNode = (
    node: FileTreeNode,
    depth: number,
    projectId: string,
    isActiveProject: boolean
  ) => {
    const scopedKey = `${projectId}::${node.path}`;
    if (node.type === 'folder') {
      const isExpanded = search.trim().length > 0 || !collapsedFolders.has(scopedKey);
      return (
        <div key={scopedKey}>
          <button
            type="button"
            onClick={() => toggleFolder(scopedKey)}
            aria-expanded={isExpanded}
            aria-label={`Папка ${node.name}`}
            style={{ paddingLeft: `${depth * 12 + 6}px` }}
            className="w-full flex items-center gap-1.5 py-1.5 lg:py-1 pr-2 text-left text-xs text-[var(--kb-text-body)] hover:bg-[var(--kb-elevated)] rounded-md transition-colors cursor-pointer min-h-[36px] lg:min-h-[28px]"
          >
            {isExpanded ? (
              <ChevronDown className="w-3.5 h-3.5 text-[var(--kb-text-muted)] shrink-0" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-[var(--kb-text-muted)] shrink-0" />
            )}
            {isExpanded ? (
              <FolderOpen className="w-3.5 h-3.5 text-[var(--kb-accent-text)] shrink-0" />
            ) : (
              <Folder className="w-3.5 h-3.5 text-[var(--kb-text-muted)] shrink-0" />
            )}
            <span className="truncate font-medium">{node.name}</span>
          </button>
          {isExpanded && node.children?.map((child) => renderNode(child, depth + 1, projectId, isActiveProject))}
        </div>
      );
    }

    const isActiveFile = isActiveProject && activeFilePath === node.path;
    const pending = isActiveProject ? pendingByPath.get(node.path) : undefined;
    const pendingMark =
      pending?.action === 'create'
        ? { label: '+', color: 'text-[var(--kb-success)]' }
        : pending?.action === 'delete'
        ? { label: '-', color: 'text-[var(--kb-danger)]' }
        : pending
        ? { label: 'M', color: 'text-[var(--kb-warning)]' }
        : null;

    return (
      <div
        key={scopedKey}
        className={`group flex items-center justify-between rounded-md transition-colors ${
          isActiveFile
            ? 'bg-[var(--kb-accent-soft)] text-[var(--kb-text)]'
            : 'text-[var(--kb-text-body)] hover:bg-[var(--kb-elevated)]'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectFile(node.path, projectId)}
          aria-label={`Відкрити файл ${node.path} у проєкті ${projectId}`}
          aria-current={isActiveFile ? 'page' : undefined}
          style={{ paddingLeft: `${depth * 12 + 20}px` }}
          className="flex-1 min-w-0 flex items-center gap-1.5 py-1.5 lg:py-1 pr-2 text-left text-xs cursor-pointer min-h-[36px] lg:min-h-[28px]"
        >
          <FileCode2
            className={`w-3.5 h-3.5 shrink-0 ${
              isActiveFile ? 'text-[var(--kb-accent-text)]' : 'text-[var(--kb-text-muted)]'
            }`}
          />
          <span className="truncate font-mono text-[12px]">{node.name}</span>
          {pendingMark && (
            <span
              title="Очікує підтвердження змін"
              className={`ml-auto font-mono text-[11px] font-semibold shrink-0 ${pendingMark.color}`}
            >
              {pendingMark.label}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => onDeleteFile(node.path, projectId)}
          aria-label={`Видалити файл ${node.path} з проєкту ${projectId}`}
          className="opacity-70 lg:opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 mr-1 text-[var(--kb-text-muted)] hover:text-[var(--kb-danger)] transition-opacity cursor-pointer"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    );
  };

  const allSnippets = [...customSnippets, ...BUILTIN_CODE_SNIPPETS];

  return (
    <aside
      aria-label="Проєкти та файли"
      className="flex flex-col h-full bg-[var(--kb-surface)] border-r border-[var(--kb-border)]"
    >
      <div className="p-3 border-b border-[var(--kb-border)] space-y-2.5">
        {/* Multi-Project Explorer Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--kb-text-muted)]">
              Проєкти ({projects.length || 1})
            </div>
            <h2 className="text-xs font-medium text-[var(--kb-text)] truncate mt-0.5">
              Активний: <span className="font-semibold text-[var(--kb-accent-text)]">{workspaceName}</span>
            </h2>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onCreateProject && (
              <button
                type="button"
                onClick={() => setCreatingProject((v) => !v)}
                aria-label="Створити новий проєкт"
                title="Новий ізольований проєкт"
                className="px-2 py-1 rounded-md border border-[var(--kb-border)] text-[11px] font-medium text-[var(--kb-text-body)] hover:bg-[var(--kb-elevated)] transition-colors cursor-pointer min-h-[32px] flex items-center gap-1"
              >
                <FolderPlus className="w-3.5 h-3.5 text-[var(--kb-accent-text)]" />
                <span>Проєкт</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setSidebarTab('files');
                setCreatingForProjectId((cur) =>
                  cur === resolvedActiveProjectId ? null : resolvedActiveProjectId
                );
                setNewFilePath('');
                setNewFileError(null);
              }}
              aria-label="Створити новий файл"
              title="Новий файл в активному проєкті"
              className="p-1.5 rounded-md border border-[var(--kb-border)] text-[var(--kb-text-body)] hover:bg-[var(--kb-elevated)] transition-colors cursor-pointer min-h-[32px] min-w-[32px] flex items-center justify-center"
            >
              <FilePlus2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {creatingProject && onCreateProject && (
          <form
            onSubmit={handleCreateProjectSubmit}
            className="p-2 rounded-lg bg-[var(--kb-bg)] border border-[var(--kb-border)] space-y-1.5"
          >
            <input
              type="text"
              value={newProjectName}
              onChange={(e) => setNewProjectName(e.target.value)}
              placeholder="Назва проєкту (напр. shop-bot)"
              aria-label="Назва нового проєкту"
              className="w-full px-2 py-1 text-xs bg-[var(--kb-surface)] border border-[var(--kb-border)] focus:border-[var(--kb-accent)] rounded text-[var(--kb-text)] outline-none"
            />
            <div className="flex items-center gap-1.5">
              <select
                value={newProjectTemplate}
                onChange={(e) =>
                  setNewProjectTemplate(e.target.value as 'ts-app' | 'api' | 'empty')
                }
                aria-label="Шаблон проєкту"
                className="flex-1 px-2 py-1 text-[11px] bg-[var(--kb-surface)] border border-[var(--kb-border)] rounded text-[var(--kb-text)] outline-none"
              >
                <option value="ts-app">TypeScript App</option>
                <option value="api">Node API</option>
                <option value="empty">Порожній</option>
              </select>
              <button
                type="submit"
                disabled={!newProjectName.trim()}
                className="px-2.5 py-1 text-[11px] font-semibold bg-[var(--kb-accent)] text-[var(--kb-on-accent)] rounded disabled:opacity-40 cursor-pointer"
              >
                Створити
              </button>
            </div>
          </form>
        )}

        {/* Sidebar Mode Switcher: Files / Search / Snippets */}
        <div
          role="tablist"
          aria-label="Режим панелі проєкту"
          className="grid grid-cols-3 p-0.5 bg-[var(--kb-bg)] border border-[var(--kb-border)] rounded-lg text-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={sidebarTab === 'files'}
            onClick={() => setSidebarTab('files')}
            className={`py-1 font-medium rounded-md cursor-pointer transition-colors ${
              sidebarTab === 'files'
                ? 'bg-[var(--kb-elevated)] text-[var(--kb-text)]'
                : 'text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]'
            }`}
          >
            Файли
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sidebarTab === 'search'}
            onClick={() => setSidebarTab('search')}
            className={`py-1 font-medium rounded-md cursor-pointer transition-colors ${
              sidebarTab === 'search'
                ? 'bg-[var(--kb-elevated)] text-[var(--kb-text)]'
                : 'text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]'
            }`}
          >
            Пошук
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sidebarTab === 'snippets'}
            onClick={() => setSidebarTab('snippets')}
            className={`py-1 font-medium rounded-md cursor-pointer transition-colors ${
              sidebarTab === 'snippets'
                ? 'bg-[var(--kb-elevated)] text-[var(--kb-text)]'
                : 'text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]'
            }`}
          >
            Сніпети
          </button>
        </div>

        {sidebarTab === 'files' && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--kb-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="file-search-input" className="sr-only">
              Фільтр файлів у всіх проєктах
            </label>
            <input
              id="file-search-input"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Фільтр файлів по проєктах..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[var(--kb-bg)] border border-[var(--kb-border)] focus:border-[var(--kb-accent)] rounded-md text-[var(--kb-text)] placeholder:text-[var(--kb-text-muted)] outline-none"
            />
          </div>
        )}
      </div>

      {/* Multi-Project Explorer Body */}
      {sidebarTab === 'files' && (
        <div data-testid="multi-project-tree" className="flex-1 overflow-y-auto p-2 space-y-2">
          {projectTrees.length === 0 ? (
            <div className="px-3 py-6 text-center space-y-2">
              <p className="text-xs text-[var(--kb-text-muted)]">
                {search.trim() ? 'Файлів за запитом не знайдено' : 'Немає доступних проєктів'}
              </p>
              {workspaceSource === 'sandbox' && !search.trim() && (
                <button
                  type="button"
                  onClick={onOpenConnect}
                  className="text-xs text-[var(--kb-accent-text)] hover:underline cursor-pointer"
                >
                  Підключити папку з ПК
                </button>
              )}
            </div>
          ) : (
            projectTrees.map(({ project: proj, isCurrent, totalCount, tree: projTree }) => {
              const isExpanded = search.trim().length > 0 || !collapsedProjects.has(proj.id);
              const isCreatingHere = creatingForProjectId === proj.id;
              const ProjectIcon =
                proj.source === 'github'
                  ? FolderGit2
                  : proj.source === 'pc-browser' || proj.source === 'pc-agent'
                  ? HardDrive
                  : Package;

              return (
                <section
                  key={proj.id}
                  data-testid={`project-folder-${proj.id}`}
                  className={`rounded-lg border transition-colors ${
                    isCurrent
                      ? 'border-[var(--kb-accent-border)] bg-[var(--kb-bg)]/70'
                      : 'border-[var(--kb-border)] bg-[var(--kb-bg)]/35'
                  }`}
                >
                  {/* Top-Level Project Folder Header */}
                  <div
                    className={`flex items-center gap-1 px-1.5 py-1.5 rounded-t-lg ${
                      isCurrent ? 'bg-[var(--kb-accent-soft)]/55' : 'hover:bg-[var(--kb-elevated)]/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleProjectCollapse(proj.id)}
                      aria-expanded={isExpanded}
                      aria-label={`${isExpanded ? 'Згорнути' : 'Розгорнути'} проєкт ${proj.name}`}
                      className="p-1 text-[var(--kb-text-muted)] hover:text-[var(--kb-text)] rounded cursor-pointer shrink-0"
                    >
                      {isExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (collapsedProjects.has(proj.id)) {
                          toggleProjectCollapse(proj.id);
                        }
                        if (!isCurrent && onSelectProject) {
                          onSelectProject(proj.id);
                        }
                      }}
                      data-testid={`project-tab-${proj.id}`}
                      aria-current={isCurrent ? 'true' : undefined}
                      className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer py-0.5"
                    >
                      <ProjectIcon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isCurrent ? 'text-[var(--kb-accent-text)]' : 'text-[var(--kb-text-muted)]'
                        }`}
                      />
                      <span
                        className={`text-xs font-semibold truncate ${
                          isCurrent ? 'text-[var(--kb-text)]' : 'text-[var(--kb-text-body)]'
                        }`}
                      >
                        {proj.name}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-[var(--kb-elevated)] text-[var(--kb-text-muted)] shrink-0 tabular-nums">
                        {totalCount}
                      </span>
                      {isCurrent && (
                        <span
                          title="Активний проєкт"
                          className="w-1.5 h-1.5 rounded-full bg-[var(--kb-accent)] shrink-0"
                        />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (collapsedProjects.has(proj.id)) {
                          toggleProjectCollapse(proj.id);
                        }
                        setCreatingForProjectId((cur) => (cur === proj.id ? null : proj.id));
                        setNewFilePath('');
                        setNewFileError(null);
                      }}
                      aria-label={`Новий файл у проєкті ${proj.name}`}
                      title={`Створити файл у ${proj.name}`}
                      className="p-1 text-[var(--kb-text-muted)] hover:text-[var(--kb-accent-text)] rounded cursor-pointer shrink-0"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" />
                    </button>

                    {projects.length > 1 && onDeleteProject && proj.source === 'sandbox' && (
                      <button
                        type="button"
                        onClick={() => onDeleteProject(proj.id)}
                        aria-label={`Видалити проєкт ${proj.name}`}
                        title="Видалити проєкт"
                        className="p-1 text-[var(--kb-text-muted)] hover:text-[var(--kb-danger)] rounded cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Inline File Creation inside Specific Project */}
                  {isCreatingHere && (
                    <form
                      onSubmit={(e) => handleCreateSubmit(e, proj.id)}
                      className="px-2 py-2 border-t border-[var(--kb-border-subtle)] bg-[var(--kb-surface)] space-y-1.5"
                    >
                      <input
                        type="text"
                        value={newFilePath}
                        onChange={(e) => {
                          setNewFilePath(e.target.value);
                          if (newFileError) setNewFileError(null);
                        }}
                        placeholder={`Файл у ${proj.name}: src/app.ts`}
                        aria-label={`Шлях нового файлу у ${proj.name}`}
                        className="w-full px-2 py-1 text-xs font-mono bg-[var(--kb-bg)] border border-[var(--kb-border)] focus:border-[var(--kb-accent)] rounded text-[var(--kb-text)] outline-none"
                      />
                      {newFileError && <p className="text-[11px] text-[var(--kb-danger)]">{newFileError}</p>}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="submit"
                          className="flex-1 px-2 py-1 text-[11px] font-semibold bg-[var(--kb-accent)] text-[var(--kb-on-accent)] rounded cursor-pointer"
                        >
                          Створити
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCreatingForProjectId(null);
                            setNewFileError(null);
                          }}
                          className="px-2 py-1 text-[11px] text-[var(--kb-text-muted)] hover:text-[var(--kb-text)] rounded cursor-pointer"
                        >
                          Скасувати
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Nested File Tree belonging exclusively to this Project */}
                  {isExpanded && (
                    <div className="px-1.5 py-1.5 border-t border-[var(--kb-border-subtle)] space-y-0.5">
                      {projTree.length === 0 ? (
                        <div className="px-2 py-2 text-[11px] text-[var(--kb-text-muted)] flex items-center justify-between gap-2">
                          <span>Проєкт порожній</span>
                          <button
                            type="button"
                            onClick={() => {
                              setCreatingForProjectId(proj.id);
                              setNewFilePath('src/index.ts');
                            }}
                            className="text-[var(--kb-accent-text)] hover:underline cursor-pointer"
                          >
                            + Додати файл
                          </button>
                        </div>
                      ) : (
                        projTree.map((node) => renderNode(node, 0, proj.id, isCurrent))
                      )}
                    </div>
                  )}
                </section>
              );
            })
          )}
        </div>
      )}

      {sidebarTab === 'search' && (
        <div className="flex-1 flex flex-col min-h-0">
          <form onSubmit={handleProjectSearch} className="p-2.5 border-b border-[var(--kb-border-subtle)] space-y-2">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={projectQuery}
                onChange={(e) => setProjectQuery(e.target.value)}
                placeholder={useRegex ? 'Regex (напр. export\\s+function)' : 'Пошук тексту в коді...'}
                aria-label="Пошук тексту або Regex по проєкту"
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono bg-[var(--kb-bg)] border border-[var(--kb-border)] focus:border-[var(--kb-accent)] rounded-md text-[var(--kb-text)] placeholder:text-[var(--kb-text-muted)] outline-none"
              />
              <button
                type="button"
                aria-pressed={useRegex}
                onClick={() => setUseRegex((v) => !v)}
                title="Режим регулярних виразів (Regex)"
                className={`p-1.5 rounded-md border cursor-pointer shrink-0 ${
                  useRegex
                    ? 'bg-[var(--kb-accent-soft)] border-[var(--kb-accent-border)] text-[var(--kb-accent-text)]'
                    : 'bg-[var(--kb-bg)] border-[var(--kb-border)] text-[var(--kb-text-muted)]'
                }`}
              >
                <Regex className="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              type="submit"
              disabled={searchingProject || !projectQuery.trim()}
              className="w-full py-1.5 text-xs font-semibold bg-[var(--kb-accent)] hover:bg-[var(--kb-accent-hover)] disabled:opacity-40 text-[var(--kb-on-accent)] rounded-md flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {searchingProject ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Search className="w-3.5 h-3.5" />
              )}
              <span>Знайти по всіх файлах</span>
            </button>
            {projectSearchError && (
              <p className="text-[11px] text-[var(--kb-danger)]">{projectSearchError}</p>
            )}
          </form>

          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {!hasSearchedProject ? (
              <p className="text-xs text-[var(--kb-text-muted)] px-2 py-4 text-center">
                Введіть рядок або увімкніть Regex (.*) для глобального пошуку.
              </p>
            ) : projectMatches.length === 0 ? (
              <p className="text-xs text-[var(--kb-text-muted)] px-2 py-4 text-center">
                Збігів не знайдено.
              </p>
            ) : (
              projectMatches.map((m, idx) => (
                <button
                  key={`${m.path}-${m.line}-${idx}`}
                  type="button"
                  onClick={() => onSelectFile(m.path)}
                  className="w-full text-left p-2 rounded-lg bg-[var(--kb-bg)] hover:bg-[var(--kb-elevated)] border border-[var(--kb-border)] transition-colors cursor-pointer space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                    <span className="text-[var(--kb-accent-text)] truncate">{m.path}</span>
                    <span className="text-[var(--kb-text-muted)] shrink-0">:{m.line}</span>
                  </div>
                  <div className="text-[11px] font-mono text-[var(--kb-text-body)] truncate">
                    {m.preview}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {sidebarTab === 'snippets' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="p-2.5 border-b border-[var(--kb-border-subtle)] flex items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--kb-text-muted)]">
              Бібліотека фрагментів ({allSnippets.length})
            </span>
            <button
              type="button"
              onClick={() => setAddingSnippet((v) => !v)}
              className="px-2 py-1 text-[11px] font-medium bg-[var(--kb-elevated)] text-[var(--kb-text)] border border-[var(--kb-border)] rounded-md flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Новий</span>
            </button>
          </div>

          {addingSnippet && (
            <form onSubmit={handleSaveCustomSnippet} className="p-2.5 border-b border-[var(--kb-border)] space-y-2 bg-[var(--kb-bg)]">
              <input
                type="text"
                value={snippetTitle}
                onChange={(e) => setSnippetTitle(e.target.value)}
                placeholder="Назва сніпета..."
                className="w-full px-2 py-1 text-xs bg-[var(--kb-surface)] border border-[var(--kb-border)] rounded text-[var(--kb-text)] outline-none"
              />
              <textarea
                rows={3}
                value={snippetCode}
                onChange={(e) => setSnippetCode(e.target.value)}
                placeholder="Вставте код..."
                className="w-full px-2 py-1 text-xs font-mono bg-[var(--kb-surface)] border border-[var(--kb-border)] rounded text-[var(--kb-text)] outline-none resize-none"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="submit"
                  className="flex-1 py-1 text-xs font-semibold bg-[var(--kb-accent)] text-[var(--kb-on-accent)] rounded cursor-pointer"
                >
                  Зберегти
                </button>
                <button
                  type="button"
                  onClick={() => setAddingSnippet(false)}
                  className="px-2 py-1 text-xs text-[var(--kb-text-muted)] cursor-pointer"
                >
                  Скасувати
                </button>
              </div>
            </form>
          )}

          <div className="flex-1 overflow-y-auto p-2 space-y-2">
            {allSnippets.map((snippet) => (
              <div
                key={snippet.id}
                className="p-2.5 rounded-lg bg-[var(--kb-bg)] border border-[var(--kb-border)] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--kb-text)] truncate">
                    {snippet.title}
                  </span>
                  <span className="text-[10px] font-mono text-[var(--kb-text-muted)] shrink-0">
                    {snippet.language}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--kb-text-muted)]">{snippet.description}</p>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={!activeFilePath}
                    onClick={() => {
                      onInsertSnippet(snippet.code);
                      setInsertedId(snippet.id);
                      setTimeout(() => setInsertedId(null), 1500);
                    }}
                    className="px-2 py-1 text-[11px] font-medium bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] text-[var(--kb-accent-text)] rounded flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  >
                    <Code2 className="w-3 h-3" />
                    <span>{insertedId === snippet.id ? 'Додано в чернетку' : 'Вставити у файл'}</span>
                  </button>
                  {snippet.id.startsWith('custom-') && (
                    <button
                      type="button"
                      onClick={() =>
                        setCustomSnippets((prev) => prev.filter((s) => s.id !== snippet.id))
                      }
                      aria-label={`Видалити сніпет ${snippet.title}`}
                      className="p-1 text-[var(--kb-text-muted)] hover:text-[var(--kb-danger)] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {(workspaceSource === 'sandbox' || onOpenGithub) && (
        <div className="p-2.5 border-t border-[var(--kb-border)] flex items-center gap-1.5">
          {workspaceSource === 'sandbox' && (
            <button
              type="button"
              onClick={onOpenConnect}
              className="flex-1 py-1.5 px-2.5 text-xs font-medium text-[var(--kb-text-body)] bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] rounded-lg transition-colors cursor-pointer truncate"
            >
              Папка ПК
            </button>
          )}
          {onOpenGithub && (
            <button
              type="button"
              onClick={onOpenGithub}
              data-testid="sidebar-github-btn"
              className="flex-1 py-1.5 px-2.5 text-xs font-medium text-[var(--kb-accent-text)] bg-[var(--kb-accent-soft)] hover:opacity-90 border border-[var(--kb-accent-border)] rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-1.5 truncate"
            >
              <FolderGit2 className="w-3.5 h-3.5 shrink-0" />
              <span>GitHub</span>
            </button>
          )}
        </div>
      )}
    </aside>
  );
};
