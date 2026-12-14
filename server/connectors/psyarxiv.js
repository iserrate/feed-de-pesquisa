import { makeExternalKey, normalizeDoi, stripHtml, toIsoDate, USER_AGENT } from './normalize.js';

function mapPsyArXivItem(item) {
  const attrs = item?.attributes || {};
  const title = stripHtml(attrs.title || '');
  if (!title) return null;

  const doi = normalizeDoi(attrs.doi || item?.links?.preprint_doi || '');
  const url =
    item?.links?.html ||
    (doi ? `https://doi.org/${doi}` : item?.id ? `https://osf.io/preprints/psyarxiv/${item.id}` : '');
  const pdf_url = item?.id ? `https://osf.io/preprints/psyarxiv/${item.id}/download` : '';
  const abstract = stripHtml(attrs.description || '');
  const published_at = toIsoDate(attrs.date_published || attrs.original_publication_date || attrs.date_created || '');

  return {
    external_key: makeExternalKey({ doi, url, title }),
    title,
    authors: '',
    journal: 'PsyArXiv (Preprint)',
    published_at,
    abstract,
    url,
    pdf_url,
    doi,
    source_name: 'PsyArXiv'
  };
}

export async function fetchPsyArXivByTopic(query, { limit = 15, fetchImpl = fetch } = {}) {
  const term = String(query || '').trim();
  if (!term) return [];

  const params = new URLSearchParams({
    'filter[provider]': 'psyarxiv',
    'filter[title]': term,
    sort: '-date_published',
    'page[size]': String(limit)
  });
  const url = `https://api.osf.io/v2/preprints/?${params.toString()}`;
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/vnd.api+json' },
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) throw new Error(`PsyArXiv HTTP ${res.status}`);
  const data = await res.json();
  return (data?.data || []).map(mapPsyArXivItem).filter(Boolean);
}
