import type { GoogleGenAI } from '@google/genai';
import type { WebBrowseLink, WebBrowseResult, WebSearchResult } from '../shared/types.ts';
import { validateSafeExternalUrl } from './serverSecurity.ts';

const MAX_FETCH_BYTES = 1_500_000;
const FETCH_TIMEOUT_MS = 8500;
const USER_AGENT =
  'Mozilla/5.0 (compatible; KodaBridge/1.0; +https://github.com) AppleWebKit/537.36';

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    });
}

export function normalizeExternalUrlInput(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (!trimmed.includes('://') && /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(?:[/:?#].*)?$/.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

export function extractReadablePageFromHtml(html: string, baseUrl: string): WebBrowseResult {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ')).trim()
    : baseUrl;

  const links: WebBrowseLink[] = [];
  const seenUrls = new Set<string>();
  const linkRegex = /<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a>/gi;
  let linkMatch: RegExpExecArray | null;
  while ((linkMatch = linkRegex.exec(html)) !== null && links.length < 25) {
    const rawHref = (linkMatch[1] ?? linkMatch[2] ?? linkMatch[3] ?? '').trim();
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) continue;

    let resolved: string;
    try {
      resolved = new URL(decodeHtmlEntities(rawHref), baseUrl).toString();
    } catch {
      continue;
    }

    const check = validateSafeExternalUrl(resolved);
    if (!check.ok) continue;

    const cleanUrl = check.url.toString();
    if (seenUrls.has(cleanUrl)) continue;

    const labelRaw = linkMatch[4]
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ');
    const text = decodeHtmlEntities(labelRaw).trim().slice(0, 120);
    if (!text) continue;

    seenUrls.add(cleanUrl);
    links.push({ text, url: cleanUrl });
  }

  const stripped = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(?:p|div|section|article|header|footer|aside|li|tr|h[1-6]|pre|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const text = decodeHtmlEntities(stripped)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 12000);

  return {
    url: baseUrl,
    title: title || baseUrl,
    contentType: 'text/html',
    textContent: text || '(Сторінка не містить текстового вмісту)',
    links,
    fetchedAt: Date.now(),
  };
}

async function readResponseWithLimit(res: Response, maxBytes = MAX_FETCH_BYTES): Promise<string> {
  if (!res.body) {
    const text = await res.text();
    return text.slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      const remaining = maxBytes - (total - value.byteLength);
      if (remaining > 0) chunks.push(value.subarray(0, remaining));
      await reader.cancel().catch(() => {});
      break;
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(chunks.reduce((acc, c) => acc + c.byteLength, 0));
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

export async function safeExternalFetch(
  rawUrl: string,
  accept = 'text/html,application/xhtml+xml,application/json,text/plain;q=0.9,*/*;q=0.8'
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = normalizeExternalUrlInput(rawUrl);

  for (let hop = 0; hop <= 3; hop++) {
    const check = validateSafeExternalUrl(currentUrl);
    if (!check.ok) {
      throw new Error(check.reason);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(check.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': USER_AGENT,
          Accept: accept,
          'Accept-Language': 'uk,en-US;q=0.9,en;q=0.8',
        },
        signal: controller.signal,
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location) {
          throw new Error(`Перенаправлення (${res.status}) без заголовка Location`);
        }
        currentUrl = new URL(location, check.url).toString();
        continue;
      }

      return { response: res, finalUrl: check.url.toString() };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Забагато перенаправлень URL');
}

export async function fetchAndParseWebpage(rawUrl: string): Promise<WebBrowseResult> {
  const { response, finalUrl } = await safeExternalFetch(rawUrl);
  if (!response.ok) {
    throw new Error(`Сервер повернув статус ${response.status} для ${finalUrl}`);
  }

  const contentType = (response.headers.get('content-type') || 'text/plain').split(';')[0].trim();
  const body = await readResponseWithLimit(response);

  if (contentType.includes('html') || /^\s*<!doctype|^\s*<html/i.test(body)) {
    const parsed = extractReadablePageFromHtml(body, finalUrl);
    return { ...parsed, contentType };
  }

  return {
    url: finalUrl,
    title: finalUrl.split('/').filter(Boolean).pop() || finalUrl,
    contentType,
    textContent: body.trim().slice(0, 12000) || '(Порожня відповідь)',
    links: [],
    fetchedAt: Date.now(),
  };
}

function extractDdgRedirectUrl(rawHref: string): string | null {
  try {
    const normalized = rawHref.startsWith('//') ? `https:${rawHref}` : rawHref;
    const u = new URL(normalized, 'https://duckduckgo.com');
    const target = u.searchParams.get('uddg') || normalized;
    const check = validateSafeExternalUrl(target);
    return check.ok ? check.url.toString() : null;
  } catch {
    return null;
  }
}

export function parseDuckDuckGoHtmlResults(html: string): WebSearchResult[] {
  const results: WebSearchResult[] = [];
  const seen = new Set<string>();
  const linkRegex = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snippetRegex = /<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;

  const snippets: string[] = [];
  let sMatch: RegExpExecArray | null;
  while ((sMatch = snippetRegex.exec(html)) !== null) {
    const raw = (sMatch[1] || sMatch[2] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    snippets.push(decodeHtmlEntities(raw).trim());
  }

  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = linkRegex.exec(html)) !== null && results.length < 8) {
    const url = extractDdgRedirectUrl(decodeHtmlEntities(match[1]));
    const title = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim();
    const snippet = snippets[idx] || '';
    idx++;

    if (!url || !title || seen.has(url)) continue;
    seen.add(url);
    results.push({ title, url, snippet });
  }
  return results;
}

async function searchDuckDuckGoHtml(query: string): Promise<WebSearchResult[]> {
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const { response } = await safeExternalFetch(url, 'text/html');
    if (!response.ok) return [];
    const html = await readResponseWithLimit(response, 500_000);
    return parseDuckDuckGoHtmlResults(html);
  } catch {
    return [];
  }
}

async function searchDuckDuckGoInstant(query: string): Promise<{
  abstract: string;
  results: WebSearchResult[];
}> {
  try {
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
    const { response } = await safeExternalFetch(url, 'application/json');
    if (!response.ok) return { abstract: '', results: [] };
    const data = (await response.json()) as {
      Heading?: string;
      AbstractText?: string;
      AbstractURL?: string;
      RelatedTopics?: Array<{
        Text?: string;
        FirstURL?: string;
        Topics?: Array<{ Text?: string; FirstURL?: string }>;
      }>;
    };

    const results: WebSearchResult[] = [];
    if (data.AbstractURL && data.AbstractText) {
      const check = validateSafeExternalUrl(data.AbstractURL);
      if (check.ok) {
        results.push({
          title: data.Heading || query,
          url: check.url.toString(),
          snippet: data.AbstractText.slice(0, 260),
        });
      }
    }

    for (const topic of data.RelatedTopics || []) {
      const nested = topic.Topics ? topic.Topics : [topic];
      for (const item of nested) {
        if (results.length >= 5) break;
        if (item.FirstURL && item.Text) {
          const check = validateSafeExternalUrl(item.FirstURL);
          if (check.ok) {
            results.push({
              title: item.Text.split(' - ')[0].slice(0, 90),
              url: check.url.toString(),
              snippet: item.Text.slice(0, 220),
            });
          }
        }
      }
    }

    return { abstract: data.AbstractText || '', results };
  } catch {
    return { abstract: '', results: [] };
  }
}

async function searchWikipedia(query: string): Promise<WebSearchResult[]> {
  const hasCyrillic = /[а-яіїєґА-ЯІЇЄҐ]/.test(query);
  const host = hasCyrillic ? 'uk.wikipedia.org' : 'en.wikipedia.org';
  try {
    const url = `https://${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query
    )}&utf8=1&format=json&srlimit=4`;
    const { response } = await safeExternalFetch(url, 'application/json');
    if (!response.ok) return [];
    const data = (await response.json()) as {
      query?: {
        search?: Array<{ title: string; snippet?: string }>;
      };
    };
    const items = data.query?.search || [];
    return items.map((item) => ({
      title: `${item.title} — Wikipedia`,
      url: `https://${host}/wiki/${encodeURIComponent(item.title.replace(/\s+/g, '_'))}`,
      snippet: decodeHtmlEntities((item.snippet || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).trim(),
    }));
  } catch {
    return [];
  }
}

export async function searchLiveWeb(
  query: string,
  geminiClient?: GoogleGenAI | null
): Promise<{ answer: string; sources: WebSearchResult[]; mode: string }> {
  const cleanQuery = query.trim();
  if (!cleanQuery) {
    throw new Error('Введіть пошуковий запит');
  }

  // 1. Optional Gemini Google Search grounding
  if (geminiClient) {
    try {
      const response = await geminiClient.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `Знайди актуальну інформацію та дай структуровану відповідь українською мовою на запит: "${cleanQuery}". Наведи ключові факти та практичні приклади.`,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });
      const candidate = response.candidates?.[0];
      const chunks = candidate?.groundingMetadata?.groundingChunks ?? [];
      const sources: WebSearchResult[] = [];
      const seen = new Set<string>();
      for (const ch of chunks) {
        const uri = ch.web?.uri;
        if (!uri) continue;
        const check = validateSafeExternalUrl(uri);
        if (!check.ok || seen.has(check.url.toString())) continue;
        seen.add(check.url.toString());
        sources.push({
          title: ch.web?.title || check.url.hostname,
          url: check.url.toString(),
          snippet: '',
        });
      }
      if (response.text?.trim()) {
        return {
          answer: response.text.trim(),
          sources,
          mode: 'gemini-google-search',
        };
      }
    } catch {
      // Fall through to zero-key live internet search
    }
  }

  // 2. Zero-key live internet search cascade (DuckDuckGo HTML + Instant Answer + Wikipedia)
  const [ddgHtml, ddgInstant, wiki] = await Promise.all([
    searchDuckDuckGoHtml(cleanQuery),
    searchDuckDuckGoInstant(cleanQuery),
    searchWikipedia(cleanQuery),
  ]);

  const combined: WebSearchResult[] = [];
  const seenUrls = new Set<string>();
  for (const item of [...ddgHtml, ...ddgInstant.results, ...wiki]) {
    if (!item.url || seenUrls.has(item.url)) continue;
    seenUrls.add(item.url);
    combined.push(item);
    if (combined.length >= 10) break;
  }

  if (combined.length === 0) {
    return {
      answer: `За запитом «${cleanQuery}» не вдалося отримати зовнішні результати (перевірте формулювання або відкрийте конкретний URL у браузері вище).`,
      sources: [],
      mode: 'live-web',
    };
  }

  const summaryBullets = combined
    .slice(0, 5)
    .map((r, i) => `${i + 1}. **${r.title}**${r.snippet ? ` — ${r.snippet}` : ''}`)
    .join('\n');

  const intro = ddgInstant.abstract
    ? `${ddgInstant.abstract}\n\n`
    : '';

  return {
    answer: `### Результати пошуку в інтернеті: «${cleanQuery}»\n${intro}${summaryBullets}\n\nНатисніть **«Переглянути сторінку»** біля будь-якого результату, щоб прочитати сторінку повністю і переходити за посиланнями.`,
    sources: combined,
    mode: 'live-web',
  };
}
