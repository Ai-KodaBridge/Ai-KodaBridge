import type { GithubRepoSummary } from '../shared/types.ts';
import {
  isSafeRelativePath,
  isValidGithubRepoSlug,
  normalizeWorkspacePath,
  sanitizeGithubBranch,
} from '../shared/workspaceUtils.ts';

const GITHUB_API_BASE = 'https://api.github.com';
const SKIP_PATH_PREFIXES = ['node_modules/', 'dist/', 'build/', '.git/', '.next/', 'coverage/'];
const SKIP_EXTENSIONS = /\.(png|jpg|jpeg|gif|webp|ico|svg|woff2?|ttf|eot|pdf|zip|tar|gz|exe|dll|so|dylib|mp3|mp4|mov|lockb)$/i;

function buildGithubHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'KodaBridge-IDE/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const cleanToken = (token || '').trim();
  if (cleanToken) {
    headers.Authorization = `Bearer ${cleanToken}`;
  }
  return headers;
}

export function assertValidGithubRepo(repoSlug: string): { owner: string; repo: string; slug: string } {
  if (!isValidGithubRepoSlug(repoSlug)) {
    throw new Error('Невірний формат репозиторію. Очікується owner/repo (наприклад, vercel/next.js)');
  }
  const slug = repoSlug.trim();
  const [owner, repo] = slug.split('/');
  return { owner, repo, slug };
}

export function encodeGithubFilePath(relPath: string): string {
  const normalized = normalizeWorkspacePath(relPath);
  return normalized.split('/').map(encodeURIComponent).join('/');
}

export function shouldImportGithubBlob(path: string, sizeBytes?: number): boolean {
  if (!isSafeRelativePath(path)) return false;
  const lower = path.toLowerCase();
  if (SKIP_PATH_PREFIXES.some((prefix) => lower.startsWith(prefix) || lower.includes(`/${prefix}`))) {
    return false;
  }
  if (SKIP_EXTENSIONS.test(lower)) return false;
  if (typeof sizeBytes === 'number' && sizeBytes > 180_000) return false;
  return true;
}

async function githubFetch(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function readGithubError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { message?: string };
    if (data?.message) return `${data.message} (${res.status})`;
  } catch {
    // ignore parse error
  }
  return `GitHub API помилка (${res.status})`;
}

export async function searchGithubRepos(
  query: string,
  token?: string
): Promise<GithubRepoSummary[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];
  const url = `${GITHUB_API_BASE}/search/repositories?q=${encodeURIComponent(cleanQuery)}&sort=stars&per_page=8`;
  const res = await githubFetch(url, {
    method: 'GET',
    headers: buildGithubHeaders(token),
  });
  if (!res.ok) {
    throw new Error(await readGithubError(res));
  }
  const data = (await res.json()) as {
    items?: Array<{
      full_name: string;
      description: string | null;
      stargazers_count: number;
      default_branch: string;
      html_url: string;
      language: string | null;
      private: boolean;
    }>;
  };
  return (data.items || []).map((item) => ({
    fullName: item.full_name,
    description: item.description || '',
    stars: item.stargazers_count || 0,
    defaultBranch: item.default_branch || 'main',
    url: item.html_url,
    language: item.language || null,
    isPrivate: Boolean(item.private),
  }));
}

export async function getGithubRepoInfo(
  repoSlug: string,
  token?: string
): Promise<{ defaultBranch: string; description: string; stars: number; isPrivate: boolean }> {
  const { owner, repo } = assertValidGithubRepo(repoSlug);
  const url = `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const res = await githubFetch(url, {
    method: 'GET',
    headers: buildGithubHeaders(token),
  });
  if (!res.ok) {
    throw new Error(await readGithubError(res));
  }
  const data = (await res.json()) as {
    default_branch?: string;
    description?: string | null;
    stargazers_count?: number;
    private?: boolean;
  };
  return {
    defaultBranch: sanitizeGithubBranch(data.default_branch),
    description: data.description || '',
    stars: data.stargazers_count || 0,
    isPrivate: Boolean(data.private),
  };
}

export async function readGithubFile(
  repoSlug: string,
  filePath: string,
  branch?: string,
  token?: string
): Promise<{ path: string; branch: string; content: string; sha: string; htmlUrl?: string }> {
  const { owner, repo } = assertValidGithubRepo(repoSlug);
  const cleanPath = normalizeWorkspacePath(filePath);
  const cleanBranch = sanitizeGithubBranch(branch);
  const encodedPath = encodeGithubFilePath(cleanPath);

  const url = `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/contents/${encodedPath}?ref=${encodeURIComponent(cleanBranch)}`;

  const res = await githubFetch(url, {
    method: 'GET',
    headers: buildGithubHeaders(token),
  });
  if (!res.ok) {
    throw new Error(await readGithubError(res));
  }

  const data = (await res.json()) as {
    type?: string;
    content?: string;
    encoding?: string;
    sha?: string;
    html_url?: string;
  };
  if (data.type && data.type !== 'file') {
    throw new Error(`Шлях ${cleanPath} є папкою, а не файлом`);
  }
  const rawBase64 = (data.content || '').replace(/\n/g, '');
  const content =
    data.encoding === 'base64'
      ? Buffer.from(rawBase64, 'base64').toString('utf8')
      : data.content || '';

  return {
    path: cleanPath,
    branch: cleanBranch,
    content,
    sha: data.sha || '',
    htmlUrl: data.html_url,
  };
}

export async function fetchGithubRepoTree(
  repoSlug: string,
  requestedBranch?: string,
  token?: string,
  maxFiles = 40
): Promise<{ branch: string; files: Record<string, string>; truncated: boolean }> {
  const { owner, repo } = assertValidGithubRepo(repoSlug);
  let branch = requestedBranch ? sanitizeGithubBranch(requestedBranch) : '';
  if (!branch) {
    const info = await getGithubRepoInfo(repoSlug, token);
    branch = info.defaultBranch;
  }

  const treeUrl = `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/git/trees/${encodeURIComponent(branch)}?recursive=1`;

  const treeRes = await githubFetch(treeUrl, {
    method: 'GET',
    headers: buildGithubHeaders(token),
  });
  if (!treeRes.ok) {
    throw new Error(await readGithubError(treeRes));
  }

  const treeData = (await treeRes.json()) as {
    tree?: Array<{ path: string; type: string; size?: number }>;
    truncated?: boolean;
  };

  const candidates = (treeData.tree || [])
    .filter((entry) => entry.type === 'blob' && shouldImportGithubBlob(entry.path, entry.size))
    .sort((a, b) => {
      // Prioritize README, package.json, and shallow source files
      const priority = (p: string) => {
        if (/^readme\.md$/i.test(p)) return 0;
        if (/^package\.json$/i.test(p)) return 1;
        return 2 + p.split('/').length;
      };
      return priority(a.path) - priority(b.path) || a.path.localeCompare(b.path);
    });

  const selected = candidates.slice(0, maxFiles);
  const files: Record<string, string> = {};

  for (let i = 0; i < selected.length; i += 6) {
    const batch = selected.slice(i, i + 6);
    const loaded = await Promise.all(
      batch.map(async (entry) => {
        try {
          const file = await readGithubFile(repoSlug, entry.path, branch, token);
          return file;
        } catch {
          return null;
        }
      })
    );
    for (const file of loaded) {
      if (file) files[file.path] = file.content;
    }
  }

  return {
    branch,
    files,
    truncated: Boolean(treeData.truncated) || candidates.length > maxFiles,
  };
}

export async function writeGithubFile(
  repoSlug: string,
  filePath: string,
  content: string,
  commitMessage: string,
  branch?: string,
  token?: string
): Promise<{ path: string; branch: string; commitSha: string; htmlUrl?: string }> {
  const cleanToken = (token || '').trim();
  if (!cleanToken) {
    throw new Error(
      'Для запису та редагування файлів на GitHub потрібен Personal Access Token (PAT) у налаштуваннях GitHub або GITHUB_TOKEN.'
    );
  }

  const { owner, repo } = assertValidGithubRepo(repoSlug);
  const cleanPath = normalizeWorkspacePath(filePath);
  const cleanBranch = sanitizeGithubBranch(branch);
  const encodedPath = encodeGithubFilePath(cleanPath);
  const safeMessage = (commitMessage || `Оновлено ${cleanPath} через KodaBridge`).trim().slice(0, 200);

  let existingSha: string | undefined;
  try {
    const existing = await readGithubFile(repoSlug, cleanPath, cleanBranch, cleanToken);
    if (existing.sha) existingSha = existing.sha;
  } catch {
    // New file creation if not found
  }

  const url = `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
    repo
  )}/contents/${encodedPath}`;

  const res = await githubFetch(url, {
    method: 'PUT',
    headers: {
      ...buildGithubHeaders(cleanToken),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: safeMessage,
      content: Buffer.from(content, 'utf8').toString('base64'),
      branch: cleanBranch,
      ...(existingSha ? { sha: existingSha } : {}),
    }),
  });

  if (!res.ok) {
    throw new Error(await readGithubError(res));
  }

  const data = (await res.json()) as {
    content?: { html_url?: string };
    commit?: { sha?: string };
  };

  return {
    path: cleanPath,
    branch: cleanBranch,
    commitSha: data.commit?.sha || '',
    htmlUrl: data.content?.html_url,
  };
}
