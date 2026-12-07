import { makeExternalKey, normalizeDoi, stripHtml, toIsoDate, USER_AGENT } from './normalize.js';

export async function fetchPubMedByTopic(query, { limit = 15, fetchImpl = fetch } = {}) {
  const term = String(query || '').trim();
  if (!term) return [];

  const searchParams = new URLSearchParams({
    db: 'pubmed',
    term,
    retmode: 'json',
    sort: 'pub date',
    retmax: String(limit)
  });
  const searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?${searchParams.toString()}`;
  const searchRes = await fetchImpl(searchUrl, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(12000)
  });
  if (!searchRes.ok) throw new Error(`PubMed Search HTTP ${searchRes.status}`);
  const searchData = await searchRes.json();
  const ids = searchData?.esearchresult?.idlist || [];
  if (ids.length === 0) return [];

  const summaryParams = new URLSearchParams({
    db: 'pubmed',
    id: ids.join(','),
    retmode: 'json'
  });
  const summaryUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?${summaryParams.toString()}`;
  const summaryRes = await fetchImpl(summaryUrl, {
    headers: { 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(12000)
  });
  if (!summaryRes.ok) throw new Error(`PubMed Summary HTTP ${summaryRes.status}`);
  const summaryData = await summaryRes.json();
  const result = summaryData?.result || {};

  return ids
    .map((id) => {
      const item = result[id];
      if (!item || !item.title) return null;
      const title = stripHtml(item.title).replace(/\.$/, '');
      const doiEntry = (item.articleids || []).find((a) => a.idtype === 'doi');
      const doi = normalizeDoi(doiEntry?.value || '');
      const url = `https://pubmed.ncbi.nlm.nih.gov/${id}/`;
      const authors = (item.authors || [])
        .slice(0, 6)
        .map((a) => a.name)
        .filter(Boolean)
        .join(', ');
      const journal = item.fulljournalname || item.source || 'PubMed';
      const published_at = toIsoDate(item.pubdate || item.epubdate || '');

      return {
        external_key: makeExternalKey({ doi, url, title }),
        title,
        authors,
        journal,
        published_at,
        abstract: '',
        url,
        doi,
        source_name: 'PubMed'
      };
    })
    .filter(Boolean);
}
