import { makeExternalKey, normalizeDoi, stripHtml, toIsoDate, USER_AGENT } from './normalize.js';

export function extractSemanticFolderId(input) {
  if (!input) return '';
  const str = String(input).trim();
  if (/^\d+$/.test(str)) return str;
  const match = str.match(/(?:folder\/|folderIds=)(\d+)/i);
  return match ? match[1] : '';
}

function mapSemanticPaper(paper) {
  const title = stripHtml(paper?.title || '');
  if (!title) return null;

  const doi = normalizeDoi(paper?.externalIds?.DOI || '');
  const url = paper?.url || (doi ? `https://doi.org/${doi}` : '');
  const pdf_url = paper?.openAccessPdf?.url || '';
  const authors = (paper?.authors || [])
    .slice(0, 6)
    .map((a) => a?.name)
    .filter(Boolean)
    .join(', ');
  const journal = stripHtml(paper?.venue || paper?.journal?.name || 'Semantic Scholar');
  const abstract = stripHtml(paper?.abstract || paper?.tldr?.text || '');
  const published_at = toIsoDate(
    paper?.publicationDate || (paper?.year ? `${paper.year}-01-01` : '')
  );

  return {
    external_key: makeExternalKey({ doi, url, title }),
    title,
    authors,
    journal,
    published_at,
    abstract,
    url,
    pdf_url,
    doi,
    source_name: 'Semantic Scholar'
  };
}

export async function fetchSemanticScholarFolder(folderIdOrUrl, { limit = 25, fetchImpl = fetch } = {}) {
  const folderId = extractSemanticFolderId(folderIdOrUrl);
  if (!folderId) {
    throw new Error('ID ou link de pasta do Semantic Scholar inválido');
  }

  const sharedUrl = `https://www.semanticscholar.org/shared/library/folder/${folderId}`;
  const pageRes = await fetchImpl(sharedUrl, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) FeedDePesquisa/1.0' },
    signal: AbortSignal.timeout(12000)
  });
  if (!pageRes.ok) {
    throw new Error(`Semantic Scholar Folder HTTP ${pageRes.status}`);
  }

  const html = await pageRes.text();
  const paperIds = [...new Set([...html.matchAll(/[a-f0-9]{40}/g)].map((m) => m[0]))].slice(0, 10);
  if (paperIds.length === 0) {
    throw new Error('Nenhum artigo encontrado na pasta compartilhada do Semantic Scholar');
  }

  const recUrl = `https://api.semanticscholar.org/recommendations/v1/papers/?fields=title,authors,venue,publicationDate,year,abstract,url,externalIds,openAccessPdf&limit=${limit}`;
  const recRes = await fetchImpl(recUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': USER_AGENT
    },
    body: JSON.stringify({ positivePaperIds: paperIds }),
    signal: AbortSignal.timeout(15000)
  });

  if (!recRes.ok) {
    throw new Error(`Semantic Scholar Recommendations HTTP ${recRes.status}`);
  }

  const data = await recRes.json();
  return (data?.recommendedPapers || []).map(mapSemanticPaper).filter(Boolean);
}
