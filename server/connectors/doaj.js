import { makeExternalKey, normalizeDoi, stripHtml, toIsoDate, USER_AGENT } from './normalize.js';

const MONTH_MAP = {
  january: '01',
  jan: '01',
  february: '02',
  feb: '02',
  march: '03',
  mar: '03',
  april: '04',
  apr: '04',
  may: '05',
  june: '06',
  jun: '06',
  july: '07',
  jul: '07',
  august: '08',
  aug: '08',
  september: '09',
  sep: '09',
  sept: '09',
  october: '10',
  oct: '10',
  november: '11',
  nov: '11',
  december: '12',
  dec: '12'
};

function extractDoajDate(item) {
  const bib = item?.bibjson || {};
  const year = String(bib.year || '').trim();
  if (/^\d{4}$/.test(year)) {
    const rawMonth = String(bib.month || '').trim().toLowerCase();
    let month = '01';
    if (/^\d{1,2}$/.test(rawMonth)) {
      const m = Number(rawMonth);
      if (m >= 1 && m <= 12) month = String(m).padStart(2, '0');
    } else if (MONTH_MAP[rawMonth]) {
      month = MONTH_MAP[rawMonth];
    }
    return `${year}-${month}-01`;
  }
  return toIsoDate(item?.created_date || item?.last_updated || '');
}

function mapDoajItem(item) {
  const bib = item?.bibjson || {};
  const title = stripHtml(bib.title || '');
  if (!title) return null;

  const identifiers = Array.isArray(bib.identifier) ? bib.identifier : [];
  const doiEntry = identifiers.find((id) => String(id?.type || '').toLowerCase() === 'doi');
  const doi = normalizeDoi(doiEntry?.id || '');

  const links = Array.isArray(bib.link) ? bib.link : [];
  const fulltext = links.find((l) => String(l?.type || '').toLowerCase() === 'fulltext')?.url || links[0]?.url || '';
  const pdfLink =
    links.find(
      (l) =>
        /pdf/i.test(String(l?.content_type || '')) ||
        /\.pdf($|\?)/i.test(String(l?.url || ''))
    )?.url || '';

  const url = fulltext || (doi ? `https://doi.org/${doi}` : '');
  const authors = (Array.isArray(bib.author) ? bib.author : [])
    .slice(0, 6)
    .map((a) => a?.name)
    .filter(Boolean)
    .join(', ');
  const journal = stripHtml(bib.journal?.title || 'DOAJ');
  const abstract = stripHtml(bib.abstract || '');
  const published_at = extractDoajDate(item);

  return {
    external_key: makeExternalKey({ doi, url, title }),
    title,
    authors,
    journal,
    published_at,
    abstract,
    url,
    pdf_url: pdfLink,
    doi,
    source_name: 'DOAJ'
  };
}

export async function fetchDoajByTopic(query, { limit = 15, fetchImpl = fetch } = {}) {
  const term = String(query || '').trim();
  if (!term) return [];

  const params = new URLSearchParams({
    pageSize: String(limit),
    sort: 'created_date:desc'
  });
  const url = `https://doaj.org/api/search/articles/${encodeURIComponent(term)}?${params.toString()}`;
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) throw new Error(`DOAJ HTTP ${res.status}`);
  const data = await res.json();
  return (data?.results || []).map(mapDoajItem).filter(Boolean);
}
