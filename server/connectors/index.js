import { fetchRssFeed } from './rss.js';
import {
  fetchOpenAlexByIssn,
  fetchOpenAlexByTopic,
  searchOpenAlexJournals
} from './openalex.js';
import { fetchCrossrefByIssn, fetchCrossrefByTopic } from './crossref.js';
import { fetchPubMedByTopic } from './pubmed.js';
import { fetchDoajByTopic } from './doaj.js';
import { fetchPsyArXivByTopic } from './psyarxiv.js';
import { fetchArxivByTopic } from './arxiv.js';
import { fetchSemanticScholarFolder } from './semanticScholar.js';

export const TOPIC_SOURCES = ['openalex', 'crossref', 'pubmed', 'doaj', 'psyarxiv', 'arxiv'];

function mergeArticles(lists) {
  const byKey = new Map();
  for (const list of lists) {
    for (const item of list) {
      if (!item || !item.external_key) continue;
      const prev = byKey.get(item.external_key);
      if (!prev) {
        byKey.set(item.external_key, item);
      } else {
        byKey.set(item.external_key, {
          ...prev,
          abstract:
            (item.abstract || '').length > (prev.abstract || '').length
              ? item.abstract
              : prev.abstract,
          authors: prev.authors || item.authors,
          journal: prev.journal || item.journal,
          published_at: prev.published_at || item.published_at,
          pdf_url: prev.pdf_url || item.pdf_url || '',
          doi: prev.doi || item.doi
        });
      }
    }
  }
  return [...byKey.values()].sort((a, b) =>
    String(b.published_at || '').localeCompare(String(a.published_at || ''))
  );
}

export async function fetchColumnArticles(column, { fetchImpl = fetch } = {}) {
  const config = column?.config || {};
  const tasks = [];

  if (column.type === 'rss') {
    if (!config.url) {
      return { items: [], errors: ['URL RSS não configurada'] };
    }
    tasks.push({
      name: 'RSS',
      promise: fetchRssFeed(config.url, { fallbackJournal: column.title, fetchImpl })
    });
  } else if (column.type === 'semantic') {
    const folderRef = config.folderUrl || config.folderId;
    if (!folderRef) {
      return { items: [], errors: ['Pasta do Semantic Scholar não configurada'] };
    }
    tasks.push({
      name: 'Semantic Scholar',
      promise: fetchSemanticScholarFolder(folderRef, { fetchImpl })
    });
    if (config.fallbackQuery) {
      tasks.push({
        name: 'OpenAlex',
        promise: fetchOpenAlexByTopic(config.fallbackQuery, { limit: 15, fetchImpl })
      });
    }
  } else if (column.type === 'journal') {
    if (config.issn) {
      tasks.push({
        name: 'OpenAlex',
        promise: fetchOpenAlexByIssn(config.issn, { fetchImpl })
      });
      tasks.push({
        name: 'Crossref',
        promise: fetchCrossrefByIssn(config.issn, {
          fallbackJournal: config.journalName || column.title,
          fetchImpl
        })
      });
    }
    if (config.rssUrl) {
      tasks.push({
        name: 'RSS',
        promise: fetchRssFeed(config.rssUrl, {
          fallbackJournal: config.journalName || column.title,
          fetchImpl
        })
      });
    }
  } else if (column.type === 'topic') {
    const query = String(config.query || '').trim();
    if (!query) {
      return { items: [], errors: ['Termos de busca não configurados'] };
    }
    const sources =
      Array.isArray(config.sources) && config.sources.length > 0
        ? config.sources
        : ['openalex', 'crossref'];

    if (sources.includes('openalex')) {
      tasks.push({
        name: 'OpenAlex',
        promise: fetchOpenAlexByTopic(query, { fetchImpl })
      });
    }
    if (sources.includes('crossref')) {
      tasks.push({
        name: 'Crossref',
        promise: fetchCrossrefByTopic(query, { fetchImpl })
      });
    }
    if (sources.includes('pubmed')) {
      tasks.push({
        name: 'PubMed',
        promise: fetchPubMedByTopic(query, { fetchImpl })
      });
    }
    if (sources.includes('doaj')) {
      tasks.push({
        name: 'DOAJ',
        promise: fetchDoajByTopic(query, { fetchImpl })
      });
    }
    if (sources.includes('psyarxiv')) {
      tasks.push({
        name: 'PsyArXiv',
        promise: fetchPsyArXivByTopic(query, { fetchImpl })
      });
    }
    if (sources.includes('arxiv')) {
      tasks.push({
        name: 'arXiv',
        promise: fetchArxivByTopic(query, { fetchImpl })
      });
    }
  }

  const settled = await Promise.allSettled(tasks.map((t) => t.promise));
  const lists = [];
  const errors = [];

  settled.forEach((result, i) => {
    if (result.status === 'fulfilled') {
      lists.push(result.value);
    } else {
      errors.push(`${tasks[i].name}: ${result.reason?.message || 'erro desconhecido'}`);
    }
  });

  return {
    items: mergeArticles(lists),
    errors
  };
}

export async function searchArticlesDirect(
  query,
  {
    sources = ['openalex', 'crossref', 'pubmed', 'doaj', 'psyarxiv', 'arxiv'],
    limit = 20,
    extraQueries = [],
    fetchImpl = fetch
  } = {}
) {
  const mainQuery = String(query || '').trim();
  if (!mainQuery) {
    return { items: [], errors: ['Termo de busca vazio.'] };
  }

  const normalizedSources = (Array.isArray(sources) ? sources : [])
    .map((s) => String(s || '').trim().toLowerCase())
    .filter((s) => TOPIC_SOURCES.includes(s));
  const activeSources =
    normalizedSources.length > 0 ? normalizedSources : TOPIC_SOURCES;

  const queries = [mainQuery];
  for (const extra of extraQueries || []) {
    const cleaned = String(extra || '').trim();
    if (cleaned && !queries.some((q) => q.toLowerCase() === cleaned.toLowerCase())) {
      queries.push(cleaned);
    }
  }

  const tasks = [];
  for (const q of queries) {
    if (activeSources.includes('openalex')) {
      tasks.push({
        name: 'OpenAlex',
        promise: fetchOpenAlexByTopic(q, { limit, fetchImpl })
      });
    }
    if (activeSources.includes('crossref')) {
      tasks.push({
        name: 'Crossref',
        promise: fetchCrossrefByTopic(q, { limit, fetchImpl })
      });
    }
    if (activeSources.includes('pubmed')) {
      tasks.push({
        name: 'PubMed',
        promise: fetchPubMedByTopic(q, { limit, fetchImpl })
      });
    }
    if (activeSources.includes('doaj')) {
      tasks.push({
        name: 'DOAJ',
        promise: fetchDoajByTopic(q, { limit, fetchImpl })
      });
    }
    if (activeSources.includes('psyarxiv')) {
      tasks.push({
        name: 'PsyArXiv',
        promise: fetchPsyArXivByTopic(q, { limit, fetchImpl })
      });
    }
    if (activeSources.includes('arxiv')) {
      tasks.push({
        name: 'arXiv',
        promise: fetchArxivByTopic(q, { limit, fetchImpl })
      });
    }
  }

  const settled = await Promise.allSettled(tasks.map((t) => t.promise));
  const lists = [];
  const errors = [];

  settled.forEach((result, i) => {
    if (result.status === 'fulfilled') {
      lists.push(result.value);
    } else {
      errors.push(`${tasks[i].name}: ${result.reason?.message || 'erro desconhecido'}`);
    }
  });

  return {
    items: mergeArticles(lists),
    errors
  };
}

export async function searchJournals(query, { fetchImpl = fetch } = {}) {
  return searchOpenAlexJournals(query, { fetchImpl });
}
