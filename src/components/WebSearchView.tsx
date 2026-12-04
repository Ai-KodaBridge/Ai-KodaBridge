import React, { useState } from 'react';
import {
  ArrowLeft,
  Compass,
  ExternalLink,
  Globe,
  Link as LinkIcon,
  Loader2,
  Search,
  Sparkles,
} from 'lucide-react';
import type { WebBrowseResult, WebSearchResult } from '../shared/types';
import { ChatMarkdown } from './ChatMarkdown';

interface WebSearchViewProps {
  onSendMessage: (query: string, thinkingMode: 'fast' | 'deep') => void;
  aiBusy: boolean;
}

export const WebSearchView: React.FC<WebSearchViewProps> = ({ onSendMessage, aiBusy }) => {
  const [query, setQuery] = useState('');
  const [urlInput, setUrlInput] = useState('https://react.dev');
  const [answer, setAnswer] = useState('');
  const [results, setResults] = useState<WebSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activePage, setActivePage] = useState<WebBrowseResult | null>(null);
  const [browseHistory, setBrowseHistory] = useState<WebBrowseResult[]>([]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/search/web?q=${encodeURIComponent(trimmed)}`);
      const data = await res.json();
      if (res.ok && data.ok) {
        setAnswer(data.answer || '');
        setResults(data.results || []);
      } else {
        setError(data.error || 'Не вдалося виконати пошук в інтернеті');
      }
    } catch {
      setError('Помилка мережі при пошуку в інтернеті');
    } finally {
      setLoading(false);
    }
  };

  const openUrlInBrowser = async (targetUrl: string, pushHistory = true) => {
    const clean = targetUrl.trim();
    if (!clean || browsing) return;
    setBrowsing(true);
    setError(null);
    setUrlInput(clean);

    try {
      const res = await fetch(`/api/web/browse?url=${encodeURIComponent(clean)}`);
      const data = await res.json();
      if (res.ok && data.ok && data.page) {
        if (pushHistory && activePage) {
          setBrowseHistory((prev) => [...prev.slice(-10), activePage]);
        }
        setActivePage(data.page as WebBrowseResult);
        setUrlInput(data.page.url);
      } else {
        setError(data.error || 'Не вдалося відкрити сторінку');
      }
    } catch {
      setError('Помилка мережі при відкритті сторінки');
    } finally {
      setBrowsing(false);
    }
  };

  const handleGoBack = () => {
    if (browseHistory.length === 0) {
      setActivePage(null);
      return;
    }
    const prev = browseHistory[browseHistory.length - 1];
    setBrowseHistory((h) => h.slice(0, -1));
    setActivePage(prev);
    setUrlInput(prev.url);
  };

  return (
    <section
      aria-label="Пошук в інтернеті та вбудований браузер"
      className="flex-1 h-full overflow-y-auto bg-[var(--kb-bg)] p-4 lg:p-8"
    >
      <div className="max-w-4xl mx-auto space-y-5">
        <div>
          <h1 className="text-xl font-semibold text-[var(--kb-text)] flex items-center gap-2">
            <Globe className="w-5 h-5 text-[var(--kb-accent-text)]" />
            <span>Живий пошук і браузер інтернету</span>
          </h1>
          <p className="text-sm text-[var(--kb-text-muted)] mt-1">
            Шукайте актуальну інформацію без API-ключів, відкривайте сайти прямо тут та переходьте за посиланнями разом із ШІ.
          </p>
        </div>

        {/* Live Web Search Form */}
        <form onSubmit={handleSearch} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--kb-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Пошук в інтернеті (напр.: TypeScript 5.8 release, React docs)..."
              aria-label="Запит для пошуку в інтернеті"
              className="w-full pl-9 pr-3 py-2.5 text-sm bg-[var(--kb-surface)] border border-[var(--kb-border)] focus:border-[var(--kb-accent)] rounded-xl text-[var(--kb-text)] placeholder:text-[var(--kb-text-muted)] outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="px-4 py-2.5 text-xs font-semibold bg-[var(--kb-accent)] hover:bg-[var(--kb-accent-hover)] disabled:opacity-40 text-[var(--kb-on-accent)] rounded-xl flex items-center gap-2 cursor-pointer shrink-0"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            <span>Шукати</span>
          </button>
        </form>

        {/* Built-in Web Browser Address Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            openUrlInBrowser(urlInput);
          }}
          className="flex items-center gap-2 p-2 rounded-xl bg-[var(--kb-surface)] border border-[var(--kb-border)]"
        >
          {(activePage || browseHistory.length > 0) && (
            <button
              type="button"
              onClick={handleGoBack}
              aria-label="Назад у браузері"
              className="p-2 rounded-lg bg-[var(--kb-elevated)] text-[var(--kb-text-body)] hover:text-[var(--kb-text)] cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <Compass className="w-4 h-4 text-[var(--kb-accent-text)] ml-1 shrink-0" />
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Введіть URL сайту (напр.: https://nodejs.org/en)..."
            aria-label="URL адреса сторінки"
            className="flex-1 min-w-0 bg-transparent text-xs font-mono text-[var(--kb-text)] placeholder:text-[var(--kb-text-muted)] outline-none"
          />
          <button
            type="submit"
            disabled={browsing || !urlInput.trim()}
            className="px-3 py-1.5 text-xs font-medium bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] text-[var(--kb-text)] rounded-lg flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-40"
          >
            {browsing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Globe className="w-3.5 h-3.5" />}
            <span>Відкрити сайт</span>
          </button>
        </form>

        {error && (
          <div className="p-3 rounded-xl bg-[var(--kb-danger-soft)] border border-[var(--kb-danger-border)] text-xs text-[var(--kb-danger-text)]">
            {error}
          </div>
        )}

        {/* Active Web Page Reader */}
        {activePage && (
          <div
            data-testid="web-browser-reader"
            className="rounded-xl bg-[var(--kb-surface)] border border-[var(--kb-border)] overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[var(--kb-border)] bg-[var(--kb-elevated)]/50 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[var(--kb-text)] truncate">
                  {activePage.title}
                </h2>
                <div className="text-[11px] font-mono text-[var(--kb-text-muted)] truncate">
                  {activePage.url}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={aiBusy}
                  onClick={() =>
                    onSendMessage(
                      `Проаналізуй веб-сторінку ${activePage.url} («${activePage.title}»):\n\n${activePage.textContent.slice(0, 2500)}`,
                      'deep'
                    )
                  }
                  className="px-2.5 py-1.5 text-xs font-semibold bg-[var(--kb-accent)] text-[var(--kb-on-accent)] rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Розібрати з ШІ</span>
                </button>
                <a
                  href={activePage.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 rounded-lg border border-[var(--kb-border)] text-[var(--kb-text-muted)] hover:text-[var(--kb-text)]"
                  title="Відкрити в новій вкладці"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            <div className="p-4 max-h-[340px] overflow-y-auto text-xs text-[var(--kb-text-body)] whitespace-pre-wrap leading-relaxed font-sans">
              {activePage.textContent}
            </div>

            {activePage.links.length > 0 && (
              <div className="px-4 py-3 border-t border-[var(--kb-border)] bg-[var(--kb-bg)] space-y-2">
                <div className="text-[11px] font-semibold text-[var(--kb-text-muted)] uppercase tracking-wider flex items-center gap-1.5">
                  <LinkIcon className="w-3 h-3" />
                  <span>Посилання на сторінці ({activePage.links.length}) — натисніть щоб перейти</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activePage.links.slice(0, 14).map((lnk, idx) => (
                    <button
                      key={`${lnk.url}-${idx}`}
                      type="button"
                      disabled={browsing}
                      onClick={() => openUrlInBrowser(lnk.url)}
                      className="px-2.5 py-1 text-[11px] rounded-md bg-[var(--kb-surface)] hover:bg-[var(--kb-elevated)] border border-[var(--kb-border)] text-[var(--kb-accent-text)] truncate max-w-[240px] cursor-pointer"
                      title={lnk.url}
                    >
                      {lnk.text}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* AI Summary & Live Search Results */}
        {answer && (
          <div className="p-4 rounded-xl bg-[var(--kb-surface)] border border-[var(--kb-border)] text-sm">
            <ChatMarkdown text={answer} isUser={false} activeFilePath={null} />
          </div>
        )}

        {results.length > 0 && (
          <div className="space-y-3">
            <h2 className="text-xs font-semibold text-[var(--kb-text-muted)] uppercase tracking-wider">
              Результати пошуку ({results.length})
            </h2>
            {results.map((item, idx) => (
              <div
                key={idx}
                className="p-4 rounded-xl bg-[var(--kb-surface)] border border-[var(--kb-border)] space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--kb-text)]">{item.title}</h3>
                  {item.url && (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-[var(--kb-accent-text)] hover:underline inline-flex items-center gap-1 shrink-0"
                    >
                      <span>Вкладка</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                {item.url && (
                  <div className="text-[11px] font-mono text-[var(--kb-text-muted)] truncate">
                    {item.url}
                  </div>
                )}
                <p className="text-xs text-[var(--kb-text-body)] leading-relaxed">{item.snippet}</p>
                <div className="pt-1 flex flex-wrap justify-end gap-2">
                  {item.url && (
                    <button
                      type="button"
                      disabled={browsing}
                      onClick={() => openUrlInBrowser(item.url!)}
                      className="px-2.5 py-1 text-xs font-medium bg-[var(--kb-accent-soft)] hover:opacity-90 border border-[var(--kb-accent-border)] text-[var(--kb-accent-text)] rounded-lg flex items-center gap-1 cursor-pointer"
                    >
                      <Compass className="w-3.5 h-3.5" />
                      <span>Переглянути сторінку</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={() =>
                      onSendMessage(
                        `Знайди деталі та поясни тему з інтернету: "${item.title}" (${item.url || ''}) — ${item.snippet}`,
                        'fast'
                      )
                    }
                    className="px-2.5 py-1 text-xs font-medium bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] text-[var(--kb-text-body)] rounded-lg cursor-pointer"
                  >
                    Запитати ШІ
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
