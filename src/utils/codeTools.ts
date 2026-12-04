export interface CodeMetrics {
  lines: number;
  nonEmptyLines: number;
  commentLines: number;
  functions: number;
  branches: number;
  todos: number;
  maxNesting: number;
}

export interface ValidationIssue {
  ok: boolean;
  summary: string;
  line?: number;
}

export interface CodeSnippet {
  id: string;
  title: string;
  language: string;
  description: string;
  code: string;
}

export interface PromptTemplate {
  id: string;
  title: string;
  persona: 'genius' | 'architect' | 'security' | 'refactor' | 'tester';
  buildPrompt: (activeFile: string | null) => string;
}

export const BUILTIN_CODE_SNIPPETS: CodeSnippet[] = [
  {
    id: 'ts-safe-result',
    title: 'Result<T, E> безпечний тип',
    language: 'TypeScript',
    description: 'Типобезпечне повернення результату без неконтрольованих винятків',
    code: `export type SafeResult<T, E = string> =\n  | { ok: true; value: T }\n  | { ok: false; error: E };\n`,
  },
  {
    id: 'ts-retry-backoff',
    title: 'Async Retry з таймаутом',
    language: 'TypeScript',
    description: 'Повторна спроба мережевого запиту з експоненційною затримкою',
    code: `export async function retryAsync<T>(fn: () => Promise<T>, retries = 3): Promise<T> {\n  let lastErr: unknown;\n  for (let i = 0; i < retries; i++) {\n    try {\n      return await fn();\n    } catch (err) {\n      lastErr = err;\n      await new Promise((r) => setTimeout(r, 250 * 2 ** i));\n    }\n  }\n  throw lastErr;\n}\n`,
  },
  {
    id: 'node-test-aaa',
    title: 'Модульний тест (node:test)',
    language: 'TypeScript',
    description: 'Шаблон тесту за патерном Arrange-Act-Assert',
    code: `import test from 'node:test';\nimport assert from 'node:assert/strict';\n\ntest('перевіряє очікувану поведінку', () => {\n  const input = 'ok';\n  assert.equal(input.trim(), 'ok');\n});\n`,
  },
  {
    id: 'express-safe-route',
    title: 'Express-обробник з валідацією',
    language: 'TypeScript',
    description: 'Перевірка параметрів запиту та безпечний JSON-відгук',
    code: `app.post('/api/item', (req, res) => {\n  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';\n  if (name.length < 2 || name.length > 120) {\n    res.status(400).json({ error: 'Некоректна назва' });\n    return;\n  }\n  res.json({ ok: true, name });\n});\n`,
  },
];

export const PROMPT_TEMPLATES: PromptTemplate[] = [
  {
    id: 'tpl-security',
    title: 'Повний OWASP-аудит',
    persona: 'security',
    buildPrompt: (file) =>
      file
        ? `Перевір @${file} на XSS, інʼєкції, витік секретів, path traversal і запропонуй безпечні правки.`
        : 'Проведи повний аудит безпеки всіх файлів проєкту за OWASP Top 10.',
  },
  {
    id: 'tpl-bigo',
    title: 'Оптимізація Big-O',
    persona: 'refactor',
    buildPrompt: (file) =>
      file
        ? `Проаналізуй часову та просторову складність @${file} і оптимізуй вузькі місця через Map/Set.`
        : 'Знайди зайві вкладені цикли та запропонуй оптимізацію продуктивності.',
  },
  {
    id: 'tpl-tests',
    title: 'Покриття крайових тестів',
    persona: 'tester',
    buildPrompt: (file) =>
      file
        ? `Згенеруй модульні тести (node:test) для @${file}, включаючи порожні, граничні й невалідні дані.`
        : '/test',
  },
  {
    id: 'tpl-clean',
    title: 'Розділення модулів (SOLID)',
    persona: 'architect',
    buildPrompt: (file) =>
      file
        ? `Запропонуй як покращити структуру @${file} за принципами SOLID і суворою типізацією TypeScript.`
        : '/arch',
  },
];

export function calculateCodeMetrics(content: string): CodeMetrics {
  if (!content) {
    return {
      lines: 0,
      nonEmptyLines: 0,
      commentLines: 0,
      functions: 0,
      branches: 0,
      todos: 0,
      maxNesting: 0,
    };
  }

  const lines = content.split('\n');
  let nonEmptyLines = 0;
  let commentLines = 0;
  let functions = 0;
  let branches = 0;
  let todos = 0;
  let depth = 0;
  let maxNesting = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    nonEmptyLines++;

    if (
      trimmed.startsWith('//') ||
      trimmed.startsWith('/*') ||
      trimmed.startsWith('*') ||
      trimmed.startsWith('#')
    ) {
      commentLines++;
    }
    if (/(?:TODO|FIXME|HACK)\b/i.test(trimmed)) {
      todos++;
    }
    if (
      /\bfunction\b/.test(trimmed) ||
      /=>\s*\{/.test(trimmed) ||
      /\bdef\s+[a-zA-Z0-9_]+\(/.test(trimmed)
    ) {
      functions++;
    }
    const branchMatches = trimmed.match(/\b(if|else\s+if|for|while|switch|case|catch)\b|\?\s*[^:]+:/g);
    if (branchMatches) {
      branches += branchMatches.length;
    }

    for (const ch of trimmed) {
      if (ch === '{') {
        depth++;
        if (depth > maxNesting) maxNesting = depth;
      } else if (ch === '}') {
        depth = Math.max(0, depth - 1);
      }
    }
  }

  return {
    lines: lines.length,
    nonEmptyLines,
    commentLines,
    functions,
    branches,
    todos,
    maxNesting,
  };
}

export function formatSourceCode(content: string, language: string): string {
  const normalizedLineEndings = content.replace(/\r\n/g, '\n');

  if (language === 'JSON') {
    const parsed = JSON.parse(normalizedLineEndings);
    return JSON.stringify(parsed, null, 2) + '\n';
  }

  const rawLines = normalizedLineEndings.split('\n');
  const cleanedLines: string[] = [];
  let consecutiveBlanks = 0;

  for (const line of rawLines) {
    const rightTrimmed = line.replace(/[ \t]+$/g, '');
    if (rightTrimmed === '') {
      consecutiveBlanks++;
      if (consecutiveBlanks <= 1) {
        cleanedLines.push('');
      }
    } else {
      consecutiveBlanks = 0;
      const expandedTabs = rightTrimmed.replace(/^\t+/, (tabs) => '  '.repeat(tabs.length));
      cleanedLines.push(expandedTabs);
    }
  }

  while (cleanedLines.length > 0 && cleanedLines[cleanedLines.length - 1] === '') {
    cleanedLines.pop();
  }

  return cleanedLines.join('\n') + (cleanedLines.length > 0 ? '\n' : '');
}

export function validateSourceCode(content: string, language: string): ValidationIssue {
  if (language === 'JSON') {
    try {
      JSON.parse(content);
      return { ok: true, summary: 'JSON валідний — синтаксичних помилок не знайдено.' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Невірний формат JSON';
      return { ok: false, summary: `Помилка JSON: ${msg}` };
    }
  }

  const pairs: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
  const closing = new Set([')', ']', '}']);
  const stack: Array<{ ch: string; line: number }> = [];
  const lines = content.split('\n');

  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  let inBlockComment = false;

  for (let l = 0; l < lines.length; l++) {
    const line = lines[l];
    let inLineComment = false;

    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      const next = line[i + 1];
      const prev = i > 0 ? line[i - 1] : '';

      if (inLineComment) continue;
      if (inBlockComment) {
        if (ch === '*' && next === '/') {
          inBlockComment = false;
          i++;
        }
        continue;
      }

      if (!inSingle && !inDouble && !inBacktick) {
        if (ch === '/' && next === '/') {
          inLineComment = true;
          continue;
        }
        if (ch === '/' && next === '*') {
          inBlockComment = true;
          i++;
          continue;
        }
      }

      if (ch === "'" && !inDouble && !inBacktick && prev !== '\\') {
        inSingle = !inSingle;
        continue;
      }
      if (ch === '"' && !inSingle && !inBacktick && prev !== '\\') {
        inDouble = !inDouble;
        continue;
      }
      if (ch === '`' && !inSingle && !inDouble && prev !== '\\') {
        inBacktick = !inBacktick;
        continue;
      }

      if (inSingle || inDouble || inBacktick) continue;

      if (pairs[ch]) {
        stack.push({ ch, line: l + 1 });
      } else if (closing.has(ch)) {
        const last = stack.pop();
        if (!last || pairs[last.ch] !== ch) {
          return {
            ok: false,
            line: l + 1,
            summary: `Неузгоджена дужка "${ch}" на рядку ${l + 1}.`,
          };
        }
      }
    }

    inSingle = false;
    inDouble = false;
  }

  if (inBlockComment) {
    return { ok: false, summary: 'Незакритий багаторядковий коментар /* ... */.' };
  }
  if (inBacktick) {
    return { ok: false, summary: 'Незакритий шаблонний рядок (`...`).' };
  }
  if (stack.length > 0) {
    const unclosed = stack[stack.length - 1];
    return {
      ok: false,
      line: unclosed.line,
      summary: `Незакрита дужка "${unclosed.ch}" (рядок ${unclosed.line}).`,
    };
  }

  return {
    ok: true,
    summary: `Синтаксис ${language} перевірено: баланс дужок та блоків у нормі.`,
  };
}
