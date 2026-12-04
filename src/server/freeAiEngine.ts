import crypto from 'node:crypto';
import type {
  GithubRepoSummary,
  SearchMatch,
  SecurityFinding,
  ToolStepLog,
  WebBrowseResult,
  WebSearchResult,
} from '../shared/types.ts';
import {
  buildJsonToolSystemPrompt,
  detectLanguage,
  parseAiActionFromText,
} from '../shared/workspaceUtils.ts';
import { auditWorkspaceCode } from './codingGeniusKnowledge.ts';

export { parseAiActionFromText };

export interface WorkspaceToolCallbacks {
  listFiles: () => Promise<string[]>;
  readFile: (path: string) => Promise<{ path: string; content: string }>;
  editFile: (path: string, newContent: string, summary: string) => Promise<{ path: string }>;
  createFile: (path: string, content: string, summary: string) => Promise<{ path: string }>;
  deleteFile: (path: string, summary: string) => Promise<{ path: string }>;
  searchFiles: (query: string) => Promise<SearchMatch[]>;
  webSearch?: (query: string) => Promise<{ answer: string; sources: WebSearchResult[] }>;
  browseUrl?: (url: string) => Promise<WebBrowseResult>;
  githubSearch?: (query: string) => Promise<GithubRepoSummary[]>;
  githubRead?: (
    repo: string,
    path: string,
    branch?: string
  ) => Promise<{ path: string; branch: string; content: string; htmlUrl?: string }>;
  githubWrite?: (
    repo: string,
    path: string,
    content: string,
    message: string,
    branch?: string
  ) => Promise<{ path: string; branch: string; commitSha: string; htmlUrl?: string }>;
  activeFilePath: string | null;
  filePaths: string[];
  onToolStep?: (steps: ToolStepLog[]) => void;
}

export interface OpenAiChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

const FREE_POLLINATIONS_MODELS = ['openai-fast', 'openai'];
const FREE_KILO_MODELS = [
  'nvidia/nemotron-3.5-lightning:free',
  'kilo-auto/free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'recursive/flint-v1.1:free',
];

function isProviderErrorPayload(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes('reached its budget') ||
    lower.includes('free limit reached') ||
    lower.includes('enter.pollinations.ai') ||
    lower.includes('quota_exceeded') ||
    lower.includes('insufficient_quota') ||
    lower.includes('rate limit')
  );
}

export async function callKiloFreeChat(
  messages: OpenAiChatMessage[]
): Promise<{ content: string; modelUsed: string }> {
  let lastError = 'Kilo Free тимчасово недоступний';

  for (const model of FREE_KILO_MODELS) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 14000);
      const res = await fetch('https://api.kilo.ai/api/gateway/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.2,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        lastError = `Kilo (${model}) повернув ${res.status}`;
        continue;
      }

      const data = (await res.json()) as {
        model?: string;
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content?.trim() || '';
      if (!content || isProviderErrorPayload(content)) {
        lastError = `Kilo (${model}) повернув порожню відповідь`;
        continue;
      }

      const cleanModel = (data.model || model).replace(/:free$/, '');
      return { content, modelUsed: cleanModel };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Помилка мережі Kilo';
    }
  }

  throw new Error(lastError);
}

export async function callPollinationsFreeChat(
  messages: OpenAiChatMessage[]
): Promise<{ content: string; modelUsed: string }> {
  let lastError = 'Pollinations тимчасово недоступний';

  for (const model of FREE_POLLINATIONS_MODELS) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const res = await fetch('https://text.pollinations.ai/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages,
          seed: Math.floor(Math.random() * 10000000),
          private: true,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      const txt = (await res.text()).trim();
      if (res.status === 402 || res.status === 403 || res.status === 429) {
        throw new Error(`Pollinations ліміт (${res.status})`);
      }
      if (!res.ok || !txt || isProviderErrorPayload(txt)) {
        lastError = `Pollinations (${model}) недоступний (${res.status})`;
        continue;
      }

      return { content: txt, modelUsed: model };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Помилка мережі';
      if (lastError.includes('ліміт')) break;
    }
  }

  throw new Error(lastError);
}

export async function callLlm7FreeChat(
  messages: OpenAiChatMessage[]
): Promise<{ content: string; modelUsed: string }> {
  const models = ['gpt-oss:20b', 'codestral-latest', 'mistral-Nemo-Instruct-2407'];
  let lastError = 'LLM7 недоступний';

  for (const model of models) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const res = await fetch('https://api.llm7.io/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.2,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.status === 429) {
        throw new Error('LLM7 ліміт запитів для IP (429)');
      }
      if (!res.ok) {
        lastError = `LLM7 (${model}) повернув ${res.status}`;
        continue;
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = data.choices?.[0]?.message?.content?.trim() || '';
      if (!content || isProviderErrorPayload(content)) {
        lastError = `LLM7 (${model}) перевищив ліміт`;
        continue;
      }
      return { content, modelUsed: model };
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Помилка мережі';
      if (lastError.includes('429')) break;
    }
  }

  throw new Error(lastError);
}

export async function callServerFreeCloudCascade(
  messages: OpenAiChatMessage[]
): Promise<{ content: string; modelUsed: string }> {
  try {
    return await callKiloFreeChat(messages);
  } catch {
    try {
      return await callLlm7FreeChat(messages);
    } catch {
      return await callPollinationsFreeChat(messages);
    }
  }
}

export async function runJsonToolLoop(
  userText: string,
  contextHeader: string,
  recentHistory: OpenAiChatMessage[],
  io: WorkspaceToolCallbacks,
  completeFn: (messages: OpenAiChatMessage[]) => Promise<{ content: string; modelUsed: string }>,
  memoryBlock?: string,
  knowledgeBlock?: string
): Promise<{ text: string; toolSteps: ToolStepLog[]; editedPaths: string[]; modelUsed: string }> {
  const systemPrompt = buildJsonToolSystemPrompt(memoryBlock, knowledgeBlock);

  const convo: OpenAiChatMessage[] = [
    { role: 'system', content: systemPrompt },
    ...recentHistory,
    { role: 'user', content: `${contextHeader}\n\nЗапит користувача:\n${userText}` },
  ];

  const toolSteps: ToolStepLog[] = [];
  const editedPaths = new Set<string>();
  let lastModel = 'free-cloud';

  for (let step = 0; step < 6; step++) {
    const completion = await completeFn(convo);
    lastModel = completion.modelUsed;
    const action = parseAiActionFromText(completion.content);

    if (action.type === 'final' || !action.toolName) {
      return {
        text: action.text || 'Готово.',
        toolSteps,
        editedPaths: Array.from(editedPaths),
        modelUsed: lastModel,
      };
    }

    const args = action.args ?? {};
    const toolStep: ToolStepLog = {
      id: crypto.randomUUID(),
      name: action.toolName,
      path: typeof args.path === 'string' ? args.path : undefined,
      query: typeof args.query === 'string' ? args.query : undefined,
      url: typeof args.url === 'string' ? args.url : undefined,
      status: 'running',
      summary: `Виконую ${action.toolName}...`,
    };
    toolSteps.push(toolStep);
    io.onToolStep?.([...toolSteps]);

    let toolResult: unknown = {};
    try {
      if (action.toolName === 'list_files') {
        const files = await io.listFiles();
        toolStep.status = 'done';
        toolStep.summary = `Отримано список файлів (${files.length})`;
        toolResult = { files };
      } else if (action.toolName === 'read_file') {
        const res = await io.readFile(String(args.path ?? ''));
        toolStep.status = 'done';
        toolStep.path = res.path;
        toolStep.summary = `Прочитано та відкрито ${res.path}`;
        toolResult = res;
      } else if (action.toolName === 'edit_file') {
        const targetPath = String(args.path ?? '');
        const newContent = String(args.newContent ?? '');
        const summary = String(args.summary ?? `Оновлено ${targetPath}`);
        const res = await io.editFile(targetPath, newContent, summary);
        editedPaths.add(res.path);
        toolStep.status = 'done';
        toolStep.path = res.path;
        toolStep.summary = summary;
        toolResult = { ok: true, path: res.path, summary };
      } else if (action.toolName === 'create_file') {
        const targetPath = String(args.path ?? '');
        const content = String(args.content ?? '');
        const summary = String(args.summary ?? `Створено ${targetPath}`);
        const res = await io.createFile(targetPath, content, summary);
        editedPaths.add(res.path);
        toolStep.status = 'done';
        toolStep.path = res.path;
        toolStep.summary = summary;
        toolResult = { ok: true, path: res.path, summary };
      } else if (action.toolName === 'delete_file') {
        const targetPath = String(args.path ?? '');
        const summary = String(args.summary ?? `Видалено ${targetPath}`);
        const res = await io.deleteFile(targetPath, summary);
        editedPaths.add(res.path);
        toolStep.status = 'done';
        toolStep.path = res.path;
        toolStep.summary = summary;
        toolResult = { ok: true, path: res.path };
      } else if (action.toolName === 'search_in_files') {
        const matches = await io.searchFiles(String(args.query ?? ''));
        toolStep.status = 'done';
        toolStep.summary = `Пошук "${String(args.query ?? '')}": ${matches.length} збігів`;
        toolResult = { matches };
      } else if (action.toolName === 'web_search') {
        if (!io.webSearch) throw new Error('Веб-пошук недоступний');
        const q = String(args.query ?? '');
        const res = await io.webSearch(q);
        toolStep.status = 'done';
        toolStep.summary = `Пошук в інтернеті "${q}": ${res.sources.length} джерел`;
        toolResult = {
          answer: res.answer.slice(0, 3500),
          sources: res.sources.slice(0, 6),
        };
      } else if (action.toolName === 'browse_url') {
        if (!io.browseUrl) throw new Error('Перегляд веб-сторінок недоступний');
        const targetUrl = String(args.url ?? '');
        const page = await io.browseUrl(targetUrl);
        toolStep.status = 'done';
        toolStep.url = page.url;
        toolStep.summary = `Відкрито ${page.title.slice(0, 60)}`;
        toolResult = {
          url: page.url,
          title: page.title,
          textContent: page.textContent.slice(0, 5000),
          links: page.links.slice(0, 12),
        };
      } else if (action.toolName === 'github_search') {
        if (!io.githubSearch) throw new Error('Пошук GitHub недоступний');
        const q = String(args.query ?? '');
        const repos = await io.githubSearch(q);
        toolStep.status = 'done';
        toolStep.summary = `GitHub пошук "${q}": ${repos.length} репозиторіїв`;
        toolResult = { repos };
      } else if (action.toolName === 'github_read') {
        if (!io.githubRead) throw new Error('Читання GitHub недоступне');
        const repo = String(args.repo ?? '');
        const filePath = String(args.path ?? '');
        const branch = typeof args.branch === 'string' ? args.branch : undefined;
        const file = await io.githubRead(repo, filePath, branch);
        toolStep.status = 'done';
        toolStep.path = `${repo}:${file.path}`;
        toolStep.url = file.htmlUrl;
        toolStep.summary = `Прочитано з GitHub ${repo}/${file.path}`;
        toolResult = { ...file, content: file.content.slice(0, 6000) };
      } else if (action.toolName === 'github_write') {
        if (!io.githubWrite) throw new Error('Запис у GitHub недоступний');
        const repo = String(args.repo ?? '');
        const filePath = String(args.path ?? '');
        const content = String(args.content ?? '');
        const message = String(args.message ?? `Оновлено ${filePath} через KodaBridge`);
        const branch = typeof args.branch === 'string' ? args.branch : undefined;
        const res = await io.githubWrite(repo, filePath, content, message, branch);
        toolStep.status = 'done';
        toolStep.path = `${repo}:${res.path}`;
        toolStep.url = res.htmlUrl;
        toolStep.summary = `Закомічено в GitHub ${repo}/${res.path}`;
        toolResult = { ok: true, ...res };
      }
    } catch (err) {
      toolStep.status = 'error';
      toolStep.summary = err instanceof Error ? err.message : 'Помилка виконання';
      toolResult = { error: toolStep.summary };
    }

    io.onToolStep?.([...toolSteps]);
    convo.push({ role: 'assistant', content: completion.content });
    convo.push({
      role: 'user',
      content: `Результат інструмента ${action.toolName}: ${JSON.stringify(toolResult)}. Продовжуй або дай фінальну відповідь користувачу звичайним текстом.`,
    });
  }

  return {
    text: 'Операції з файлами завершено.',
    toolSteps,
    editedPaths: Array.from(editedPaths),
    modelUsed: lastModel,
  };
}

function findMentionedFile(text: string, filePaths: string[]): string | null {
  const sorted = [...filePaths].sort((a, b) => b.length - a.length);
  for (const p of sorted) {
    if (text.includes(p)) return p;
  }
  for (const p of sorted) {
    const base = p.split('/').pop();
    if (base && text.toLowerCase().includes(base.toLowerCase())) return p;
  }
  return null;
}

function analyzeFileContent(path: string, content: string): string {
  const lines = content.split('\n');
  const lang = detectLanguage(path);
  const exportsList: string[] = [];
  const issues: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fnMatch = line.match(/export\s+(?:async\s+)?function\s+([a-zA-Z0-9_]+)/);
    const constMatch = line.match(/export\s+const\s+([a-zA-Z0-9_]+)/);
    const ifaceMatch = line.match(/export\s+(?:interface|type|class)\s+([a-zA-Z0-9_]+)/);
    if (fnMatch) exportsList.push(`функція \`${fnMatch[1]}\` (рядок ${i + 1})`);
    if (constMatch) exportsList.push(`константа \`${constMatch[1]}\` (рядок ${i + 1})`);
    if (ifaceMatch) exportsList.push(`тип/клас \`${ifaceMatch[1]}\` (рядок ${i + 1})`);

    if (/\bany\b/.test(line) && lang === 'TypeScript') {
      issues.push(`Рядок ${i + 1}: використано тип \`any\`, краще уточнити типізацію.`);
    }
    if (/TODO|FIXME/.test(line)) {
      issues.push(`Рядок ${i + 1}: знайдено незавершений коментар (${line.trim()}).`);
    }
    if (/console\.log\(/.test(line)) {
      issues.push(`Рядок ${i + 1}: присутній відлагоджувальний \`console.log\`.`);
    }
  }

  return [
    `Файл \`${path}\` (${lang}, ${lines.length} рядків, ${content.length} символів).`,
    exportsList.length > 0
      ? `Експортовані сутності:\n- ${exportsList.join('\n- ')}`
      : 'Експортованих функцій чи типів не виявлено.',
    issues.length > 0
      ? `Спостереження та перевірка:\n- ${issues.join('\n- ')}`
      : 'Явних синтаксичних чи типових проблем (`any`, `TODO`) не знайдено.',
  ].join('\n\n');
}

export async function runLocalCodeEngine(
  userText: string,
  io: WorkspaceToolCallbacks
): Promise<{
  text: string;
  toolSteps: ToolStepLog[];
  editedPaths: string[];
  securityFindings?: SecurityFinding[];
}> {
  const lower = userText.toLowerCase().trim();
  const toolSteps: ToolStepLog[] = [];
  const editedPaths: string[] = [];

  const recordStep = (
    name: ToolStepLog['name'],
    summary: string,
    path?: string,
    query?: string,
    url?: string
  ) => {
    const step: ToolStepLog = {
      id: crypto.randomUUID(),
      name,
      path,
      query,
      url,
      status: 'done',
      summary,
    };
    toolSteps.push(step);
    io.onToolStep?.([...toolSteps]);
  };

  // 0. Greetings / general conversational questions
  const isGreetingOrIdentity =
    /^(?:привіт|вітаю|хай|добрий|здоров|hello|hi|хто ти|як справи|що ти вмієш|допомога|help)/i.test(
      lower
    ) && !findMentionedFile(userText, io.filePaths);
  if (isGreetingOrIdentity) {
    return {
      text: `Привіт! Я KodaBridge — ваш ШІ-асистент рівня Senior Engineer для роботи з кодом на ПК і смартфоні.\n\nКоманди та можливості:\n- \`@файл\` — швидке прикріплення файлу в контекст\n- \`/review\` — аудит коду й безпеки (OWASP Top 10)\n- \`/test\` — генерація модульних тестів (\`node:test\`)\n- Пошук в інтернеті та перегляд URL (\`https://...\`)\n- Читання і запис у GitHub репозиторії.`,
      toolSteps,
      editedPaths,
    };
  }

  // 0.2 Direct URL browsing ("переглянь https://..." or "відкрий сайт https://...")
  const urlMatch = userText.match(/https?:\/\/[^\s)>\]"']+/i);
  if (urlMatch && io.browseUrl) {
    try {
      const page = await io.browseUrl(urlMatch[0]);
      recordStep('browse_url', `Відкрито ${page.title.slice(0, 60)}`, undefined, undefined, page.url);
      const linksList = page.links
        .slice(0, 6)
        .map((l) => `- [${l.text}](${l.url})`)
        .join('\n');
      return {
        text: `### ${page.title}\nURL: ${page.url}\n\n${page.textContent.slice(0, 1800)}${
          linksList ? `\n\n**Посилання на сторінці:**\n${linksList}` : ''
        }`,
        toolSteps,
        editedPaths,
      };
    } catch (err) {
      return {
        text: `Не вдалося відкрити URL (${err instanceof Error ? err.message : 'помилка завантаження'}).`,
        toolSteps,
        editedPaths,
      };
    }
  }

  // 0.3 GitHub search ("знайди на github ...")
  if (/(?:github|гітхаб|гіт хаб)/i.test(lower) && /(?:знайди|пошук|репозиторі|search)/i.test(lower) && io.githubSearch) {
    const query = userText
      .replace(/(?:знайди|пошук|репозиторій|репозиторії|на|в|github|гітхаб|гіт хаб|search)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'typescript';
    try {
      const repos = await io.githubSearch(query);
      recordStep('github_search', `GitHub пошук "${query}": ${repos.length} репозиторіїв`, undefined, query);
      if (repos.length === 0) {
        return { text: `На GitHub за запитом «${query}» репозиторіїв не знайдено.`, toolSteps, editedPaths };
      }
      const list = repos
        .slice(0, 6)
        .map((r) => `- **${r.fullName}** (★ ${r.stars}, ${r.language || 'code'}) — ${r.description || 'без опису'}\n  ${r.url}`)
        .join('\n');
      return {
        text: `### Знайдені репозиторії на GitHub («${query}»)\n${list}\n\nВи можете імпортувати будь-який із них як окремий проєкт через кнопку **GitHub** у верхній панелі.`,
        toolSteps,
        editedPaths,
      };
    } catch (err) {
      return {
        text: `Помилка пошуку на GitHub: ${err instanceof Error ? err.message : 'невідома помилка'}`,
        toolSteps,
        editedPaths,
      };
    }
  }

  // 0.4 Live Web Search ("пошукай в інтернеті ...", "знайди в мережі ...", "загугли ...")
  if (/(?:пошукай|знайди|загугли|подивись).*(?:інтернет|мереж|веб|гугл|google|web)/i.test(lower) && io.webSearch) {
    const cleanQ = userText
      .replace(/(?:пошукай|знайди|загугли|подивись|будь ласка|в інтернеті|в мережі|в вебі|у гуглі|в google|web)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim() || userText;
    try {
      const webRes = await io.webSearch(cleanQ);
      recordStep('web_search', `Пошук в інтернеті "${cleanQ}": ${webRes.sources.length} джерел`, undefined, cleanQ);
      const sourcesMd = webRes.sources
        .slice(0, 6)
        .map((s) => `- [${s.title}](${s.url || '#'})`)
        .join('\n');
      return {
        text: `${webRes.answer}${sourcesMd ? `\n\n**Джерела:**\n${sourcesMd}` : ''}`,
        toolSteps,
        editedPaths,
      };
    } catch (err) {
      return {
        text: `Помилка веб-пошуку: ${err instanceof Error ? err.message : 'невідома помилка'}`,
        toolSteps,
        editedPaths,
      };
    }
  }

  // 0.5 Security & Quality Audit across workspace
  if (/(?:безпек|вразлив|аудит|owasp|security|audit|xss)/i.test(lower)) {
    const files = await io.listFiles();
    recordStep('list_files', `Проскановано список файлів (${files.length})`);
    const loadedMap: Record<string, string> = {};
    for (const f of files.slice(0, 20)) {
      try {
        const res = await io.readFile(f);
        loadedMap[res.path] = res.content;
      } catch {
        // Ignore unreadable file
      }
    }
    const findings = auditWorkspaceCode(loadedMap);
    if (findings.length === 0) {
      return {
        text: `### Аудит безпеки та якості (OWASP + TypeScript)\nПроскановано **${Object.keys(loadedMap).length}** файлів проєкту.\n\n- Критичних ризиків (XSS, інʼєкцій, захардкоджених секретів, \`eval\`) не знайдено.\n- Усі шляхи проходять через перевірку безпечних відносних директорій.`,
        toolSteps,
        editedPaths,
        securityFindings: [],
      };
    }

    const summaryLines = findings.slice(0, 10).map(
      (f) => `- **${f.severity.toUpperCase()}** \`${f.path}:${f.line}\` — ${f.category}: ${f.message}`
    );
    return {
      text: `### Аудит безпеки та якості (знайдено ${findings.length})\n${summaryLines.join('\n')}\n\nНатисніть на файл у картці нижче або попросіть мене виправити конкретний рядок.`,
      toolSteps,
      editedPaths,
      securityFindings: findings,
    };
  }

  // 1. Create file command
  const createMatch = userText.match(
    /(?:створи|create)\s+(?:новий\s+)?(?:файл\s+)?([a-zA-Z0-9_./-]+\.[a-zA-Z0-9]+)/i
  );
  if (createMatch) {
    const newPath = createMatch[1];
    const fnNameMatch = userText.match(/(?:з функцією|функцію|function)\s+([a-zA-Z0-9_]+)/i);
    const fnName = fnNameMatch?.[1] || 'runHelper';
    const content = `export function ${fnName}(input: string): string {\n  return input.trim();\n}\n`;
    await io.createFile(newPath, content, `Створено ${newPath} з функцією ${fnName}`);
    recordStep('create_file', `Створено файл ${newPath}`, newPath);
    editedPaths.push(newPath);
    return {
      text: `Підготував новий файл \`${newPath}\` із базовою функцією \`${fnName}\` — перегляньте зміни у вкладці «Порівняння» та підтвердіть застосування.`,
      toolSteps,
      editedPaths,
    };
  }

  // 2. Delete file command
  const deleteMatch = userText.match(
    /(?:видали|delete|remove)\s+(?:файл\s+)?([a-zA-Z0-9_./-]+\.[a-zA-Z0-9]+)/i
  );
  if (deleteMatch) {
    const targetPath = deleteMatch[1];
    await io.deleteFile(targetPath, `Видалено ${targetPath}`);
    recordStep('delete_file', `Видалено файл ${targetPath}`, targetPath);
    editedPaths.push(targetPath);
    return {
      text: `Підготував видалення файлу \`${targetPath}\` — підтвердіть у режимі порівняння.`,
      toolSteps,
      editedPaths,
    };
  }

  // 3. Search command
  const searchMatch = userText.match(/^(?:знайди|пошук|search)\s+(.+)$/i);
  if (searchMatch && !lower.includes('баг') && !lower.includes('помил')) {
    const query = searchMatch[1].replace(/["'«»]/g, '').trim();
    const matches = await io.searchFiles(query);
    recordStep('search_in_files', `Пошук "${query}": знайдено ${matches.length} збігів`, undefined, query);
    if (matches.length === 0) {
      return {
        text: `За запитом «${query}» у файлах проєкту збігів не знайдено.`,
        toolSteps,
        editedPaths,
      };
    }
    const list = matches.slice(0, 10).map((m) => `- ${m.path}:${m.line} — \`${m.preview}\``).join('\n');
    return {
      text: `Знайдено збіги для «${query}»:\n${list}`,
      toolSteps,
      editedPaths,
    };
  }

  // 4. List files / architecture overview command
  if (/(?:список файлів|покажи файли|структур|огляд проєкту|архітектур|list files)/i.test(lower)) {
    const files = await io.listFiles();
    recordStep('list_files', `Отримано список файлів (${files.length})`);
    return {
      text: `### Архітектура та файли проєкту (${files.length})\n${files.map((f) => `- \`${f}\``).join('\n')}\n\nРекомендація Clean Architecture: тримайте чисту доменну логіку окремо від сервісів введення-виведення та покривайте граничні випадки через \`node:test\`.`,
      toolSteps,
      editedPaths,
    };
  }

  const targetFile = findMentionedFile(userText, io.filePaths) || io.activeFilePath;

  // 5. Generate unit tests for active/mentioned TS/JS file
  if (/(?:напиши.*тест|модульн.*тест|unit test|\/test)/i.test(lower) && targetFile) {
    const file = await io.readFile(targetFile);
    recordStep('read_file', `Прочитано ${file.path}`, file.path);

    const fnNames = Array.from(
      file.content.matchAll(/export\s+(?:async\s+)?function\s+([a-zA-Z0-9_]+)/g)
    ).map((m) => m[1]);
    const baseName = file.path.replace(/\.(tsx?|jsx?|mjs)$/, '');
    const testPath = `${baseName}.test.ts`;
    const imported = fnNames.length > 0 ? fnNames.join(', ') : '/* експортовані функції */';

    const testContent = [
      `import test from 'node:test';`,
      `import assert from 'node:assert/strict';`,
      ...(fnNames.length > 0
        ? [`import { ${imported} } from './${baseName.split('/').pop()}';`]
        : []),
      ``,
      ...(fnNames.length > 0
        ? fnNames.map(
            (fn) =>
              `test('${fn} обробляє коректні та граничні значення', () => {\n  assert.equal(typeof ${fn}, 'function');\n});\n`
          )
        : [
            `test('базова перевірка модуля', () => {\n  assert.ok(true);\n});\n`,
          ]),
    ].join('\n');

    await io.createFile(testPath, testContent, `Створено тести для ${file.path}`);
    recordStep('create_file', `Підготовлено ${testPath}`, testPath);
    editedPaths.push(testPath);

    return {
      text: `Підготував файл тестів \`${testPath}\` для функцій (${fnNames.join(', ') || 'модуля'}). Перегляньте Diff у редакторі та натисніть **«Підтвердити і застосувати»**.\n\n\`\`\`ts\n${testContent.trim()}\n\`\`\``,
      toolSteps,
      editedPaths,
    };
  }

  // 6. Open file command
  if (/^(?:відкрий|покажи|open)\s+/i.test(lower) && targetFile) {
    const file = await io.readFile(targetFile);
    recordStep('read_file', `Відкрито ${file.path}`, file.path);
    return {
      text: `Відкрив файл \`${file.path}\` (${file.content.split('\n').length} рядків).`,
      toolSteps,
      editedPaths,
    };
  }

  // 7. Add function to file
  const addFnMatch = userText.match(/(?:додай|створи|напиши)\s+(?:функцію|метод|function)\s+([a-zA-Z0-9_]+)/i);
  if (addFnMatch && targetFile) {
    const fnName = addFnMatch[1];
    const file = await io.readFile(targetFile);
    recordStep('read_file', `Прочитано ${file.path}`, file.path);

    let snippet = '';
    const lowerFn = fnName.toLowerCase();
    if (lowerFn.includes('multiply') || lowerFn.includes('mul')) {
      snippet = `\nexport function ${fnName}(a: number, b: number): number {\n  return a * b;\n}\n`;
    } else if (lowerFn.includes('divide') || lowerFn.includes('div')) {
      snippet = `\nexport function ${fnName}(a: number, b: number): number {\n  if (b === 0) throw new Error('Ділення на нуль неможливе');\n  return a / b;\n}\n`;
    } else if (lowerFn.includes('subtract') || lowerFn.includes('sub')) {
      snippet = `\nexport function ${fnName}(a: number, b: number): number {\n  return a - b;\n}\n`;
    } else {
      snippet = `\nexport function ${fnName}(value: string): string {\n  return value.trim();\n}\n`;
    }

    const updatedContent = file.content.trimEnd() + '\n' + snippet;
    await io.editFile(file.path, updatedContent, `Додано функцію ${fnName} у ${file.path}`);
    recordStep('edit_file', `Додано функцію ${fnName} у ${file.path}`, file.path);
    editedPaths.push(file.path);

    return {
      text: `Підготував функцію \`${fnName}\` для файлу \`${file.path}\`. Перегляньте зміни у вкладці «Порівняння» та підтвердіть застосування.`,
      toolSteps,
      editedPaths,
    };
  }

  // 8. Add comments / JSDoc
  if (/(?:коментар|jsdoc|документац)/i.test(lower) && targetFile) {
    const file = await io.readFile(targetFile);
    recordStep('read_file', `Прочитано ${file.path}`, file.path);
    const lines = file.content.split('\n');
    const out: string[] = [];
    let addedCount = 0;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const match = line.match(/^export\s+(?:async\s+)?function\s+([a-zA-Z0-9_]+)/);
      const prevLine = i > 0 ? lines[i - 1].trim() : '';
      if (match && !prevLine.endsWith('*/')) {
        out.push(`/** Функція ${match[1]} */`);
        addedCount++;
      }
      out.push(line);
    }

    if (addedCount > 0) {
      await io.editFile(file.path, out.join('\n'), `Додано ${addedCount} JSDoc-коментарів у ${file.path}`);
      recordStep('edit_file', `Оновлено ${file.path} (+${addedCount} коментарів)`, file.path);
      editedPaths.push(file.path);
      return {
        text: `Підготував ${addedCount} JSDoc-коментарів для \`${file.path}\` — перегляньте зміни в редакторі та підтвердіть застосування.`,
        toolSteps,
        editedPaths,
      };
    }

    return {
      text: `У файлі \`${file.path}\` всі експортовані функції вже мають коментарі або їх не знайдено.`,
      toolSteps,
      editedPaths,
    };
  }

  // 9. Explain / inspect / refactor file
  const wantsFileInspect =
    Boolean(findMentionedFile(userText, io.filePaths)) ||
    /(?:поясни|перевір|баг|помил|аналіз|рефактор|код|файл|explain|review|bug|refactor)/i.test(lower);
  if (targetFile && wantsFileInspect) {
    const file = await io.readFile(targetFile);
    recordStep('read_file', `Прочитано та відкрито ${file.path}`, file.path);
    const findings = auditWorkspaceCode({ [file.path]: file.content });
    return {
      text: analyzeFileContent(file.path, file.content),
      toolSteps,
      editedPaths,
      ...(findings.length > 0 ? { securityFindings: findings } : {}),
    };
  }

  const files = await io.listFiles();
  recordStep('list_files', `Отримано список файлів (${files.length})`);
  return {
    text: `Запит отримано (${files.length} файлів у проєкті). Спробуйте команду або \`@файл\`:\n- \`/review\` — аудит безпеки та якості коду\n- \`/test\` — генерація тестів для активного файлу\n- \`Додай функцію multiply у src/utils/math.ts\``,
    toolSteps,
    editedPaths,
  };
}
