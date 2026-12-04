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
