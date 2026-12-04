import React, { useState } from 'react';
import { ExternalLink, Globe, Loader2, Search } from 'lucide-react';
import { ChatMarkdown } from './ChatMarkdown';

interface WebSearchViewProps {
  onSendMessage: (query: string, thinkingMode: 'fast' | 'deep') => void;
  aiBusy: boolean;
}

export const WebSearchView: React.FC<WebSearchViewProps> = ({ onSendMessage, aiBusy }) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Array<{ title: string; snippet: string; url?: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <section
      aria-label="Пошук в інтернеті та веб-документація"
      className="flex-1 h-full overflow-y-auto bg-[var(--kb-bg)] p-4 lg:p-8"
    >
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-[var(--kb-text)] flex items-center gap-2">
            <Globe className="w-5 h-5 text-[var(--kb-accent-text)]" />
            <span>Пошук в інтернеті та документації</span>
          </h1>
          <p className="text-sm text-[var(--kb-text-muted)] mt-1">
            Шукайте актуальну інформацію, API довідники, бібліотеки та рішення завдань прямо в хмарі з підказками ШІ.
          </p>
        </div>

        <form onSubmit={handleSearch} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--kb-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Що знайти в інтернеті? (напр.: React 19 documentation, Tailwind v4 config)..."
              className="w-full pl-9 pr-3 py-2.5 text-sm bg-[var(--kb-surface)] border border-[var(--kb-border)] focus:border-[var(--kb-accent)] rounded-xl text-[var(--kb-text)] placeholder:text-[var(--kb-text-muted)] outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="px-5 py-2.5 text-xs font-semibold bg-[var(--kb-accent)] hover:bg-[var(--kb-accent-hover)] disabled:opacity-40 text-[var(--kb-on-accent)] rounded-xl flex items-center gap-2 cursor-pointer shrink-0"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            <span>Шукати</span>
          </button>
        </form>

        {error && (
          <div className="p-3 rounded-xl bg-[var(--kb-danger-soft)] border border-[var(--kb-danger-border)] text-xs text-[var(--kb-danger-text)]">
            {error}
          </div>
        )}

        <div className="space-y-4">
          {results.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-xs font-semibold text-[var(--kb-text-muted)] uppercase tracking-wider">
                Результати пошуку ({results.length})
              </h2>
              {results.map((item, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl bg-[var(--kb-surface)] border border-[var(--kb-border)] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[var(--kb-text)]">{item.title}</h3>
                    {item.url && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-[var(--kb-accent-text)] hover:underline inline-flex items-center gap-1 shrink-0"
                      >
                        <span>Джерело</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <p className="text-xs text-[var(--kb-text-body)] leading-relaxed">{item.snippet}</p>
                  <div className="pt-2 flex justify-end">
                    <button
                      type="button"
                      disabled={aiBusy}
                      onClick={() => onSendMessage(`Проаналізуй цю тему з інтернету: "${item.title}" — ${item.snippet}`, 'fast')}
                      className="px-2.5 py-1 text-xs font-medium bg-[var(--kb-elevated)] hover:opacity-90 border border-[var(--kb-border)] text-[var(--kb-accent-text)] rounded-lg cursor-pointer"
                    >
                      Запитати ШІ про це
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
