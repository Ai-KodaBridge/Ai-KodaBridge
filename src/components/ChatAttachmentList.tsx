import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  FileArchive,
  FileCode2,
  FileText,
  FolderPlus,
  Image as ImageIcon,
  Music,
  Video,
  X,
} from 'lucide-react';
import type { ChatAttachmentSummary } from '../shared/types';

interface ChatAttachmentListProps {
  attachments: ChatAttachmentSummary[];
  isUserMessage?: boolean;
  onImportArchiveProject?: (attachmentId: string) => Promise<boolean> | void;
}

export function formatAttachmentSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export const ChatAttachmentList: React.FC<ChatAttachmentListProps> = ({
  attachments,
  isUserMessage = false,
  onImportArchiveProject,
}) => {
  const [expandedArchives, setExpandedArchives] = useState<Record<string, boolean>>({});
  const [importingId, setImportingId] = useState<string | null>(null);
  const [importedIds, setImportedIds] = useState<Record<string, boolean>>({});
  const [lightboxAtt, setLightboxAtt] = useState<ChatAttachmentSummary | null>(null);

  if (!attachments || attachments.length === 0) return null;

  const toggleArchive = (id: string) => {
    setExpandedArchives((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleImport = async (id: string) => {
    if (!onImportArchiveProject || importingId) return;
    setImportingId(id);
    try {
      const ok = await onImportArchiveProject(id);
      if (ok !== false) {
        setImportedIds((prev) => ({ ...prev, [id]: true }));
      }
    } finally {
      setImportingId(null);
    }
  };

  const cardBg = isUserMessage
    ? 'bg-black/20 border-white/20 text-white'
    : 'bg-[var(--kb-surface)] border-[var(--kb-border)] text-[var(--kb-text)]';
  const mutedText = isUserMessage ? 'text-white/75' : 'text-[var(--kb-text-muted)]';

  return (
    <>
      <div className="space-y-2 mb-2" data-testid="message-attachments">
        {attachments.map((att) => {
          const isRasterImage =
            att.kind === 'image' && att.mimeType !== 'image/svg+xml' && Boolean(att.previewUrl);

          if (isRasterImage && att.previewUrl) {
            return (
              <div
                key={att.id}
                className={`rounded-lg border overflow-hidden ${cardBg}`}
                data-testid={`attachment-card-${att.id}`}
              >
                <button
                  type="button"
                  onClick={() => setLightboxAtt(att)}
                  className="block w-full bg-black/30 cursor-pointer"
                  aria-label={`Переглянути зображення ${att.name}`}
                >
                  <img
                    src={att.previewUrl}
                    alt={att.name}
                    className="max-h-52 w-full object-contain mx-auto"
                    loading="lazy"
                  />
                </button>
                <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-medium">{att.name}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={mutedText}>{formatAttachmentSize(att.size)}</span>
                    <a
                      href={`${att.previewUrl}?download=1`}
                      download={att.name}
                      aria-label={`Завантажити ${att.name}`}
                      className="hover:opacity-80"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            );
          }

          if (att.kind === 'video' && att.previewUrl) {
            return (
              <div
                key={att.id}
                className={`rounded-lg border overflow-hidden ${cardBg}`}
                data-testid={`attachment-card-${att.id}`}
              >
                <video
                  controls
                  playsInline
                  preload="metadata"
                  src={att.previewUrl}
                  className="max-h-52 w-full bg-black"
                />
                <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Video className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-medium">{att.name}</span>
                  </div>
                  <span className={`shrink-0 ${mutedText}`}>{formatAttachmentSize(att.size)}</span>
                </div>
              </div>
            );
          }

          if (att.kind === 'audio' && att.previewUrl) {
            return (
              <div
                key={att.id}
                className={`rounded-lg border p-2 space-y-1.5 ${cardBg}`}
                data-testid={`attachment-card-${att.id}`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Music className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-medium">{att.name}</span>
                  </div>
                  <span className={`shrink-0 ${mutedText}`}>{formatAttachmentSize(att.size)}</span>
                </div>
                <audio controls src={att.previewUrl} className="w-full h-8" />
              </div>
            );
          }

          if (att.kind === 'archive') {
            const expanded = Boolean(expandedArchives[att.id]);
            const entries = att.archiveEntries ?? [];
            const fileCount = att.archiveFileCount ?? entries.length;
            const imported = Boolean(importedIds[att.id]);

            return (
              <div
                key={att.id}
                className={`rounded-lg border p-2 space-y-1.5 ${cardBg}`}
                data-testid={`attachment-card-${att.id}`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <FileArchive className="w-4 h-4 shrink-0" />
                    <span className="truncate font-semibold">{att.name}</span>
                  </div>
                  <span className={`text-[11px] shrink-0 ${mutedText}`}>
                    {formatAttachmentSize(att.size)} · {fileCount} файл.
                  </span>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  {entries.length > 0 && (
                    <button
                      type="button"
                      onClick={() => toggleArchive(att.id)}
                      className={`px-2 py-0.5 rounded text-[11px] border flex items-center gap-1 cursor-pointer ${
                        isUserMessage
                          ? 'bg-white/10 border-white/25 text-white hover:bg-white/20'
                          : 'bg-[var(--kb-elevated)] border-[var(--kb-border)] text-[var(--kb-text-body)]'
                      }`}
                    >
                      {expanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                      <span>{expanded ? 'Сховати список' : 'Файли в архіві'}</span>
                    </button>
                  )}

                  {onImportArchiveProject && fileCount > 0 && (
                    <button
                      type="button"
                      data-testid={`import-archive-${att.id}`}
                      disabled={importingId === att.id || imported}
                      onClick={() => handleImport(att.id)}
                      className={`px-2 py-0.5 rounded text-[11px] border flex items-center gap-1 cursor-pointer disabled:opacity-70 ${
                        isUserMessage
                          ? 'bg-white/15 border-white/30 text-white hover:bg-white/25'
                          : 'bg-[var(--kb-accent-soft)] border-[var(--kb-accent-border)] text-[var(--kb-accent-text)]'
                      }`}
                    >
                      <FolderPlus className="w-3 h-3" />
                      <span>
                        {imported
                          ? 'Імпортовано у проєкт'
                          : importingId === att.id
                          ? 'Імпорт...'
                          : 'У проєкт'}
                      </span>
                    </button>
                  )}
                </div>

                {expanded && entries.length > 0 && (
                  <ul className="max-h-32 overflow-y-auto text-[11px] font-mono space-y-0.5 pt-1 border-t border-white/15">
                    {entries.map((entry) => (
                      <li key={entry.path} className="flex items-center justify-between gap-2 truncate">
                        <span className="truncate">{entry.path}</span>
                        <span className={`shrink-0 ${mutedText}`}>{formatAttachmentSize(entry.size)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          }

          const Icon = att.kind === 'code' ? FileCode2 : FileText;
          return (
            <div
              key={att.id}
              className={`rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2 text-xs ${cardBg}`}
              data-testid={`attachment-card-${att.id}`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <div className="truncate font-medium">{att.name}</div>
                  {att.textPreview && (
                    <div className={`text-[10px] truncate font-mono ${mutedText}`}>{att.textPreview}</div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className={`text-[11px] ${mutedText}`}>{formatAttachmentSize(att.size)}</span>
                {att.previewUrl && (
                  <a
                    href={`${att.previewUrl}?download=1`}
                    download={att.name}
                    aria-label={`Завантажити ${att.name}`}
                    className="hover:opacity-80"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {lightboxAtt && lightboxAtt.previewUrl && (
        <div
          role="dialog"
          aria-label={`Перегляд зображення ${lightboxAtt.name}`}
          onClick={() => setLightboxAtt(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            className="relative max-w-4xl max-h-[90vh] flex flex-col items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxAtt(null)}
              aria-label="Закрити перегляд"
              className="self-end p-2 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={lightboxAtt.previewUrl}
              alt={lightboxAtt.name}
              className="max-h-[80vh] max-w-full rounded-xl object-contain shadow-2xl"
            />
            <div className="text-xs text-white/80 font-mono">{lightboxAtt.name}</div>
          </div>
        </div>
      )}
    </>
  );
};
