export function normalizeDoi(raw) {
  if (!raw) return '';
  return String(raw)
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .trim()
    .toLowerCase();
}

export function normalizeUrl(raw) {
  if (!raw) return '';
  try {
    const parsed = new URL(String(raw).trim());
    parsed.hash = '';
    for (const key of [...parsed.searchParams.keys()]) {
      if (key.toLowerCase().startsWith('utm_')) {
        parsed.searchParams.delete(key);
      }
    }
    return parsed.toString().replace(/\/$/, '').toLowerCase();
  } catch {
    return String(raw).trim().toLowerCase();
  }
}

export function makeExternalKey({ doi, url, title }) {
  const cleanDoi = normalizeDoi(doi);
  if (cleanDoi) return `doi:${cleanDoi}`;

  const cleanUrl = normalizeUrl(url);
  if (cleanUrl) return `url:${cleanUrl}`;

  const cleanTitle = String(title || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  return `title:${cleanTitle}`;
}

export function stripHtml(text) {
  if (!text) return '';
  return String(text)
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function reconstructOpenAlexAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';
  const words = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (Number.isInteger(pos) && pos >= 0) {
        words[pos] = word;
      }
    }
  }
  return words.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

export function toIsoDate(raw) {
  if (!raw) return '';
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }
    return trimmed;
  }
  return '';
}

export const USER_AGENT = 'FeedDePesquisa/1.0 (mailto:local@feed-pesquisa.app)';
