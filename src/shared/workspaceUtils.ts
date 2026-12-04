import type { DiffLine, FileTreeNode, SearchMatch } from './types';

export function normalizeWorkspacePath(inputPath: string): string {
  const cleaned = inputPath
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/')
    .trim();

  const segments = cleaned.split('/').filter((seg) => seg !== '' && seg !== '.');
  const resolved: string[] = [];
  for (const seg of segments) {
    if (seg === '..') {
      throw new Error('Неприпустимий шлях за межами робочої папки');
    }
    resolved.push(seg);
  }
  return resolved.join('/');
}

export function isSafeRelativePath(inputPath: string): boolean {
  if (!inputPath || typeof inputPath !== 'string') return false;
  if (inputPath.includes('\0')) return false;
  if (/^[a-zA-Z]:/.test(inputPath)) return false;
  try {
    const normalized = normalizeWorkspacePath(inputPath);
    return normalized.length > 0;
  } catch {
    return false;
  }
}

export function buildFileTree(paths: string[]): FileTreeNode[] {
  const root: FileTreeNode[] = [];

  for (const rawPath of paths) {
    if (!isSafeRelativePath(rawPath)) continue;
    const normalized = normalizeWorkspacePath(rawPath);
    const parts = normalized.split('/');
    let currentLevel = root;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isFile = i === parts.length - 1;
      const currentPath = parts.slice(0, i + 1).join('/');

      let existing = currentLevel.find(
        (node) => node.name === part && node.type === (isFile ? 'file' : 'folder')
      );

      if (!existing) {
        existing = {
          name: part,
          path: currentPath,
          type: isFile ? 'file' : 'folder',
          ...(isFile ? {} : { children: [] }),
        };
        currentLevel.push(existing);
      }

      if (!isFile && existing.children) {
        currentLevel = existing.children;
      }
    }
  }

  const sortNodes = (nodes: FileTreeNode[]): FileTreeNode[] => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) {
        return a.type === 'folder' ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
    for (const node of nodes) {
      if (node.children) {
        sortNodes(node.children);
      }
    }
    return nodes;
  };

  return sortNodes(root);
}

export function computeLineDiff(before: string, after: string): DiffLine[] {
  const oldLines = before === '' ? [] : before.split('\n');
  const newLines = after === '' ? [] : after.split('\n');

  const m = oldLines.length;
  const n = newLines.length;

  // Fallback for very large files to stay O(n)
  if (m * n > 250000) {
    const result: DiffLine[] = [];
    oldLines.forEach((line, idx) => {
      result.push({ type: 'removed', oldLine: idx + 1, newLine: null, content: line });
    });
    newLines.forEach((line, idx) => {
      result.push({ type: 'added', oldLine: null, newLine: idx + 1, content: line });
    });
    return result;
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (oldLines[i] === newLines[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const diff: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let oldNum = 1;
  let newNum = 1;

  while (i < m && j < n) {
    if (oldLines[i] === newLines[j]) {
      diff.push({
        type: 'context',
        oldLine: oldNum++,
        newLine: newNum++,
        content: oldLines[i],
      });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      diff.push({
        type: 'removed',
        oldLine: oldNum++,
        newLine: null,
        content: oldLines[i],
      });
      i++;
    } else {
      diff.push({
        type: 'added',
        oldLine: null,
        newLine: newNum++,
        content: newLines[j],
      });
      j++;
    }
  }

  while (i < m) {
    diff.push({
      type: 'removed',
      oldLine: oldNum++,
      newLine: null,
      content: oldLines[i++],
    });
  }

  while (j < n) {
    diff.push({
      type: 'added',
      oldLine: null,
      newLine: newNum++,
      content: newLines[j++],
    });
  }

  return diff;
}

export function formatPairingCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function isValidPairingCode(code: string): boolean {
  return /^[A-Z0-9]{6}$/.test(code);
}

export function generatePairingCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < 6; i++) {
    result += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return result;
}

export function detectLanguage(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'ts':
    case 'tsx':
    case 'mts':
    case 'cts':
      return 'TypeScript';
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'cjs':
      return 'JavaScript';
    case 'json':
      return 'JSON';
    case 'css':
    case 'scss':
      return 'CSS';
    case 'html':
    case 'htm':
    case 'svg':
    case 'xml':
      return 'HTML';
    case 'md':
    case 'mdx':
      return 'Markdown';
    case 'py':
      return 'Python';
    case 'go':
      return 'Go';
    case 'rs':
      return 'Rust';
    case 'sql':
      return 'SQL';
    case 'yml':
    case 'yaml':
      return 'YAML';
    case 'sh':
    case 'bash':
    case 'zsh':
      return 'Bash';
    case 'toml':
      return 'TOML';
    default:
      return 'Text';
  }
}

export function searchWorkspaceFiles(
  files: Record<string, string>,
  query: string,
  maxMatches = 40
): SearchMatch[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];

  const matches: SearchMatch[] = [];
  for (const [path, content] of Object.entries(files)) {
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].toLowerCase().includes(needle)) {
        matches.push({
          path,
          line: i + 1,
          preview: lines[i].trim().slice(0, 140),
        });
        if (matches.length >= maxMatches) {
          return matches;
        }
      }
    }
  }
  return matches;
}

export interface ParsedAiAction {
  type: 'tool' | 'final';
  toolName?:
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
  args?: Record<string, unknown>;
  text?: string;
}

const ALLOWED_AI_TOOLS = new Set([
  'list_files',
  'read_file',
  'edit_file',
  'create_file',
  'delete_file',
  'search_in_files',
  'web_search',
  'browse_url',
  'github_search',
  'github_read',
  'github_write',
]);

export function parseAiActionFromText(raw: string): ParsedAiAction {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { type: 'final', text: 'Готово.' };
  }

  const candidates: string[] = [trimmed];
  const fencedMatches = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/gi);
  if (fencedMatches) {
    for (const block of fencedMatches) {
      const inner = block.replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
      if (inner) candidates.unshift(inner);
    }
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>;
      if (parsed && typeof parsed.tool === 'string' && ALLOWED_AI_TOOLS.has(parsed.tool)) {
        return {
          type: 'tool',
          toolName: parsed.tool as ParsedAiAction['toolName'],
          args: (parsed.args && typeof parsed.args === 'object'
            ? parsed.args
            : {}) as Record<string, unknown>,
        };
      }
      if (parsed && typeof parsed.final === 'string') {
        return { type: 'final', text: parsed.final };
      }
      if (parsed && typeof parsed.answer === 'string') {
        return { type: 'final', text: parsed.answer };
      }
    } catch {
      // Not JSON
    }
  }

  return { type: 'final', text: trimmed };
}

export function extractMentionedFilesFromPrompt(
  prompt: string,
  availablePaths: string[]
): string[] {
  const availableSet = new Set(availablePaths);
  const found: string[] = [];
  const matches = prompt.matchAll(/@([a-zA-Z0-9_./-]+)/g);
  for (const match of matches) {
    const candidate = match[1].replace(/[.,;:!?]+$/, '');
    if (availableSet.has(candidate) && !found.includes(candidate)) {
      found.push(candidate);
    } else {
      const byBasename = availablePaths.find(
        (p) => p.split('/').pop()?.toLowerCase() === candidate.toLowerCase()
      );
      if (byBasename && !found.includes(byBasename)) {
        found.push(byBasename);
      }
    }
    if (found.length >= 6) break;
  }
  return found;
}

export function expandSlashCommand(
  rawPrompt: string,
  activeFilePath: string | null
): { command: string | null; text: string; suggestedPersona?: 'genius' | 'architect' | 'security' | 'refactor' | 'tester' } {
  const trimmed = rawPrompt.trim();
  const targetLabel = activeFilePath ? ` у файлі ${activeFilePath}` : ' у проєкті';

  if (/^\/review\b/i.test(trimmed)) {
    const rest = trimmed.replace(/^\/review\b\s*/i, '');
    return {
      command: '/review',
      suggestedPersona: 'security',
      text: rest
        ? `Проведи глибоке код-ревʼю та перевірку безпеки (OWASP Top 10, типи, крайові випадки): ${rest}`
        : `Проведи глибоке код-ревʼю та аудит безпеки (OWASP, помилки логіки, типізація)${targetLabel}.`,
    };
  }
  if (/^\/fix\b/i.test(trimmed)) {
    const rest = trimmed.replace(/^\/fix\b\s*/i, '');
    return {
      command: '/fix',
      suggestedPersona: 'genius',
      text: rest
        ? `Знайди та виправ помилку (запропонуй правку в Diff): ${rest}`
        : `Знайди потенційні баги${targetLabel} та запропонуй безпечне виправлення.`,
    };
  }
  if (/^\/test\b/i.test(trimmed)) {
    const rest = trimmed.replace(/^\/test\b\s*/i, '');
    return {
      command: '/test',
      suggestedPersona: 'tester',
      text: rest
        ? `Напиши надійні модульні тести (node:test): ${rest}`
        : `Напиши модульні тести (node:test + assert/strict) з граничними випадками${targetLabel}.`,
    };
  }
  if (/^\/refactor\b/i.test(trimmed)) {
    const rest = trimmed.replace(/^\/refactor\b\s*/i, '');
    return {
      command: '/refactor',
      suggestedPersona: 'refactor',
      text: rest
        ? `Зроби рефакторинг за Clean Architecture та SOLID: ${rest}`
        : `Проведи рефакторинг${targetLabel} за принципами SOLID, суворої типізації й чистого коду.`,
    };
  }
  if (/^\/arch\b/i.test(trimmed)) {
    const rest = trimmed.replace(/^\/arch\b\s*/i, '');
    return {
      command: '/arch',
      suggestedPersona: 'architect',
      text: rest
        ? `Спроєктуй архітектуру рішення: ${rest}`
        : `Проаналізуй поточну архітектуру проєкту, модулі та запропонуй покращення масштабованості.`,
    };
  }
  if (/^\/explain\b/i.test(trimmed)) {
    const rest = trimmed.replace(/^\/explain\b\s*/i, '');
    return {
      command: '/explain',
      suggestedPersona: 'genius',
      text: rest
        ? `Детально поясни архітектуру і логіку: ${rest}`
        : `Детально поясни призначення, потоки даних і ключові функції${targetLabel}.`,
    };
  }

  return { command: null, text: trimmed };
}

export function isValidGithubRepoSlug(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return /^[a-zA-Z0-9_.-]{1,39}\/[a-zA-Z0-9_.-]{1,100}$/.test(trimmed);
}

export function sanitizeGithubBranch(raw: string | undefined | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.length > 100) return 'main';
  return /^[a-zA-Z0-9_./-]+$/.test(trimmed) && !trimmed.includes('..') ? trimmed : 'main';
}

export function sanitizeProjectName(raw: string): string {
  const cleaned = raw.replace(/[\r\n\t\0<>]/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.slice(0, 48);
}

export function buildJsonToolSystemPrompt(
  memoryBlock?: string,
  knowledgeBlock?: string
): string {
  const knowledgeSection = knowledgeBlock ? `\n\n${knowledgeBlock}` : '';
  const memorySection = memoryBlock ? `\n\n${memoryBlock}` : '';
  return `Ти — KodaBridge, ШІ-помічник рівня Senior Principal Software Engineer із довготривалою памʼяттю. Відповідай мовою запиту (переважно українською), чітко, структуровано і з практичним кодом у Markdown-блоках (\`\`\`ts ... \`\`\`).
У тебе є доступ до файлів користувача на ПК через JSON-команди (редагування автоматично потрапляють у вікно порівняння Diff для підтвердження користувачем).
Щоб викликати інструмент, поверни ТІЛЬКИ валідний JSON без зайвого тексту:
{"tool":"list_files","args":{}}
{"tool":"read_file","args":{"path":"src/utils/math.ts"}}
{"tool":"edit_file","args":{"path":"src/utils/math.ts","newContent":"...повний оновлений вміст файлу...","summary":"Короткий опис змін"}}
{"tool":"create_file","args":{"path":"src/new.ts","content":"...вміст...","summary":"Створено файл"}}
{"tool":"delete_file","args":{"path":"src/old.ts","summary":"Видалено файл"}}
{"tool":"search_in_files","args":{"query":"текст пошуку"}}
{"tool":"web_search","args":{"query":"пошуковий запит в інтернеті"}}
{"tool":"browse_url","args":{"url":"https://example.com/docs"}}
{"tool":"github_search","args":{"query":"react router typescript"}}
{"tool":"github_read","args":{"repo":"owner/repo","path":"README.md","branch":"main"}}
{"tool":"github_write","args":{"repo":"owner/repo","path":"src/index.ts","content":"...вміст...","message":"Оновлено файл через KodaBridge","branch":"main"}}

Правила інженерної якості:
1. Перед редагуванням файлу спершу виклич read_file щоб знати точний поточний вміст.
2. Пиши чистий, типобезпечний, модульний код без вразливостей (OWASP Top 10: без eval, raw HTML, SQL-конкатенацій, секретів у коді та виходу за межі директорії).
3. Коли все готово і можна дати фінальну відповідь користувачу — поверни звичайний структурований Markdown (НЕ JSON) з коротким підсумком.
4. Якщо під час діалогу ти дізнався важливе правило, стиль коду або факт про проєкт/користувача для майбутніх сесій, додай в кінці фінальної відповіді один рядок: [[LEARN: коротке речення-правило]].${knowledgeSection}${memorySection}`;
}

