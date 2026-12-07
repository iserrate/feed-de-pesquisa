import { makeExternalKey, normalizeDoi, stripHtml, USER_AGENT } from './normalize.js';

function extractCrossrefDate(item) {
  const parts =
    item?.published?.['date-parts']?.[0] ||
    item?.['published-online']?.['date-parts']?.[0] ||
    item?.['published-print']?.['date-parts']?.[0] ||
    item?.created?.['date-parts']?.[0];
  if (!Array.isArray(parts) || parts.length === 0) return '';
  const [y, m = 1, d = 1] = parts;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function mapCrossrefWork(item, fallbackJournal = '') {
  const title = stripHtml(Array.isArray(item?.title) ? item.title[0] : item?.title || '');
  if (!title) return null;

  const doi = normalizeDoi(item?.DOI || '');
  const url = item?.URL || (doi ? `https://doi.org/${doi}` : '');
  const pdfLink = (item?.link || []).find(
    (l) =>
      String(l?.['content-type'] || '').toLowerCase().includes('pdf') &&
      typeof l?.URL === 'string'
  );
  const pdf_url = pdfLink?.URL || '';
  const authors = (item?.author || [])
    .slice(0, 6)
    .map((a) => [a.given, a.family].filter(Boolean).join(' ').trim())
    .filter(Boolean)
    .join(', ');
  const journal =
    (Array.isArray(item?.['container-title']) ? item['container-title'][0] : item?.['container-title']) ||
    fallbackJournal;
  const abstract = stripHtml(item?.abstract || '');
  const published_at = extractCrossrefDate(item);

  return {
    external_key: makeExternalKey({ doi, url, title }),
    title,
    authors,
    journal: stripHtml(journal),
    published_at,
    abstract,
    url,
    pdf_url,
    doi,
    source_name: 'Crossref'
  };
}

export async function fetchCrossrefByIssn(issn, { limit = 20, fallbackJournal = '', fetchImpl = fetch } = {}) {
  const cleanIssn = String(issn || '').trim();
  if (!cleanIssn) return [];
  const url = `https://api.crossref.org/journals/${encodeURIComponent(cleanIssn)}/works?sort=published&order=desc&rows=${limit}`;
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) throw new Error(`Crossref HTTP ${res.status}`);
  const data = await res.json();
  return (data?.message?.items || [])
    .map((item) => mapCrossrefWork(item, fallbackJournal))
    .filter(Boolean);
}

export async function fetchCrossrefByTopic(query, { limit = 15, fetchImpl = fetch } = {}) {
  const params = new URLSearchParams({
    'query.bibliographic': String(query || '').trim(),
    sort: 'published',
    order: 'desc',
    rows: String(limit)
  });
  const url = `https://api.crossref.org/works?${params.toString()}`;
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) throw new Error(`Crossref HTTP ${res.status}`);
  const data = await res.json();
  return (data?.message?.items || []).map((item) => mapCrossrefWork(item)).filter(Boolean);
}
