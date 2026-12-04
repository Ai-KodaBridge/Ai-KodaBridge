import type { AiPersona, MemoryCategory, SecurityFinding } from '../shared/types.ts';
import { detectLanguage } from '../shared/workspaceUtils.ts';

export interface KnowledgeRule {
  id: string;
  topic: string;
  tags: string[];
  guidance: string;
}

export const ENGINEERING_KNOWLEDGE_BASE: KnowledgeRule[] = [
  {
    id: 'solid-clean-arch',
    topic: 'SOLID & Clean Architecture',
    tags: ['architecture', 'clean', 'refactor', 'solid', 'module', 'архітектур', 'рефактор', 'код', 'клас', 'typescript', 'javascript'],
    guidance:
      'Застосовуй принцип єдиної відповідальності (SRP) та інверсію залежностей (DIP): відокремлюй чисту бізнес-логіку та доменні правила від UI, БД й HTTP-драйверів; уникай передчасної абстракції та циклічних імпортів.',
  },
  {
    id: 'owasp-input-xss',
    topic: 'OWASP Injection & XSS Defense',
    tags: ['security', 'xss', 'sql', 'injection', 'sanitize', 'безпек', 'вразлив', 'інʼєкц', 'html', 'express', 'api'],
    guidance:
      'Ніколи не конкатенуй SQL-запити або shell-команди з даними користувача — використовуй параметризовані запити й валідацію типів. Не рендери неперевірений HTML через innerHTML чи dangerouslySetInnerHTML; перевіряй схеми URL (лише http/https).',
  },
  {
    id: 'owasp-secrets-auth',
    topic: 'Secrets, Auth & Access Control',
    tags: ['auth', 'login', 'password', 'token', 'secret', 'key', 'jwt', 'rbac', 'безпек', 'авториз', 'пароль', 'ключ', 'токен'],
    guidance:
      'Тримай секрети й API-ключі лише на сервері в process.env. Паролі хешуй через scrypt/argon2 з сіллю. Перевіряй права доступу та належність ресурсу на кожному серверному маршруті.',
  },
  {
    id: 'path-ssrf-safety',
    topic: 'Path Traversal & SSRF Confinement',
    tags: ['file', 'path', 'fs', 'upload', 'fetch', 'url', 'ssrf', 'безпек', 'файл', 'шлях', 'сервер'],
    guidance:
      'Нормалізуй файлові шляхи через path.resolve та перевіряй межу базової директорії (resolved.startsWith(baseDir + path.sep)). При серверному fetch зовнішніх URL блокуй приватні/локальні IP-адреси (127.0.0.1, localhost, 169.254.169.254, 10.x, 192.168.x).',
  },
  {
    id: 'typescript-strict',
    topic: 'Strict TypeScript & Error Handling',
    tags: ['typescript', 'ts', 'tsx', 'type', 'interface', 'error', 'any', 'типіз', 'помил', 'код'],
    guidance:
      'Уникай типу any — використовуй unknown із type guards, discriminated unions та явну обробку помилок (fail fast, без порожніх catch-блоків). Експортуй зрозумілі інтерфейси й чисті функції.',
  },
  {
    id: 'react-19-ui',
    topic: 'React 19 & Accessible UI Engineering',
    tags: ['react', 'tsx', 'jsx', 'component', 'hook', 'state', 'tailwind', 'ui', 'доступн', 'компонент', 'інтерфейс'],
    guidance:
      'Розділяй великі компоненти на сфокусовані модулі, виноси чисті обчислення в утиліти. Використовуй семантичні теги (<button>, <nav>, <main>, <label>) замість клікабельних <div> і додавай aria-label для іконок.',
  },
  {
    id: 'distributed-resilience',
    topic: 'System Design, CAP & API Resilience',
    tags: ['system', 'scale', 'cache', 'redis', 'queue', 'rate', 'websocket', 'api', 'backend', 'система', 'навантаж', 'сервер', 'кеш'],
    guidance:
      'Проєктуй API з ідемпотентністю, rate limiting, таймаутами та circuit breakers для зовнішніх сервісів. Уникай N+1 запитів у БД, використовуй індекси та асинхронні черги для важких задач.',
  },
  {
    id: 'algorithms-complexity',
    topic: 'Algorithms, Big-O & Performance',
    tags: ['performance', 'algorithm', 'sort', 'search', 'loop', 'memory', 'big-o', 'швидкоді', 'оптиміз', 'алгоритм', 'памʼят'],
    guidance:
      'Замінюй вкладені O(n²) цикли пошуку на Set/Map (O(1) lookup). Стеж за витоками памʼяті: очищай таймери, підписки й контролери скасування (AbortController) при розмонтуванні.',
  },
  {
    id: 'testing-discipline',
    topic: 'Automated Testing (AAA Pattern)',
    tags: ['test', 'unit', 'mock', 'assert', 'spec', 'bug', 'fix', 'тест', 'перевір', 'баг', 'помил'],
    guidance:
      'Пиши детерміновані модульні тести за патерном Arrange-Act-Assert (node:test + node:assert/strict або Vitest). Покривай граничні випадки: порожні вхідні дані, некоректні типи, переповнення та помилки мережі.',
  },
  {
    id: 'multilang-idioms',
    topic: 'Python, Go, Rust & SQL Idioms',
    tags: ['python', 'py', 'go', 'rust', 'rs', 'sql', 'db', 'query', 'база', 'запит'],
    guidance:
      'Python: PEP 8, type hints і контекстні менеджери. Go: явне повернення та обгортання помилок (%w) і context.Context. Rust: Result/Option без unwrap у продакшені. SQL: CTE та підготовлені запити замість SELECT *.',
  },
];

export function selectEngineeringKnowledge(
  query: string,
  activeFilePath: string | null,
  persona: AiPersona = 'genius',
  limit = 4
): KnowledgeRule[] {
  const lowerQuery = `${query} ${activeFilePath || ''}`.toLowerCase();
  const lang = activeFilePath ? detectLanguage(activeFilePath).toLowerCase() : '';

  const personaBoostTags: Record<AiPersona, string[]> = {
    genius: ['typescript', 'solid', 'owasp', 'test'],
    architect: ['architecture', 'system', 'clean', 'solid'],
    security: ['security', 'xss', 'auth', 'ssrf', 'path'],
    refactor: ['clean', 'refactor', 'performance', 'typescript'],
    tester: ['test', 'unit', 'assert', 'bug'],
  };

  const scored = ENGINEERING_KNOWLEDGE_BASE.map((rule) => {
    let score = 0;
    for (const tag of rule.tags) {
      if (lowerQuery.includes(tag)) score += 3;
      if (lang && tag.includes(lang)) score += 2;
      if (personaBoostTags[persona].some((p) => tag.includes(p))) score += 2;
    }
    return { rule, score };
  }).sort((a, b) => b.score - a.score);

  return scored.slice(0, limit).map((s) => s.rule);
}

export function getPersonaInstruction(persona: AiPersona): string {
  switch (persona) {
    case 'architect':
      return 'Режим АРХІТЕКТОРА: мисли системно (Clean Architecture, межі модулів, масштабування, CAP-компроміси). Пояснюй структуру рішень чітко й по суті.';
    case 'security':
      return 'Режим ЕКСПЕРТА З БЕЗПЕКИ: перевіряй кожен рядок на OWASP Top 10 (XSS, інʼєкції, Path Traversal, SSRF, витік секретів, контроль доступу) та пропонуй безпечні виправлення.';
    case 'refactor':
      return 'Режим РЕФАКТОРИНГУ: спрощуй код за SOLID/DRY, прибирай тип any, оптимізуй складність до O(n)/O(1) через Map/Set і підвищуй читабельність.';
    case 'tester':
      return 'Режим ІНЖЕНЕРА З ТЕСТУВАННЯ: знаходь граничні випадки, потенційні null/undefined збої та пиши надійні модульні тести за патерном AAA.';
    case 'genius':
    default:
      return 'Режим SENIOR PRINCIPAL ENGINEER: поєднуй чисту архітектуру, сувору типізацію, OWASP-безпеку та практичні перевірювані зміни без води.';
  }
}

export function formatKnowledgeContext(
  rules: KnowledgeRule[],
  persona: AiPersona = 'genius'
): string {
  const personaLine = getPersonaInstruction(persona);
  const rulesText = rules.map((r) => `- [${r.topic}] ${r.guidance}`).join('\n');
  return `${personaLine}\n\nБаза інженерних знань:\n${rulesText}`;
}

export function getDefaultEngineeringSeedMemories(): Array<{
  category: MemoryCategory;
  content: string;
}> {
  return [
    {
      category: 'pattern',
      content: 'Чиста архітектура: тримай бізнес-логіку в чистих функціях без жорсткої привʼязки до UI чи БД і покривай її тестами.',
    },
    {
      category: 'preference',
      content: 'Безпека OWASP: завжди валідуй шляхи файлів, параметризуй запити, не використовуй dangerouslySetInnerHTML/eval та тримай секрети лише в process.env.',
    },
    {
      category: 'pattern',
      content: 'Суворий TypeScript: уникай типу any, повертай явні типізовані помилки замість порожніх catch і використовуй Set/Map для швидкого пошуку.',
    },
  ];
}

interface SecurityRuleCheck {
  regex: RegExp;
  severity: SecurityFinding['severity'];
  category: string;
  message: string;
  suggestion: string;
}

const STATIC_SECURITY_RULES: SecurityRuleCheck[] = [
  {
    regex: /\beval\s*\(|new\s+Function\s*\(/,
    severity: 'high',
    category: 'Виконання довільного коду',
    message: 'Виявлено eval() або new Function(), що дозволяє виконання довільного JavaScript.',
    suggestion: 'Замініть динамічне виконання коду на безпечний парсер або мапу допустимих функцій.',
  },
  {
    regex: /dangerouslySetInnerHTML\s*=|\.innerHTML\s*=|document\.write\s*\(/,
    severity: 'high',
    category: 'XSS (Міжсайтовий скриптинг)',
    message: 'Пряме вставлення сирого HTML може відкрити XSS-вразливість.',
    suggestion: 'Використовуйте безпечний рендеринг тексту в React або попередню строгу санітизацію.',
  },
  {
    regex: /(?:AIza[0-9A-Za-z\-_]{25,}|sk-[a-zA-Z0-9]{20,}|ghp_[a-zA-Z0-9]{20,}|AKIA[0-9A-Z]{16})/,
    severity: 'high',
    category: 'Витік секретів',
    message: 'У коді знайдено захардкоджений API-ключ або токен доступу.',
    suggestion: 'Перенесіть секрет у змінні оточення на сервері (process.env) і відкличте скомпрометований ключ.',
  },
  {
    regex: /(?:exec|execSync)\s*\(.*(?:\$\{|\+\s*[a-zA-Z0-9_]+)/,
    severity: 'high',
    category: 'Інʼєкція команд ОС',
    message: 'Інтерполяція змінних у shell-команду створює ризик Command Injection.',
    suggestion: 'Використовуйте execFile/spawn з масивом аргументів та вимкненим shell: false.',
  },
  {
    regex: /(?:SELECT|INSERT|UPDATE|DELETE)\s+.*\$\{/i,
    severity: 'high',
    category: 'SQL-інʼєкція',
    message: 'Виявлено шаблонний SQL-рядок із підстановкою змінних.',
    suggestion: 'Використовуйте параметризовані запити ($1, ?) або методи ORM.',
  },
  {
    regex: /Math\.random\s*\(\)/,
    severity: 'low',
    category: 'Криптографія',
    message: 'Math.random() не є криптографічно стійким генератором.',
    suggestion: 'Для токенів, кодів чи ідентифікаторів сесій використовуйте crypto.randomUUID() або crypto.randomBytes().',
  },
  {
    regex: /:\s*any\b|\bas\s+any\b/,
    severity: 'low',
    category: 'Якість типів TypeScript',
    message: 'Використано тип any, що вимикає перевірку типів.',
    suggestion: 'Замініть any на конкретний інтерфейс або unknown із перевіркою типів.',
  },
];

export function auditWorkspaceCode(files: Record<string, string>): SecurityFinding[] {
  const findings: SecurityFinding[] = [];

  for (const [filePath, content] of Object.entries(files)) {
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      for (const rule of STATIC_SECURITY_RULES) {
        if (rule.regex.test(line)) {
          findings.push({
            path: filePath,
            line: i + 1,
            severity: rule.severity,
            category: rule.category,
            message: rule.message,
            suggestion: rule.suggestion,
          });
          if (findings.length >= 40) return findings;
        }
      }
    }
  }

  const order = { high: 0, medium: 1, low: 2 };
  return findings.sort((a, b) => order[a.severity] - order[b.severity]);
}
