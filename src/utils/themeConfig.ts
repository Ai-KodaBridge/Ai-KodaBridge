import type { ThemeId } from '../shared/types';

export interface ThemeMeta {
  id: ThemeId;
  label: string;
  description: string;
  isDark: boolean;
  metaColor: string;
  swatchBg: string;
  swatchAccent: string;
}

export const THEMES: ThemeMeta[] = [
  {
    id: 'obsidian',
    label: 'Теплий Обсидіан',
    description: 'Контрастний вугільний темний режим із теплим бурштиновим акцентом',
    isDark: true,
    metaColor: '#11100E',
    swatchBg: '#11100E',
    swatchAccent: '#D97706',
  },
  {
    id: 'light',
    label: 'Арктичний Світлий',
    description: 'Чиста денна тема для комфортної роботи при яскравому світлі',
    isDark: false,
    metaColor: '#F8FAFC',
    swatchBg: '#F8FAFC',
    swatchAccent: '#2563EB',
  },
  {
    id: 'midnight',
    label: 'Глибокий Індіго',
    description: 'Нічний синьо-графітовий режим зі світло-бірюзовим фокусом',
    isDark: true,
    metaColor: '#0B1120',
    swatchBg: '#0B1120',
    swatchAccent: '#0EA5E9',
  },
  {
    id: 'emerald',
    label: 'Смарагдова Ніч',
    description: 'Глибока зеленувато-темна палітра для тривалого програмування вночі',
    isDark: true,
    metaColor: '#061A14',
    swatchBg: '#061A14',
    swatchAccent: '#10B981',
  },
  {
    id: 'cyberpunk',
    label: 'Кіберпанк Неон',
    description: 'Яскравий футуристичний кіберпанк стиль із фіолетово-рожевими акцентами',
    isDark: true,
    metaColor: '#0F071E',
    swatchBg: '#0F071E',
    swatchAccent: '#EC4899',
  },
  {
    id: 'solarized',
    label: 'Соляризована Денна',
    description: 'Тепла золотисто-бежева тема з високою контрастністю',
    isDark: false,
    metaColor: '#FDF6E3',
    swatchBg: '#FDF6E3',
    swatchAccent: '#B58900',
  },
];

const THEME_STORAGE_KEY = 'kodabridge_theme';

export function resolveInitialTheme(): ThemeId {
  if (typeof window === 'undefined') return 'obsidian';
  const saved = localStorage.getItem(THEME_STORAGE_KEY);
  if (
    saved === 'obsidian' ||
    saved === 'light' ||
    saved === 'midnight' ||
    saved === 'emerald' ||
    saved === 'cyberpunk' ||
    saved === 'solarized'
  ) {
    return saved;
  }
  return 'obsidian';
}

export function applyThemeToDocument(themeId: ThemeId): ThemeMeta {
  const meta = THEMES.find((t) => t.id === themeId) ?? THEMES[0];
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-theme', meta.id);
    if (meta.isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', meta.metaColor);
    }
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(THEME_STORAGE_KEY, meta.id);
  }
  return meta;
}
