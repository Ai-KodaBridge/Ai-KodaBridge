import React, { useState } from 'react';
import { Command, FolderGit2, Monitor, Palette, Smartphone } from 'lucide-react';
import type { DesktopSection } from '../App';
import type { ThemeId } from '../shared/types';
import { THEMES } from '../utils/themeConfig';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  activeSection: DesktopSection;
  onSelectSection: (section: DesktopSection) => void;
  onOpenConnectModal: () => void;
  onOpenGithubModal: () => void;
  onOpenCommandPalette: () => void;
  activeTheme: ThemeId;
  onSelectTheme: (theme: ThemeId) => void;
  roomId: string | null;
  connected: boolean;
  pcConnected: boolean;
  phoneConnected: boolean;
  githubConnected?: boolean;
  memoryCount: number;
  openTaskCount?: number;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeSection,
  onSelectSection,
  onOpenConnectModal,
  onOpenGithubModal,
  onOpenCommandPalette,
  activeTheme,
  onSelectTheme,
  roomId,
  connected,
  pcConnected,
  phoneConnected,
  githubConnected = false,
  memoryCount,
  openTaskCount = 0,
}) => {
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const currentTheme = THEMES.find((t) => t.id === activeTheme) ?? THEMES[0];

  return (
    <header className="h-[52px] lg:h-[56px] shrink-0 border-b border-[var(--kb-border)] bg-[var(--kb-surface)] px-3 lg:px-6 flex items-center justify-between gap-2 lg:gap-6 relative z-30">
      {/* Zone 1: Brand wordmark */}
      <a
        href="/"
        className="text-base lg:text-lg font-bold tracking-tight text-[var(--kb-text)] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--kb-accent)] rounded"
      >
        KodaBridge
      </a>

      {/* Zone 2: Desktop navigation links */}
      <nav aria-label="Основна навігація" className="hidden lg:flex items-center gap-4 xl:gap-5 overflow-x-auto">
        {[
          { id: 'workbench', label: 'Редактор' },
          { id: 'chat', label: 'Чат ШІ' },
          { id: 'tasks', label: openTaskCount > 0 ? `Завдання (${openTaskCount})` : 'Завдання' },
          { id: 'memory', label: `Памʼять (${memoryCount})` },
          { id: 'skills', label: 'Скіли' },
          { id: 'websearch', label: 'Пошук' },
          { id: 'preview', label: 'Запуск' },
          { id: 'changes', label: 'Історія' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectSection(item.id as DesktopSection)}
            className={`text-xs xl:text-sm font-medium py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSection === item.id
                ? 'text-[var(--kb-text)] border-[var(--kb-accent)]'
                : 'text-[var(--kb-text-muted)] border-transparent hover:text-[var(--kb-text)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {/* Mobile compact connection summary */}
      <div className="flex lg:hidden items-center gap-1.5 text-xs text-[var(--kb-text-muted)] font-mono tabular-nums shrink-0">
        <span className="inline-flex items-center shrink-0" title={pcConnected ? 'ПК онлайн' : 'ПК очікує'}>
          <Monitor className={`w-3.5 h-3.5 ${pcConnected ? 'text-[var(--kb-success)]' : 'text-[var(--kb-text-muted)]'}`} />
        </span>
        <span className="inline-flex items-center gap-1 shrink-0" title={phoneConnected ? 'Телефон онлайн' : 'Код кімнати'}>
          <Smartphone className={`w-3.5 h-3.5 shrink-0 ${phoneConnected ? 'text-[var(--kb-accent-text)]' : 'text-[var(--kb-text-muted)]'}`} />
          <span>{roomId ?? '------'}</span>
        </span>
      </div>

      {/* Zone 3: GitHub, Command Palette, Theme Switcher & Connect CTA */}
      <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenGithubModal}
          aria-label="Підключити або відкрити GitHub"
          title="GitHub Проєкти та Коміти"
          data-testid="topbar-github-btn"
          className={`hidden sm:flex px-2 lg:px-2.5 py-1.5 text-xs font-medium border rounded-lg items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[34px] lg:min-h-[36px] ${
            githubConnected
              ? 'bg-[var(--kb-accent-soft)] border-[var(--kb-accent-border)] text-[var(--kb-accent-text)]'
              : 'bg-[var(--kb-elevated)] border-[var(--kb-border)] text-[var(--kb-text-body)] hover:opacity-90'
          }`}
        >
          <FolderGit2 className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden md:inline">GitHub</span>
        </button>

        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Відкрити палітру команд (Ctrl+K)"
          title="Палітра команд (Ctrl+K)"
          data-testid="command-palette-trigger"
          className="px-2 lg:px-2.5 py-1.5 text-xs font-medium text-[var(--kb-text-body)] bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[34px] lg:min-h-[36px]"
        >
          <Command className="w-3.5 h-3.5 text-[var(--kb-accent-text)]" />
          <span className="hidden sm:inline font-mono text-[11px]">Ctrl+K</span>
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setThemeMenuOpen((v) => !v)}
            aria-label="Змінити тему оформлення"
            aria-expanded={themeMenuOpen}
            data-testid="theme-switcher-trigger"
            className="px-2 lg:px-2.5 py-1.5 text-xs font-medium text-[var(--kb-text-body)] bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[34px] lg:min-h-[36px]"
          >
            <Palette className="w-3.5 h-3.5 text-[var(--kb-accent-text)]" />
            <span className="hidden xl:inline">{currentTheme.label}</span>
          </button>

          {themeMenuOpen && (
            <div
              role="menu"
              aria-label="Вибір теми оформлення"
              className="absolute right-0 mt-1.5 w-60 rounded-xl border border-[var(--kb-border)] bg-[var(--kb-surface)] shadow-2xl p-1.5 space-y-1 z-50"
            >
              {THEMES.map((theme) => {
                const selected = theme.id === activeTheme;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={selected}
                    data-testid={`theme-option-${theme.id}`}
                    onClick={() => {
                      onSelectTheme(theme.id);
                      setThemeMenuOpen(false);
                    }}
                    className={`w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2.5 cursor-pointer transition-colors ${
                      selected
                        ? 'bg-[var(--kb-accent-soft)] text-[var(--kb-text)]'
                        : 'text-[var(--kb-text-body)] hover:bg-[var(--kb-elevated)]'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full border border-[var(--kb-border)] shrink-0 flex items-center justify-center"
                      style={{ backgroundColor: theme.swatchBg }}
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: theme.swatchAccent }}
                      />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{theme.label}</div>
                      <div className="text-[11px] text-[var(--kb-text-muted)] truncate">
                        {theme.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="hidden sm:flex">
          <PWAInstallButton compact />
        </div>

        <button
          type="button"
          onClick={onOpenConnectModal}
          aria-label="Підключити ПК або телефон"
          className="px-2.5 lg:px-4 py-1.5 lg:py-2 text-xs lg:text-sm font-semibold text-[var(--kb-on-accent)] bg-[var(--kb-accent)] hover:bg-[var(--kb-accent-hover)] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[34px] lg:min-h-[38px]"
        >
          <span className="lg:hidden">{connected ? 'Звʼязок' : '...'}</span>
          <span className="hidden lg:inline">{connected ? 'Підключити ПК' : 'Зʼєднання...'}</span>
        </button>
      </div>
    </header>
  );
};
