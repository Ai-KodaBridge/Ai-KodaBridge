import crypto from 'node:crypto';
import type {
  FileChangeRecord,
  KanbanTask,
  PendingFileChange,
  ProjectSummary,
  WorkspaceSource,
} from '../shared/types.ts';
import { sanitizeProjectName } from '../shared/workspaceUtils.ts';
import { createDemoWorkspace, createProjectTemplateFiles, createSecondDemoProject } from './demoWorkspace.ts';
import { createDefaultProjectTasks } from './taskManager.ts';

export interface ProjectWorkspace {
  id: string;
  name: string;
  source: WorkspaceSource;
  sandboxFiles: Record<string, string>;
  filePaths: string[];
  activeFilePath: string | null;
  activeFileContent: string;
  activeFileSavedContent: string;
  changes: FileChangeRecord[];
  pendingChanges: PendingFileChange[];
  tasks: KanbanTask[];
  githubRepo?: string;
  githubBranch?: string;
}

export function pickInitialFile(files: Record<string, string>): {
  activeFilePath: string | null;
  activeFileContent: string;
  activeFileSavedContent: string;
} {
  const paths = Object.keys(files).sort();
  if (paths.length === 0) {
    return { activeFilePath: null, activeFileContent: '', activeFileSavedContent: '' };
  }
  const preferred =
    paths.find((p) => /^(?:src\/index\.ts|src\/main\.ts|src\/App\.tsx|README\.md)$/i.test(p)) ||
    paths.find((p) => /\.(tsx?|jsx?|py|go|rs)$/i.test(p)) ||
    paths[0];
  const content = files[preferred] ?? '';
  return {
    activeFilePath: preferred,
    activeFileContent: content,
    activeFileSavedContent: content,
  };
}

export function createProjectWorkspace(opts: {
  id?: string;
  name: string;
  source: WorkspaceSource;
  files?: Record<string, string>;
  tasks?: KanbanTask[];
  githubRepo?: string;
  githubBranch?: string;
}): ProjectWorkspace {
  const files = { ...(opts.files || {}) };
  const filePaths = Object.keys(files).sort();
  const initial = pickInitialFile(files);
  const projectId = opts.id || `proj-${crypto.randomUUID().slice(0, 8)}`;

  return {
    id: projectId,
    name: sanitizeProjectName(opts.name) || 'Новий проєкт',
    source: opts.source,
    sandboxFiles: files,
    filePaths,
    activeFilePath: initial.activeFilePath,
    activeFileContent: initial.activeFileContent,
    activeFileSavedContent: initial.activeFileSavedContent,
    changes: [],
    pendingChanges: [],
    tasks: opts.tasks ? [...opts.tasks] : createDefaultProjectTasks(projectId, filePaths),
    githubRepo: opts.githubRepo,
    githubBranch: opts.githubBranch,
  };
}

export function createDefaultProjectMap(): {
  projects: Map<string, ProjectWorkspace>;
  activeProjectId: string;
} {
  const starter = createProjectWorkspace({
    id: 'starter-app',
    name: 'starter-app',
    source: 'sandbox',
    files: createDemoWorkspace(),
  });
  const weatherApi = createProjectWorkspace({
    id: 'weather-api',
    name: 'weather-api',
    source: 'sandbox',
    files: createSecondDemoProject(),
  });

  const projects = new Map<string, ProjectWorkspace>();
  projects.set(starter.id, starter);
  projects.set(weatherApi.id, weatherApi);
  return { projects, activeProjectId: starter.id };
}

export function getProjectSummaries(projects: Map<string, ProjectWorkspace>): ProjectSummary[] {
  return Array.from(projects.values()).map((proj) => ({
    id: proj.id,
    name: proj.name,
    source: proj.source,
    fileCount: proj.filePaths.length,
    filePaths: [...proj.filePaths],
    pendingCount: proj.pendingChanges.length,
    taskCount: proj.tasks.filter((t) => t.status !== 'done').length,
    ...(proj.githubRepo ? { githubRepo: proj.githubRepo } : {}),
    ...(proj.githubBranch ? { githubBranch: proj.githubBranch } : {}),
  }));
}

export function getActiveProject(
  projects: Map<string, ProjectWorkspace>,
  activeProjectId: string
): ProjectWorkspace {
  const active = projects.get(activeProjectId) || projects.values().next().value;
  if (!active) {
    const fallback = createProjectWorkspace({
      id: 'starter-app',
      name: 'starter-app',
      source: 'sandbox',
      files: createDemoWorkspace(),
    });
    projects.set(fallback.id, fallback);
    return fallback;
  }
  return active;
}

export function createNewProjectInMap(
  projects: Map<string, ProjectWorkspace>,
  name: string,
  template: 'empty' | 'ts-app' | 'api' = 'ts-app'
): ProjectWorkspace {
  const cleanName = sanitizeProjectName(name) || `project-${projects.size + 1}`;
  const files = createProjectTemplateFiles(cleanName, template);
  const project = createProjectWorkspace({
    name: cleanName,
    source: 'sandbox',
    files,
  });
  projects.set(project.id, project);
  return project;
}

export function deleteProjectFromMap(
  projects: Map<string, ProjectWorkspace>,
  activeProjectId: string,
  targetProjectId: string
): { nextActiveProjectId: string } {
  if (projects.size <= 1) {
    throw new Error('Неможливо видалити єдиний проєкт у кімнаті');
  }
  if (!projects.has(targetProjectId)) {
    throw new Error('Проєкт не знайдено');
  }
  projects.delete(targetProjectId);
  if (activeProjectId === targetProjectId || !projects.has(activeProjectId)) {
    const first = projects.values().next().value as ProjectWorkspace;
    return { nextActiveProjectId: first.id };
  }
  return { nextActiveProjectId: activeProjectId };
}
