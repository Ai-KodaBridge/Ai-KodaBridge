import type { SearchMatch } from '../shared/types';
import { normalizeWorkspacePath } from '../shared/workspaceUtils';

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  '.cache',
  '.turbo',
  'coverage',
]);

const MAX_READ_BYTES = 512 * 1024;

interface DirectoryPickerWindow extends Window {
  showDirectoryPicker?: (options?: { mode?: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle>;
}

export function supportsBrowserDirectoryPicker(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as DirectoryPickerWindow;
  return typeof win.showDirectoryPicker === 'function';
}

export async function pickLocalDirectory(): Promise<FileSystemDirectoryHandle> {
  const win = window as DirectoryPickerWindow;
  if (typeof win.showDirectoryPicker !== 'function') {
    throw new Error(
      'Ваш браузер або вбудоване вікно блокує прямий доступ до папок. Використайте локальний PC-агент у терміналі — це працює скрізь!'
    );
  }
  return await win.showDirectoryPicker({ mode: 'readwrite' });
}

export async function listDirectoryFiles(
  rootHandle: FileSystemDirectoryHandle
): Promise<string[]> {
  const results: string[] = [];

  async function walk(dir: FileSystemDirectoryHandle, prefix: string) {
    for await (const [name, handle] of (dir as unknown as { entries: () => AsyncIterable<[string, FileSystemHandle]> }).entries()) {
      if (IGNORED_DIRS.has(name)) continue;
      const rel = prefix ? `${prefix}/${name}` : name;
      if (handle.kind === 'directory') {
        await walk(handle as FileSystemDirectoryHandle, rel);
      } else if (handle.kind === 'file') {
        results.push(rel);
      }
      if (results.length >= 1200) return;
    }
  }

  await walk(rootHandle, '');
  return results.sort();
}

async function resolveFileHandle(
  rootHandle: FileSystemDirectoryHandle,
  rawPath: string,
  createMissing: boolean
): Promise<FileSystemFileHandle> {
  const safePath = normalizeWorkspacePath(rawPath);
  const parts = safePath.split('/');
  let dir = rootHandle;
  for (let i = 0; i < parts.length - 1; i++) {
    dir = await dir.getDirectoryHandle(parts[i], { create: createMissing });
  }
  return await dir.getFileHandle(parts[parts.length - 1], { create: createMissing });
}

export async function readLocalDirectoryFile(
  rootHandle: FileSystemDirectoryHandle,
  rawPath: string
): Promise<string> {
  const fileHandle = await resolveFileHandle(rootHandle, rawPath, false);
  const file = await fileHandle.getFile();
  if (file.size > MAX_READ_BYTES) {
    throw new Error(`Файл завеликий (${file.size} байт)`);
  }
  return await file.text();
}

export async function writeLocalDirectoryFile(
  rootHandle: FileSystemDirectoryHandle,
  rawPath: string,
  content: string,
  createMissing: boolean
): Promise<string[]> {
  const fileHandle = await resolveFileHandle(rootHandle, rawPath, createMissing);
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
  return await listDirectoryFiles(rootHandle);
}

export async function deleteLocalDirectoryFile(
  rootHandle: FileSystemDirectoryHandle,
  rawPath: string
): Promise<string[]> {
  const safePath = normalizeWorkspacePath(rawPath);
  const parts = safePath.split('/');
  let dir = rootHandle;
  for (let i = 0; i < parts.length - 1; i++) {
    dir = await dir.getDirectoryHandle(parts[i], { create: false });
  }
  await dir.removeEntry(parts[parts.length - 1]);
  return await listDirectoryFiles(rootHandle);
}

export async function searchLocalDirectoryFiles(
  rootHandle: FileSystemDirectoryHandle,
  query: string
): Promise<SearchMatch[]> {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const files = await listDirectoryFiles(rootHandle);
  const matches: SearchMatch[] = [];

  for (const rel of files) {
    try {
      const content = await readLocalDirectoryFile(rootHandle, rel);
      const lines = content.split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].toLowerCase().includes(needle)) {
          matches.push({
            path: rel,
            line: i + 1,
            preview: lines[i].trim().slice(0, 140),
          });
          if (matches.length >= 40) return matches;
        }
      }
    } catch {
      // Skip unreadable or oversized files
    }
  }
  return matches;
}
