import { USER_AGENT } from './connectors/normalize.js';

function splitIntoChunks(text, maxLen = 1400) {
  const clean = String(text || '').trim();
  if (clean.length <= maxLen) return [clean];

  const sentences = clean.split(/(?<=[.!?])\s+/);
  const chunks = [];
  let current = '';

  for (const sentence of sentences) {
    if ((current + ' ' + sentence).trim().length <= maxLen) {
      current = (current + ' ' + sentence).trim();
    } else {
      if (current) chunks.push(current);
      if (sentence.length > maxLen) {
        for (let i = 0; i < sentence.length; i += maxLen) {
          chunks.push(sentence.slice(i, i + maxLen));
        }
        current = '';
      } else {
        current = sentence;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

async function translateText(text, targetLang, { fetchImpl = fetch } = {}) {
  const clean = String(text || '').trim();
  if (!clean) return '';

  const chunks = splitIntoChunks(clean, 1400);
  const translatedChunks = [];

  for (const chunk of chunks) {
    const params = new URLSearchParams({
      client: 'gtx',
      sl: 'auto',
      tl: targetLang,
      dt: 't',
      q: chunk
    });
    const url = `https://translate.googleapis.com/translate_a/single?${params.toString()}`;
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': USER_AGENT },
      signal: AbortSignal.timeout(10000)
    });

    if (!res.ok) {
      throw new Error(`Tradução HTTP ${res.status}`);
    }

    const data = await res.json();
    const segments = Array.isArray(data?.[0]) ? data[0] : [];
    const part = segments.map((s) => (Array.isArray(s) ? s[0] : '')).join('');
    translatedChunks.push(part.trim());
  }

  return translatedChunks.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

export async function translateToPortuguese(text, opts = {}) {
  return translateText(text, 'pt', opts);
}

export async function translateToEnglish(text, opts = {}) {
  return translateText(text, 'en', opts);
}
