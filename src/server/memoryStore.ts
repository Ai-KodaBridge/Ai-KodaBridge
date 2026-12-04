import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { MemoryCategory, MemoryItem } from '../shared/types.ts';

const DEFAULT_MEMORY_DIR = path.resolve(process.cwd(), '.kodabridge-data');
const DEFAULT_MEMORY_FILE = path.join(DEFAULT_MEMORY_DIR, 'memory.json');
const MAX_MEMORIES = 120;

const STOP_WORDS = new Set([
  'для', 'про', 'щоб', 'коли', 'якщо', 'який', 'яка', 'яке', 'які', 'мене', 'мені',
  'мій', 'моя', 'моє', 'мої', 'наш', 'цей', 'той', 'все', 'всі', 'буде', 'бути',
  'можна', 'треба', 'потрібно', 'будь', 'ласка', 'також', 'через', 'після', 'перед',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'are', 'you',
]);

export function extractKeywords(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[`'".,!?;:()[\]{}<>/\\|+=*&^%$#@~]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));

  return Array.from(new Set(tokens)).slice(0, 16);
}

function jaccardSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function upsertMemory(
  current: MemoryItem[],
  input: {
    category: MemoryCategory;
    content: string;
    source: 'auto' | 'manual' | 'feedback';
    deltaScore?: number;
  }
): { memories: MemoryItem[]; item: MemoryItem; isNew: boolean } {
  const normalizedContent = input.content.replace(/\s+/g, ' ').trim().slice(0, 320);
  const keywords = extractKeywords(normalizedContent);
  const now = Date.now();
  const delta = input.deltaScore ?? 1;

  const existingIndex = current.findIndex((m) => {
    if (m.content.toLowerCase() === normalizedContent.toLowerCase()) return true;
    if (
      (m.category === input.category || input.source === 'feedback') &&
      jaccardSimilarity(m.keywords, keywords) >= 0.72
    ) {
      return true;
    }
    return false;
  });

  if (existingIndex !== -1) {
    const existing = current[existingIndex];
    const updated: MemoryItem = {
      ...existing,
      content: normalizedContent.length >= existing.content.length ? normalizedContent : existing.content,
      keywords: Array.from(new Set([...existing.keywords, ...keywords])).slice(0, 16),
      source: input.source === 'manual' ? 'manual' : existing.source,
      score: Math.max(-5, existing.score + delta),
      updatedAt: now,
    };
    const next = [updated, ...current.filter((_, idx) => idx !== existingIndex)];
    return { memories: next, item: updated, isNew: false };
  }

  const created: MemoryItem = {
    id: crypto.randomUUID(),
    category: input.category,
    content: normalizedContent,
    keywords,
    source: input.source,
    score: Math.max(1, delta),
    uses: 0,
    createdAt: now,
    updatedAt: now,
  };

  let next = [created, ...current];
  if (next.length > MAX_MEMORIES) {
    next = [...next]
      .sort((a, b) => b.score * 2 + b.uses - (a.score * 2 + a.uses) || b.updatedAt - a.updatedAt)
      .slice(0, MAX_MEMORIES);
  }

  return { memories: next, item: created, isNew: true };
}

export function selectRelevantMemories(
  memories: MemoryItem[],
  query: string,
  activeFilePath: string | null,
  limit = 8
): MemoryItem[] {
  if (memories.length === 0) return [];
  const queryKeywords = new Set(extractKeywords(`${query} ${activeFilePath || ''}`));

  const ranked = memories
    .filter((m) => m.score > -3)
    .map((m) => {
      let overlap = 0;
      for (const kw of m.keywords) {
        if (queryKeywords.has(kw)) overlap++;
      }
      const categoryBoost =
        m.category === 'correction' ? 3.5 : m.category === 'preference' ? 2.5 : 1;
      const recencyBoost = Math.max(0, 1 - (Date.now() - m.updatedAt) / (1000 * 60 * 60 * 24 * 30));
      const relevance = overlap * 4 + categoryBoost + m.score * 0.8 + recencyBoost;
      return { item: m, relevance };
    })
    .sort((a, b) => b.relevance - a.relevance);

  return ranked.slice(0, limit).map((r) => r.item);
}

const CATEGORY_LABELS: Record<MemoryCategory, string> = {
  preference: 'Вподобання',
  fact: 'Факт',
  pattern: 'Патерн',
  correction: 'Виправлення',
};

export function formatMemoriesForPrompt(memories: MemoryItem[]): string {
  if (memories.length === 0) return '';
  const lines = memories.map(
    (m) => `- [${CATEGORY_LABELS[m.category]}] ${m.content}`
  );
  return `Довготривала памʼять та вивчені правила (обовʼязково враховуй):\n${lines.join('\n')}`;
}

export function extractExplicitUserMemories(
  userText: string
): Array<{ category: MemoryCategory; content: string }> {
  const results: Array<{ category: MemoryCategory; content: string }> = [];
  const trimmed = userText.trim();
  if (!trimmed) return results;

  const rememberMatch = trimmed.match(
    /(?:запам[ʼ']ятай|запамьятай|remember|враховуй|запиши в пам[ʼ']ять)[:,\s]+([^.!?\n]+)/i
  );
  if (rememberMatch && rememberMatch[1].trim().length >= 5) {
    results.push({ category: 'preference', content: rememberMatch[1].trim() });
    return results;
  }

  const ruleMatch = trimmed.match(
    /^(?:завжди|відтепер|ніколи не|не використовуй|always|never)\s+(.+)/i
  );
  if (ruleMatch && trimmed.length >= 8 && trimmed.length <= 240) {
    results.push({ category: 'preference', content: trimmed });
    return results;
  }

  const factMatch = trimmed.match(
    /(?:мене звати\s+[^.,!?\n]+|ми використовуємо\s+[^.,!?\n]+|наш стек\s*[-:—]\s*[^.,!?\n]+)/i
  );
  if (factMatch && factMatch[0].trim().length >= 8) {
    results.push({ category: 'fact', content: factMatch[0].trim() });
  }

  return results;
}

export function stripAndExtractLearnTags(aiText: string): {
  cleanText: string;
  learned: string[];
} {
  const learned: string[] = [];
  const cleanText = aiText
    .replace(/\[\[LEARN:\s*([^\]]+?)\s*\]\]/gi, (_full, note: string) => {
      const cleaned = note.trim();
      if (cleaned.length >= 5) {
        learned.push(cleaned);
      }
      return '';
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { cleanText, learned };
}

export function loadMemoryFile(filePath = DEFAULT_MEMORY_FILE): MemoryItem[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is MemoryItem =>
        Boolean(item && typeof item.id === 'string' && typeof item.content === 'string')
    );
  } catch {
    return [];
  }
}

export function saveMemoryFile(memories: MemoryItem[], filePath = DEFAULT_MEMORY_FILE): void {
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(memories, null, 2), 'utf8');
  } catch {
    // Best-effort persistence
  }
}
