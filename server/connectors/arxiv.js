import { XMLParser } from 'fast-xml-parser';
import { makeExternalKey, normalizeDoi, stripHtml, toIsoDate, USER_AGENT } from './normalize.js';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_'
});

function toArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function mapArxivEntry(entry) {
  const title = stripHtml(entry?.title || '');
  if (!title) return null;

  const links = toArray(entry?.link);
  const altLink =
    links.find((l) => l?.['@_rel'] === 'alternate')?.['@_href'] ||
    (typeof entry?.id === 'string' ? entry.id.trim() : '');
  const pdfLink =
    links.find(
      (l) =>
        l?.['@_title'] === 'pdf' ||
        String(l?.['@_type'] || '').toLowerCase() === 'application/pdf'
    )?.['@_href'] || '';

  const doi = normalizeDoi(entry?.['arxiv:doi'] || '');
  const authors = toArray(entry?.author)
    .slice(0, 6)
    .map((a) => (typeof a === 'string' ? a : a?.name))
    .filter(Boolean)
    .join(', ');
  const abstract = stripHtml(entry?.summary || '');
  const published_at = toIsoDate(entry?.published || entry?.updated || '');

  return {
    external_key: makeExternalKey({ doi, url: altLink, title }),
    title,
    authors,
    journal: 'arXiv',
    published_at,
    abstract,
    url: altLink,
    pdf_url: pdfLink,
    doi,
    source_name: 'arXiv'
  };
}

export async function fetchArxivByTopic(query, { limit = 15, fetchImpl = fetch } = {}) {
  const term = String(query || '').trim();
  if (!term) return [];

  const params = new URLSearchParams({
    search_query: `all:${term}`,
    sortBy: 'submittedDate',
    sortOrder: 'descending',
    max_results: String(limit)
  });
  const url = `https://export.arxiv.org/api/query?${params.toString()}`;
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) throw new Error(`arXiv HTTP ${res.status}`);
  const xml = await res.text();
  const parsed = parser.parse(xml);
  const entries = toArray(parsed?.feed?.entry);
  return entries.map(mapArxivEntry).filter(Boolean);
}
