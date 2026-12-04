export function createDemoWorkspace(): Record<string, string> {
  return {
    'README.md': `# KodaBridge Starter Project

Цей стартовий проєкт допомагає миттєво протестувати ШІ-помічника для коду з ПК або телефону.

## Можливості
- Читання та редагування файлів проєкту через ШІ
- Перегляд Diff змін у реальному часі
- Підключення реальної папки з вашого ПК (кнопка «Підключити ПК»)
`,
    'package.json': `{
  "name": "starter-app",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "tsx src/index.ts",
    "test": "tsx --test src/utils/math.test.ts"
  }
}
`,
    'src/index.ts': `import { calculateCartTotal, formatCurrency } from './utils/math.ts';
import { createUserSession } from './services/auth.ts';

const items = [
  { name: 'Клавіатура Keychron', price: 3200, qty: 1 },
  { name: 'Миша Logitech', price: 2450, qty: 2 },
];

const total = calculateCartTotal(items);
const session = createUserSession('vlad@example.com');

console.log('Користувач:', session.email);
console.log('До сплати:', formatCurrency(total));
`,
    'src/utils/math.ts': `export interface CartItem {
  name: string;
  price: number;
  qty: number;
}

export function add(a: number, b: number): number {
  return a + b;
}

export function calculateCartTotal(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.price * item.qty, 0);
}

export function formatCurrency(amount: number, currency = 'UAH'): string {
  return new Intl.NumberFormat('uk-UA', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}
`,
    'src/services/auth.ts': `export interface UserSession {
  id: string;
  email: string;
  createdAt: number;
}

export function createUserSession(email: string): UserSession {
  if (!email.includes('@')) {
    throw new Error('Невірний формат email');
  }
  return {
    id: Math.random().toString(36).slice(2, 10),
    email: email.trim().toLowerCase(),
    createdAt: Date.now(),
  };
}
`,
  };
}

export function createSecondDemoProject(): Record<string, string> {
  return {
    'README.md': `# Weather API (Ізольований бекенд-проєкт)

Окремий проєкт API-сервісу прогнозу погоди з кешуванням відповідей.
`,
    'package.json': `{
  "name": "weather-api",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "start": "tsx src/server.ts"
  }
}
`,
    'src/server.ts': `import { getCityForecast } from './routes/forecast.ts';

async function main() {
  const kyiv = await getCityForecast('Kyiv');
  console.log('Прогноз для Києва:', kyiv);
}

main();
`,
    'src/routes/forecast.ts': `import { MemoryCache } from '../utils/cache.ts';

export interface ForecastData {
  city: string;
  tempC: number;
  condition: string;
}

const cache = new MemoryCache<ForecastData>(60_000);

export async function getCityForecast(city: string): Promise<ForecastData> {
  const key = city.trim().toLowerCase();
  const cached = cache.get(key);
  if (cached) return cached;

  const fresh: ForecastData = {
    city: city.trim(),
    tempC: 18,
    condition: 'Сонячно',
  };
  cache.set(key, fresh);
  return fresh;
}
`,
    'src/utils/cache.ts': `export class MemoryCache<T> {
  private readonly store = new Map<string, { value: T; expiresAt: number }>();

  constructor(private readonly ttlMs: number) {}

  get(key: string): T | null {
    const entry = this.store.get(key);
    if (!entry || Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  set(key: string, value: T): void {
    this.store.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }
}
`,
  };
}

export function createProjectTemplateFiles(
  projectName: string,
  template: 'empty' | 'ts-app' | 'api' = 'ts-app'
): Record<string, string> {
  const safePkgName =
    projectName
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'custom-project';

  if (template === 'empty') {
    return {
      'README.md': `# ${projectName}\n\nНовий ізольований проєкт у KodaBridge.\n`,
      'src/index.ts': `export function hello(name = 'KodaBridge'): string {\n  return \`Привіт, \${name}!\`;\n}\n\nconsole.log(hello());\n`,
    };
  }

  if (template === 'api') {
    return {
      'README.md': `# ${projectName} API\n\nМодульний HTTP API сервіс.\n`,
      'package.json': `{\n  "name": "${safePkgName}",\n  "version": "1.0.0",\n  "type": "module"\n}\n`,
      'src/index.ts': `import { handleHealthCheck } from './routes/health.ts';\n\nconsole.log(handleHealthCheck());\n`,
      'src/routes/health.ts': `export function handleHealthCheck() {\n  return { ok: true, service: '${safePkgName}', timestamp: Date.now() };\n}\n`,
    };
  }

  return {
    'README.md': `# ${projectName}\n\nНовий TypeScript проєкт.\n`,
    'package.json': `{\n  "name": "${safePkgName}",\n  "version": "1.0.0",\n  "type": "module"\n}\n`,
    'src/main.ts': `import { greet } from './utils/greet.ts';\n\nconsole.log(greet('${projectName}'));\n`,
    'src/utils/greet.ts': `export function greet(target: string): string {\n  return \`Проєкт \${target} готовий до роботи\`;\n}\n`,
  };
}

