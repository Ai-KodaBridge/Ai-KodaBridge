import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  GitBranch,
  KeyRound,
  Loader2,
  Search,
  Star,
  UploadCloud,
  X,
} from 'lucide-react';
import type { GithubRepoSummary } from '../shared/types';

interface GitHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  githubConnected: boolean;
  githubHasToken: boolean;
  githubRepo?: string;
  githubBranch?: string;
  activeFilePath: string | null;
  filePaths: string[];
  onSearchRepos: (
    query: string
  ) => Promise<{ ok: boolean; repos: GithubRepoSummary[]; error?: string }>;
  onConnectGithub: (params: {
    repo: string;
    branch?: string;
    token?: string;
    clearToken?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  onImportRepo: (params: {
    repo: string;
    branch?: string;
    token?: string;
  }) => Promise<{ ok: boolean; importedCount?: number; error?: string }>;
  onCommitFile: (params: {
    repo?: string;
    branch?: string;
    path: string;
    message: string;
    token?: string;
  }) => Promise<{ ok: boolean; result?: { commitSha?: string; htmlUrl?: string }; error?: string }>;
}

export const GitHubModal: React.FC<GitHubModalProps> = ({
  isOpen,
  onClose,
  githubConnected,
  githubHasToken,
  githubRepo = '',
  githubBranch = 'main',
  activeFilePath,
  filePaths,
  onSearchRepos,
  onConnectGithub,
  onImportRepo,
  onCommitFile,
}) => {
  const [repoSlug, setRepoSlug] = useState(githubRepo);
  const [branch, setBranch] = useState(githubBranch || 'main');
  const [token, setToken] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [repos, setRepos] = useState<GithubRepoSummary[]>([]);
  const [searching, setSearching] = useState(false);
  const [importingRepo, setImportingRepo] = useState<string | null>(null);
  const [commitPath, setCommitPath] = useState(activeFilePath || filePaths[0] || '');
  const [commitMessage, setCommitMessage] = useState('Оновлено через KodaBridge');
  const [committing, setCommitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (githubRepo) setRepoSlug(githubRepo);
      if (githubBranch) setBranch(githubBranch);
      if (activeFilePath) setCommitPath(activeFilePath);
    }
  }, [isOpen, githubRepo, githubBranch, activeFilePath]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim() || searching) return;
    setSearching(true);
    setErrorMsg(null);
    const res = await onSearchRepos(searchQuery.trim());
    setSearching(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Не вдалося знайти репозиторії');
    } else {
      setRepos(res.repos);
    }
  };

  const handleSaveConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await onConnectGithub({
      repo: repoSlug.trim(),
      branch: branch.trim() || 'main',
      token: token.trim() || undefined,
    });
    if (!res.ok) {
      setErrorMsg(res.error || 'Помилка збереження налаштувань GitHub');
      return;
    }
    setToken('');
    setStatusMsg('Налаштування GitHub збережено в оперативній памʼяті сесії.');
  };

  const handleImport = async (targetRepo: string, targetBranch?: string) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setImportingRepo(targetRepo);
    const res = await onImportRepo({
      repo: targetRepo.trim(),
      branch: (targetBranch || branch).trim() || undefined,
      token: token.trim() || undefined,
    });
    setImportingRepo(null);
    if (!res.ok) {
      setErrorMsg(res.error || 'Не вдалося імпортувати репозиторій');
      return;
    }
    setRepoSlug(targetRepo.trim());
    setToken('');
    setStatusMsg(`Імпортовано ${res.importedCount ?? 0} файлів у новий окремий проєкт "${targetRepo}".`);
  };

  const handleCommit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commitPath.trim() || committing) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setCommitting(true);
    const res = await onCommitFile({
      repo: repoSlug.trim() || undefined,
      branch: branch.trim() || 'main',
      path: commitPath.trim(),
      message: commitMessage.trim() || `Оновлено ${commitPath.trim()} через KodaBridge`,
      token: token.trim() || undefined,
    });
    setCommitting(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Помилка запису в GitHub');
      return;
    }
    setToken('');
    setStatusMsg(
      `Файл ${commitPath} успішно закомічено в ${repoSlug || githubRepo}${
        res.result?.commitSha ? ` (${res.result.commitSha.slice(0, 7)})` : ''
      }!`
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Інтеграція з GitHub"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[var(--kb-surface)] border border-[var(--kb-border)] shadow-2xl p-5 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--kb-border)]">
          <div className="flex items-center gap-2">
            <FolderGit2 className="w-5 h-5 text-[var(--kb-accent-text)]" />
            <div>
              <h2 className="text-base font-bold text-[var(--kb-text)]">GitHub Проєкти та Коміти</h2>
              <p className="text-xs text-[var(--kb-text-muted)]">
                Імпортуйте репозиторії як ізольовані проєкти та дозвольте ШІ читати й записувати файли напряму в GitHub.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити вікно GitHub"
            className="p-1.5 rounded-lg text-[var(--kb-text-muted)] hover:text-[var(--kb-text)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {statusMsg && (
          <div className="p-3 rounded-xl bg-[var(--kb-success-soft)] border border-[var(--kb-success-border)] text-xs text-[var(--kb-success)] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-[var(--kb-danger-soft)] border border-[var(--kb-danger-border)] text-xs text-[var(--kb-danger-text)]">
            {errorMsg}
          </div>
        )}

        {/* Section 1: Connect Repo & Ephemeral Token */}
        <form onSubmit={handleSaveConnection} className="p-3.5 rounded-xl bg-[var(--kb-bg)] border border-[var(--kb-border)] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--kb-text)] flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[var(--kb-accent-text)]" />
              <span>Репозиторій та токен доступу</span>
            </span>
            <span className="text-[11px] text-[var(--kb-text-muted)]">
              {githubHasToken ? 'Токен активний у сесії' : 'Лише читання (без токена)'}
              {githubConnected && githubRepo ? ` · ${githubRepo}` : ''}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={repoSlug}
              onChange={(e) => setRepoSlug(e.target.value)}
              placeholder="owner/repo (напр. vitejs/vite)"
              aria-label="Репозиторій GitHub"
              className="sm:col-span-2 px-3 py-2 text-xs font-mono bg-[var(--kb-surface)] border border-[var(--kb-border)] focus:border-[var(--kb-accent)] rounded-lg text-[var(--kb-text)] outline-none"
            />
            <div className="flex items-center gap-1 px-2.5 py-2 bg-[var(--kb-surface)] border border-[var(--kb-border)] rounded-lg">
              <GitBranch className="w-3.5 h-3.5 text-[var(--kb-text-muted)] shrink-0" />
              <input
                type="text"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="main"
                aria-label="Гілка GitHub"
                className="w-full text-xs font-mono bg-transparent text-[var(--kb-text)] outline-none"
              />
            </div>
          </div>

          <input
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="GitHub Personal Access Token (для запису та приватних репо, не зберігається в браузері)"
            aria-label="GitHub токен"
            className="w-full px-3 py-2 text-xs font-mono bg-[var(--kb-surface)] border border-[var(--kb-border)] focus:border-[var(--kb-accent)] rounded-lg text-[var(--kb-text)] outline-none"
          />

          <div className="flex flex-wrap items-center justify-end gap-2">
            {githubHasToken && (
              <button
                type="button"
                onClick={() => onConnectGithub({ repo: repoSlug.trim(), branch, clearToken: true })}
                className="px-3 py-1.5 text-xs text-[var(--kb-danger)] hover:underline cursor-pointer"
              >
                Очистити токен
              </button>
            )}
            <button
              type="submit"
              className="px-3 py-1.5 text-xs font-medium bg-[var(--kb-elevated)] border border-[var(--kb-border)] text-[var(--kb-text)] rounded-lg cursor-pointer"
            >
              Зберегти параметри
            </button>
            <button
              type="button"
              disabled={!repoSlug.trim() || importingRepo !== null}
              onClick={() => handleImport(repoSlug, branch)}
              className="px-3 py-1.5 text-xs font-semibold bg-[var(--kb-accent)] hover:bg-[var(--kb-accent-hover)] disabled:opacity-40 text-[var(--kb-on-accent)] rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              {importingRepo === repoSlug ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FolderGit2 className="w-3.5 h-3.5" />
              )}
              <span>Імпортувати як проєкт</span>
            </button>
          </div>
        </form>

        {/* Section 2: Search Public Repositories */}
        <div className="space-y-2.5">
          <form onSubmit={handleSearch} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[var(--kb-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Знайти репозиторій на GitHub (напр. typescript starter, express api)..."
                aria-label="Пошук репозиторіїв на GitHub"
                className="w-full pl-8 pr-3 py-2 text-xs bg-[var(--kb-bg)] border border-[var(--kb-border)] focus:border-[var(--kb-accent)] rounded-lg text-[var(--kb-text)] outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={searching || !searchQuery.trim()}
              className="px-3.5 py-2 text-xs font-semibold bg-[var(--kb-elevated)] border border-[var(--kb-border)] text-[var(--kb-text)] rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
              <span>Пошук</span>
            </button>
          </form>

          {repos.length > 0 && (
            <div className="max-h-52 overflow-y-auto space-y-2 pr-1">
              {repos.map((r) => (
                <div
                  key={r.fullName}
                  className="p-3 rounded-xl bg-[var(--kb-bg)] border border-[var(--kb-border)] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-semibold text-[var(--kb-text)] truncate">
                        {r.fullName}
                      </span>
                      <span className="text-[11px] text-[var(--kb-text-muted)] inline-flex items-center gap-0.5 shrink-0">
                        <Star className="w-3 h-3 text-[var(--kb-warning)]" />
                        {r.stars}
                      </span>
                      {r.language && (
                        <span className="text-[10px] font-mono text-[var(--kb-accent-text)] shrink-0">
                          {r.language}
                        </span>
                      )}
                    </div>
                    {r.description && (
                      <p className="text-[11px] text-[var(--kb-text-muted)] line-clamp-1">
                        {r.description}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1.5 text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]"
                      title="Відкрити на GitHub"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      disabled={importingRepo !== null}
                      onClick={() => handleImport(r.fullName, r.defaultBranch)}
                      className="px-2.5 py-1 text-[11px] font-semibold bg-[var(--kb-accent-soft)] border border-[var(--kb-accent-border)] text-[var(--kb-accent-text)] rounded-lg cursor-pointer"
                    >
                      {importingRepo === r.fullName ? 'Завантаження...' : 'Імпорт'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Section 3: Commit Active / Selected File to GitHub */}
        <form onSubmit={handleCommit} className="p-3.5 rounded-xl bg-[var(--kb-bg)] border border-[var(--kb-border)] space-y-2.5">
          <div className="text-xs font-semibold text-[var(--kb-text)] flex items-center gap-1.5">
            <UploadCloud className="w-3.5 h-3.5 text-[var(--kb-accent-text)]" />
            <span>Записати (Commit) файл у GitHub</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              value={commitPath}
              onChange={(e) => setCommitPath(e.target.value)}
              aria-label="Файл для коміту"
              className="px-2.5 py-2 text-xs font-mono bg-[var(--kb-surface)] border border-[var(--kb-border)] rounded-lg text-[var(--kb-text)] outline-none"
            >
              {filePaths.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder="Повідомлення коміту..."
              aria-label="Повідомлення коміту"
              className="px-2.5 py-2 text-xs bg-[var(--kb-surface)] border border-[var(--kb-border)] rounded-lg text-[var(--kb-text)] outline-none"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={committing || !commitPath}
              className="px-4 py-1.5 text-xs font-semibold bg-[var(--kb-accent)] hover:bg-[var(--kb-accent-hover)] disabled:opacity-40 text-[var(--kb-on-accent)] rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              {committing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}
              <span>Закомітити в GitHub</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
