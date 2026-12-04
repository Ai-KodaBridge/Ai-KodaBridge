import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="px-3 py-1.5 text-xs font-medium text-[var(--kb-text-body)] bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[36px]"
      >
        <Download className="w-3.5 h-3.5 text-[var(--kb-accent-text)]" />
        <span>{compact ? 'Додаток' : 'Встановити додаток'}</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        aria-label="Встановити мобільний додаток"
        className="px-2.5 lg:px-3 py-1.5 text-xs font-medium text-[var(--kb-text-body)] bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] rounded-lg flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[36px]"
      >
        <Smartphone className="w-3.5 h-3.5 text-[var(--kb-accent-text)]" />
        <span>{compact ? 'Додаток' : 'Встановити додаток'}</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Встановлення додатку KodaBridge на смартфон і ПК"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-[var(--kb-surface)] border border-[var(--kb-border)] p-5 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--kb-text)]">
                {isIOS ? 'Встановити на iPhone / iPad' : 'Встановити на смартфон або ПК'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Закрити інструкцію"
                className="p-1 text-[var(--kb-text-muted)] hover:text-[var(--kb-text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <p className="text-xs text-[var(--kb-text-body)] leading-relaxed">
                1. Відкрийте сторінку в <strong>Safari</strong> і натисніть <strong>Поділитися</strong>.<br />
                2. Прогорніть униз і оберіть <strong>На екран «Додому»</strong>.<br />
                3. Додаток запускатиметься на весь екран як нативний застосунок.
              </p>
            ) : (
              <p className="text-xs text-[var(--kb-text-body)] leading-relaxed">
                1. На <strong>Android (Chrome)</strong>: відкрийте меню <strong>⋮</strong> у правому верхньому куті та оберіть <strong>«Встановити додаток»</strong> або <strong>«Додати на головний екран»</strong>.<br />
                2. На <strong>ПК (Chrome / Edge)</strong>: натисніть значок встановлення в правій частині адресного рядка.<br />
                3. Після встановлення додаток працює як самостійний застосунок із швидкими ярликами.
              </p>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2 text-xs font-semibold bg-[var(--kb-accent)] hover:bg-[var(--kb-accent-hover)] text-[var(--kb-on-accent)] rounded-lg cursor-pointer"
            >
              Зрозуміло
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-[70px] lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-[var(--kb-warning)] px-3 py-1.5 text-xs font-medium text-[#11100E] shadow-lg"
    >
      <span>Немає інтернету — використано кешований режим</span>
    </div>
  );
};
