import React, { useState } from 'react';
import { Code2, Play, RefreshCw, Terminal } from 'lucide-react';

interface ProjectPreviewRunnerProps {
  filePaths: string[];
  activeFilePath: string | null;
  activeFileContent: string;
}

export const ProjectPreviewRunner: React.FC<ProjectPreviewRunnerProps> = ({
  filePaths,
  activeFilePath,
  activeFileContent,
}) => {
  const [running, setRunning] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);

  const hasIndexHtml = filePaths.includes('index.html');
  const targetHtml =
    hasIndexHtml || (activeFilePath && activeFilePath.endsWith('.html'))
      ? activeFileContent
      : `<!doctype html>
<html lang="uk">
<head>
  <meta charset="UTF-8" />
  <title>KodaBridge Live Preview</title>
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
</head>
<body class="bg-slate-950 text-slate-100 p-8 font-sans">
  <div class="max-w-xl mx-auto p-6 rounded-2xl bg-slate-900 border border-slate-800 shadow-xl space-y-4">
    <h1 class="text-xl font-bold text-sky-400">KodaBridge Live Sandbox Preview</h1>
    <p class="text-sm text-slate-300">Активний файл: <code class="text-amber-400 font-mono">${activeFilePath || 'немає'}</code></p>
    <div class="p-4 rounded-xl bg-slate-950 font-mono text-xs text-emerald-400 overflow-x-auto max-h-60">
      <pre>${activeFileContent ? activeFileContent.replace(/</g, '&lt;').replace(/>/g, '&gt;') : '// Порожньо'}</pre>
    </div>
  </div>
</body>
</html>`;

  return (
    <section
      aria-label="Запуск та перегляд проєктів"
      className="flex-1 h-full flex flex-col bg-[var(--kb-bg)] overflow-hidden"
    >
      <div className="px-4 py-2.5 border-b border-[var(--kb-border)] bg-[var(--kb-surface)] flex items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-sm font-semibold text-[var(--kb-text)] flex items-center gap-2">
            <Play className="w-4 h-4 text-[var(--kb-success)]" />
            <span>Запуск та попередній перегляд проєкту</span>
          </h1>
          <p className="text-xs text-[var(--kb-text-muted)]">
            Миттєвий запуск живого середовища для перевірки коду та інтерфейсу.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setRefreshKey((k) => k + 1)}
            aria-label="Перезапустити проєкт"
            className="px-3 py-1.5 text-xs font-medium text-[var(--kb-text-body)] bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] rounded-lg flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Перезапустити</span>
          </button>
        </div>
      </div>

      <div className="flex-1 flex min-h-0 bg-[var(--kb-code-bg)]">
        <div className="flex-1 relative flex flex-col min-w-0">
          <iframe
            key={refreshKey}
            title="Live Applet Preview"
            srcDoc={targetHtml}
            sandbox="allow-scripts allow-modals allow-forms"
            className="w-full h-full border-0 bg-white"
          />
        </div>
      </div>
    </section>
  );
};
