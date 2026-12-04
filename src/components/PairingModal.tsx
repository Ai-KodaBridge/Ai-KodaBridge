import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  FolderOpen,
  Monitor,
  RotateCcw,
  Smartphone,
  Terminal,
  X,
} from 'lucide-react';
import type { ConnectedDevice, DeviceRole, WorkspaceSource } from '../shared/types';
import { formatPairingCode, isValidPairingCode } from '../shared/workspaceUtils';
import { supportsBrowserDirectoryPicker } from '../utils/pcFileSystem';
import { PWAInstallButton } from './PWAInstallButton';

interface PairingModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string | null;
  role: DeviceRole;
  onChangeRole: (role: DeviceRole) => void;
  workspaceSource: WorkspaceSource;
  workspaceName: string;
  devices: ConnectedDevice[];
  onJoinRoom: (code: string) => boolean;
  onMountPcFolder: () => Promise<boolean>;
  onResetSandbox: () => void;
  inlineMode?: boolean;
}

export const PairingModal: React.FC<PairingModalProps> = ({
  isOpen,
  onClose,
  roomId,
  role,
  onChangeRole,
  workspaceSource,
  workspaceName,
  devices,
  onJoinRoom,
  onMountPcFolder,
  onResetSandbox,
  inlineMode = false,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [joinInput, setJoinInput] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const phoneUrl =
    typeof window !== 'undefined' && roomId
      ? `${window.location.origin}/?pair=${roomId}&role=phone`
      : '';

  const agentCommand = roomId
    ? `node kodabridge-agent-${roomId}.mjs ./ваш-проєкт`
    : '';

  useEffect(() => {
    if (!phoneUrl) return;
    QRCode.toDataURL(phoneUrl, {
      width: 200,
      margin: 2,
      color: {
        dark: '#11100E',
        light: '#F7F4EE',
      },
    })
      .then((url) => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [phoneUrl]);

  if (!isOpen && !inlineMode) return null;

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const formatted = formatPairingCode(joinInput);
    if (!isValidPairingCode(formatted)) {
      setJoinError('Введіть 6-значний код кімнати з екрану вашого ПК');
      return;
    }
    if (onJoinRoom(formatted)) {
      setJoinInput('');
      setJoinError(null);
    }
  };

  const browserPickerAvailable = supportsBrowserDirectoryPicker();

  const content = (
    <div className="space-y-6">
      {/* Section 1: Phone <-> PC Sync */}
      <div className="p-4 rounded-xl bg-[var(--kb-bg)] border border-[var(--kb-border)] space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1 flex-1 min-w-[220px]">
            <h3 className="text-sm font-semibold text-[var(--kb-text)] flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[var(--kb-accent-text)]" />
              <span>Керування з телефону</span>
            </h3>
            <p className="text-xs text-[var(--kb-text-muted)] leading-relaxed">
              Відскануйте QR-код камерою телефону або введіть код кімнати, щоб відкривати файли й давати команди ШІ прямо зі смартфона.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-2">
              <div className="px-3 py-1.5 rounded-lg bg-[var(--kb-surface)] border border-[var(--kb-border)] font-mono text-base font-bold tracking-widest text-[var(--kb-text)] tabular-nums">
                {roomId ?? '------'}
              </div>
              <button
                type="button"
                onClick={() => copyText('link', phoneUrl)}
                className="px-3 py-2 text-xs font-medium text-[var(--kb-text-body)] bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] rounded-lg flex items-center gap-1.5 cursor-pointer min-h-[38px]"
              >
                {copiedKey === 'link' ? (
                  <Check className="w-3.5 h-3.5 text-[var(--kb-success)]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'link' ? 'Скопійовано' : 'Копіювати посилання'}</span>
              </button>
            </div>
          </div>

          {qrDataUrl && (
            <div className="p-2 bg-[#F7F4EE] border border-[var(--kb-border)] rounded-xl shrink-0">
              <img
                src={qrDataUrl}
                alt={`QR-код для підключення до кімнати ${roomId}`}
                referrerPolicy="no-referrer"
                className="w-28 h-28 block"
              />
            </div>
          )}
        </div>

        <form onSubmit={handleJoin} className="pt-3 border-t border-[var(--kb-border-subtle)] flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[180px]">
            <label htmlFor="pair-code-input" className="block text-xs text-[var(--kb-text-muted)] mb-1">
              Або підключіться до іншої кімнати за кодом
            </label>
            <input
              id="pair-code-input"
              type="text"
              value={joinInput}
              onChange={(e) => {
                setJoinInput(formatPairingCode(e.target.value));
                if (joinError) setJoinError(null);
              }}
              placeholder="Напр.: A7K2M9"
              className="w-full px-3 py-2 text-sm font-mono uppercase placeholder:normal-case bg-[var(--kb-surface)] border border-[var(--kb-border)] focus:border-[var(--kb-accent)] rounded-lg text-[var(--kb-text)] outline-none min-h-[40px]"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-semibold bg-[var(--kb-accent)] hover:bg-[var(--kb-accent-hover)] text-[var(--kb-on-accent)] rounded-lg cursor-pointer min-h-[40px]"
          >
            Приєднатися
          </button>
          {joinError && <p className="w-full text-xs text-[var(--kb-danger)]">{joinError}</p>}
        </form>

        {/* Install as Mobile / Desktop App */}
        <div className="pt-3 border-t border-[var(--kb-border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-[200px] flex-1">
            <div className="text-xs font-semibold text-[var(--kb-text)]">
              Встановити як додаток на телефон і ПК
            </div>
            <p className="text-[11px] text-[var(--kb-text-muted)] mt-0.5">
              У Chrome на Android натисніть меню ⋮ → «Додати на головний екран» (або кнопку встановлення поруч) — відкриється як окремий додаток.
            </p>
          </div>
          <PWAInstallButton />
        </div>

        {/* Device Mode Switch */}
        <div className="pt-3 border-t border-[var(--kb-border-subtle)] flex items-center justify-between gap-3">
          <span className="text-xs text-[var(--kb-text-muted)]">Режим поточного пристрою</span>
          <div className="flex items-center p-0.5 bg-[var(--kb-surface)] border border-[var(--kb-border)] rounded-lg">
            <button
              type="button"
              onClick={() => onChangeRole('pc')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                role === 'pc' ? 'bg-[var(--kb-elevated)] text-[var(--kb-text)]' : 'text-[var(--kb-text-muted)]'
              }`}
            >
              ПК
            </button>
            <button
              type="button"
              onClick={() => onChangeRole('phone')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                role === 'phone' ? 'bg-[var(--kb-elevated)] text-[var(--kb-text)]' : 'text-[var(--kb-text-muted)]'
              }`}
            >
              Телефон
            </button>
          </div>
        </div>
      </div>

      {/* Section 2: Real PC File Access */}
      <div className="p-4 rounded-xl bg-[var(--kb-bg)] border border-[var(--kb-border)] divide-y divide-[var(--kb-border-subtle)]">
        <div className="pb-3.5 flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--kb-text)] flex items-center gap-2">
              <Monitor className="w-4 h-4 text-[var(--kb-success)]" />
              <span>Доступ до файлів на ПК</span>
            </h3>
            <p className="text-xs text-[var(--kb-text-muted)] mt-0.5">
              Активне джерело: <strong className="text-[var(--kb-text)]">{workspaceName}</strong> ({workspaceSource})
            </p>
          </div>
          {workspaceSource !== 'sandbox' && (
            <button
              type="button"
              onClick={onResetSandbox}
              className="px-2.5 py-1.5 text-xs text-[var(--kb-text-muted)] hover:text-[var(--kb-text)] border border-[var(--kb-border)] rounded-lg flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Пісочниця</span>
            </button>
          )}
        </div>

        {/* Option A: Browser Folder Picker */}
        <div className="py-3.5 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-[var(--kb-text)]">
                Варіант 1: Прямий вибір папки у браузері ПК
              </div>
              <p className="text-xs text-[var(--kb-text-muted)] mt-0.5">
                Працює у Chrome, Edge та Brave. Дає змогу читати й зберігати зміни прямо на диск ПК.
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const ok = await onMountPcFolder();
                if (ok && !inlineMode) onClose();
              }}
              className="px-3.5 py-2 text-xs font-medium bg-[var(--kb-success-btn)] hover:bg-[var(--kb-success-btn-hover)] text-white rounded-lg flex items-center gap-1.5 shrink-0 cursor-pointer min-h-[38px]"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Обрати папку</span>
            </button>
          </div>
          {!browserPickerAvailable && (
            <p className="text-[11px] text-[var(--kb-warning)]">
              У цьому вікні прямий вибір папки може бути обмежений політикою браузера — скористайтеся Варіантом 2 нижче.
            </p>
          )}
        </div>

        {/* Option B: Lightweight Cloud-Connected PC App */}
        <div className="pt-3.5 space-y-2.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex-1 min-w-[220px]">
              <div className="text-xs font-semibold text-[var(--kb-text)] flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-[var(--kb-accent-text)]" />
                <span>Варіант 2: Легкий додаток-конектор для ПК (0% навантаження на ШІ)</span>
              </div>
              <p className="text-xs text-[var(--kb-text-muted)] mt-0.5">
                Весь ШІ працює в хмарі, а локальний конектор (~20 МБ ОЗП, Node.js 22+) лише відкриває та зберігає обрані файли на вашому ПК.
              </p>
            </div>
            {roomId && (
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <a
                  href={`/api/agent/launcher?room=${roomId}&os=win`}
                  download={`kodabridge-pc-${roomId}.bat`}
                  className="px-2.5 py-1.5 text-xs font-semibold bg-[var(--kb-accent)] hover:bg-[var(--kb-accent-hover)] text-[var(--kb-on-accent)] rounded-lg flex items-center gap-1 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Windows (.bat)</span>
                </a>
                <a
                  href={`/api/agent/launcher?room=${roomId}&os=mac`}
                  download={`kodabridge-pc-${roomId}.command`}
                  className="px-2.5 py-1.5 text-xs font-medium bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] text-[var(--kb-text)] rounded-lg flex items-center gap-1 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>macOS/Linux</span>
                </a>
                <a
                  href={`/api/agent/script?room=${roomId}`}
                  download={`kodabridge-agent-${roomId}.mjs`}
                  className="px-2.5 py-1.5 text-xs font-medium bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] text-[var(--kb-text-body)] rounded-lg flex items-center gap-1 whitespace-nowrap"
                >
                  <span>.mjs</span>
                </a>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-[var(--kb-surface)] border border-[var(--kb-border)] font-mono text-xs text-[var(--kb-text-body)] overflow-x-auto">
            <span className="truncate">{agentCommand}</span>
            <button
              type="button"
              onClick={() => copyText('agent', agentCommand)}
              aria-label="Скопіювати команду запуску PC-агента"
              className="text-[var(--kb-text-muted)] hover:text-[var(--kb-text)] shrink-0 cursor-pointer"
            >
              {copiedKey === 'agent' ? (
                <Check className="w-3.5 h-3.5 text-[var(--kb-success)]" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Connected Devices List */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold text-[var(--kb-text-muted)]">
          Підключені пристрої ({devices.length})
        </h3>
        {devices.length === 0 ? (
          <p className="text-xs text-[var(--kb-text-muted)]">Немає активних підключень</p>
        ) : (
          <div className="divide-y divide-[var(--kb-border-subtle)] border border-[var(--kb-border)] rounded-lg bg-[var(--kb-bg)]">
            {devices.map((d) => (
              <div key={d.clientId} className="px-3 py-2 flex items-center justify-between text-xs">
                <span className="text-[var(--kb-text)] font-medium">{d.label}</span>
                <span className="text-[var(--kb-text-muted)] font-mono">
                  {d.role === 'phone' ? 'Телефон' : d.role === 'pc-agent' ? 'PC-агент' : 'ПК браузер'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  if (inlineMode) {
    return <div className="p-4 overflow-y-auto h-full bg-[var(--kb-surface)]">{content}</div>;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Підключення ПК і телефону"
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-[var(--kb-surface)] border border-[var(--kb-border)] rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--kb-border)] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--kb-text)]">Підключення ПК і телефону</h2>
            <p className="text-xs text-[var(--kb-text-muted)]">
              Синхронізація файлів та керування ШІ у реальному часі
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити вікно підключення"
            className="p-2 rounded-lg text-[var(--kb-text-muted)] hover:text-[var(--kb-text)] hover:bg-[var(--kb-elevated)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto">{content}</div>
      </div>
    </div>
  );
};
