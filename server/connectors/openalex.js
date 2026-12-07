import {
  makeExternalKey,
  normalizeDoi,
  reconstructOpenAlexAbstract,
  stripHtml,
  toIsoDate,
  USER_AGENT
} from './normalize.js';

function mapOpenAlexWork(work) {
  const title = stripHtml(work?.display_name || work?.title || '');
  if (!title) return null;

  const doi = normalizeDoi(work?.doi || work?.ids?.doi || '');
  const primaryUrl =
    work?.primary_location?.landing_page_url ||
    work?.open_access?.oa_url ||
    (doi ? `https://doi.org/${doi}` : work?.id || '');

  const locationPdf = (work?.locations || []).find((loc) => loc?.pdf_url)?.pdf_url || '';
  const oaUrl = work?.open_access?.oa_url || '';
  const pdf_url =
    work?.best_oa_location?.pdf_url ||
    work?.primary_location?.pdf_url ||
    locationPdf ||
    (/\.pdf($|\?)/i.test(oaUrl) ? oaUrl : '');

  const authors = (work?.authorships || [])
    .slice(0, 6)
    .map((a) => a?.author?.display_name)
    .filter(Boolean)
    .join(', ');

  const journal =
    work?.primary_location?.source?.display_name ||
    work?.host_venue?.display_name ||
    '';

  const abstract = reconstructOpenAlexAbstract(work?.abstract_inverted_index);
  const published_at = toIsoDate(work?.publication_date || (work?.publication_year ? `${work.publication_year}-01-01` : ''));

  return {
    external_key: makeExternalKey({ doi, url: primaryUrl, title }),
    title,
    authors,
    journal,
    published_at,
    abstract,
    url: primaryUrl,
    pdf_url,
    doi,
    source_name: 'OpenAlex'
  };
}

export async function fetchOpenAlexByTopic(query, { limit = 25, fetchImpl = fetch } = {}) {
  const params = new URLSearchParams({
    filter: `title_and_abstract.search:${query}`,
    sort: 'publication_date:desc',
    'per-page': String(limit)
  });
  const url = `https://api.openalex.org/works?${params.toString()}`;
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) throw new Error(`OpenAlex HTTP ${res.status}`);
  const data = await res.json();
  return (data?.results || []).map(mapOpenAlexWork).filter(Boolean);
}

export async function fetchOpenAlexByIssn(issn, { limit = 25, fetchImpl = fetch } = {}) {
  const cleanIssn = String(issn || '').trim();
  if (!cleanIssn) return [];
  const params = new URLSearchParams({
    filter: `primary_location.source.issn:${cleanIssn}`,
    sort: 'publication_date:desc',
    'per-page': String(limit)
  });
  const url = `https://api.openalex.org/works?${params.toString()}`;
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) throw new Error(`OpenAlex HTTP ${res.status}`);
  const data = await res.json();
  return (data?.results || []).map(mapOpenAlexWork).filter(Boolean);
}

export async function searchOpenAlexJournals(query, { limit = 10, fetchImpl = fetch } = {}) {
  const trimmed = String(query || '').trim();
  if (!trimmed) return [];
  const params = new URLSearchParams({
    search: trimmed,
    'per-page': String(limit)
  });
  const url = `https://api.openalex.org/sources?${params.toString()}`;
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) throw new Error(`OpenAlex Sources HTTP ${res.status}`);
  const data = await res.json();
  return (data?.results || [])
    .filter((s) => s?.issn_l || (Array.isArray(s?.issn) && s.issn.length > 0))
    .map((s) => ({
      id: s.id,
      name: s.display_name,
      issn: s.issn_l || s.issn?.[0] || '',
      publisher: s.host_organization_name || '',
      worksCount: s.works_count || 0
    }));
}
