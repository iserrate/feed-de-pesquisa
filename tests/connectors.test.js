import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeExternalKey,
  normalizeDoi,
  reconstructOpenAlexAbstract
} from '../server/connectors/normalize.js';
import { parseFeedXml } from '../server/connectors/rss.js';
import {
  fetchColumnArticles,
  searchArticlesDirect,
  searchJournals
} from '../server/connectors/index.js';

test('normalizeDoi e makeExternalKey unificam DOI com URL e DOI puro', () => {
  const k1 = makeExternalKey({ doi: 'https://doi.org/10.1080/07481187.2026.1234' });
  const k2 = makeExternalKey({ doi: '10.1080/07481187.2026.1234' });
  assert.equal(normalizeDoi('https://dx.doi.org/10.1080/ABC'), '10.1080/abc');
  assert.equal(k1, k2);
  assert.equal(k1, 'doi:10.1080/07481187.2026.1234');
});

test('reconstructOpenAlexAbstract reconstrói texto em ordem correta', () => {
  const text = reconstructOpenAlexAbstract({
    Palliative: [0],
    care: [1],
    for: [2],
    grief: [3]
  });
  assert.equal(text, 'Palliative care for grief');
  assert.equal(reconstructOpenAlexAbstract(null), '');
});

test('parseFeedXml lê RSS 2.0 e remove HTML do abstract', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
    <channel>
      <title>Death Studies</title>
      <item>
        <title>Dwelling in the time of dying</title>
        <link>https://www.tandfonline.com/doi/full/10.1080/07481187.2026.9999</link>
        <dc:creator>Allan Bruno Santos</dc:creator>
        <pubDate>Mon, 07 Dec 2026 11:14:00 GMT</pubDate>
        <description>&lt;p&gt;Palliative &lt;b&gt;care&lt;/b&gt; study.&lt;/p&gt;</description>
      </item>
    </channel>
  </rss>`;

  const items = parseFeedXml(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].journal, 'Death Studies');
  assert.equal(items[0].doi, '10.1080/07481187.2026.9999');
  assert.equal(items[0].abstract, 'Palliative care study.');
  assert.equal(items[0].published_at, '2026-12-07');
});

test('fetchColumnArticles combina fontes, deduplica e isola falha de uma fonte', async () => {
  const mockFetch = async (url) => {
    if (url.includes('api.openalex.org/works')) {
      return {
        ok: true,
        json: async () => ({
          results: [
            {
              display_name: 'ACT for Prolonged Grief',
              doi: 'https://doi.org/10.1000/test.1',
              publication_date: '2026-12-05',
              authorships: [{ author: { display_name: 'Maria Silva' } }],
              primary_location: {
                landing_page_url: 'https://example.org/act-grief',
                source: { display_name: 'Journal of Contextual Behavioral Science' }
              },
              abstract_inverted_index: { Acceptance: [0], helps: [1], grief: [2] }
            }
          ]
        })
      };
    }
    if (url.includes('api.crossref.org')) {
      return { ok: false, status: 500 };
    }
    if (url.includes('esearch.fcgi')) {
      return {
        ok: true,
        json: async () => ({ esearchresult: { idlist: ['99999'] } })
      };
    }
    if (url.includes('esummary.fcgi')) {
      return {
        ok: true,
        json: async () => ({
          result: {
            '99999': {
              title: 'ACT for Prolonged Grief.',
              authors: [{ name: 'Silva M' }],
              fulljournalname: 'JCBS',
              pubdate: '2026 Dec 05',
              articleids: [{ idtype: 'doi', value: '10.1000/test.1' }]
            }
          }
        })
      };
    }
    throw new Error(`URL inesperada: ${url}`);
  };

  const result = await fetchColumnArticles(
    {
      title: 'LUTO, ACT, DUAL',
      type: 'topic',
      config: { query: 'grief ACT', sources: ['openalex', 'crossref', 'pubmed'] }
    },
    { fetchImpl: mockFetch }
  );

  assert.equal(result.items.length, 1); // deduplicado entre OpenAlex e PubMed pelo mesmo DOI
  assert.equal(result.items[0].abstract, 'Acceptance helps grief');
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /Crossref HTTP 500/);
});

test('searchJournals retorna revistas com ISSN do OpenAlex', async () => {
  const mockFetch = async () => ({
    ok: true,
    json: async () => ({
      results: [
        {
          id: 'https://openalex.org/S123',
          display_name: 'Death Studies',
          issn_l: '0748-1187',
          host_organization_name: 'Taylor & Francis',
          works_count: 3400
        }
      ]
    })
  });

  const journals = await searchJournals('Death Studies', { fetchImpl: mockFetch });
  assert.equal(journals.length, 1);
  assert.equal(journals[0].issn, '0748-1187');
});

test('fetchColumnArticles suporta pasta do Semantic Scholar com pdf_url', async () => {
  const mockFetch = async (url) => {
    if (url.includes('semanticscholar.org/shared/library/folder/99999999')) {
      return {
        ok: true,
        text: async () => '<html>d3b129c8340ed524a5ac3ef123604d9a5105fe20</html>'
      };
    }
    if (url.includes('api.semanticscholar.org/recommendations')) {
      return {
        ok: true,
        json: async () => ({
          recommendedPapers: [
            {
              title: 'Sample Paper Recommendation',
              authors: [{ name: 'Ana Costa' }],
              venue: 'Journal of Psychology',
              publicationDate: '2026-12-06',
              abstract: 'Sample study abstract.',
              url: 'https://www.semanticscholar.org/paper/abc',
              externalIds: { DOI: '10.3389/fpsyg.2026.0000001' },
              openAccessPdf: { url: 'https://example.org/article.pdf' }
            }
          ]
        })
      };
    }
    throw new Error(`URL inesperada: ${url}`);
  };

  const res = await fetchColumnArticles(
    {
      title: 'Recomendações',
      type: 'semantic',
      config: { folderId: '99999999' }
    },
    { fetchImpl: mockFetch }
  );

  assert.equal(res.items.length, 1);
  assert.equal(res.items[0].pdf_url, 'https://example.org/article.pdf');
  assert.equal(res.errors.length, 0);
});

test('searchArticlesDirect consulta DOAJ, PsyArXiv e arXiv e ordena do mais recente para o mais antigo', async () => {
  const mockFetch = async (url) => {
    if (url.includes('doaj.org/api/search/articles')) {
      return {
        ok: true,
        json: async () => ({
          results: [
            {
              bibjson: {
                title: 'DOAJ Grief Article',
                year: '2026',
                month: 'December',
                abstract: 'Open access grief paper.',
                author: [{ name: 'Joao Lima' }],
                journal: { title: 'Open Psychology' },
                identifier: [{ type: 'doi', id: '10.5555/doaj.1' }],
                link: [{ type: 'fulltext', content_type: 'PDF', url: 'https://doaj.example/grief.pdf' }]
              }
            }
          ]
        })
      };
    }
    if (url.includes('api.osf.io/v2/preprints')) {
      return {
        ok: true,
        json: async () => ({
          data: [
            {
              id: 'abc123',
              attributes: {
                title: 'PsyArXiv Recent Preprint',
                description: 'Preprint abstract.',
                date_published: '2026-12-12T10:00:00Z'
              },
              links: { html: 'https://osf.io/preprints/psyarxiv/abc123' }
            }
          ]
        })
      };
    }
    if (url.includes('export.arxiv.org/api/query')) {
      return {
        ok: true,
        text: async () => `<?xml version="1.0" encoding="UTF-8"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
          <entry>
            <id>http://arxiv.org/abs/2611.00001v1</id>
            <published>2026-11-15T12:00:00Z</published>
            <title>arXiv Cognitive Study</title>
            <summary>Summary from arXiv.</summary>
            <author><name>Maria Costa</name></author>
            <link rel="alternate" href="http://arxiv.org/abs/2611.00001v1"/>
            <link title="pdf" type="application/pdf" href="http://arxiv.org/pdf/2611.00001v1"/>
          </entry>
        </feed>`
      };
    }
    throw new Error(`URL inesperada: ${url}`);
  };

  const res = await searchArticlesDirect('grief', {
    sources: ['doaj', 'psyarxiv', 'arxiv'],
    fetchImpl: mockFetch
  });

  assert.equal(res.errors.length, 0);
  assert.equal(res.items.length, 3);
  assert.equal(res.items[0].source_name, 'PsyArXiv');
  assert.equal(res.items[0].published_at, '2026-12-12');
  assert.equal(res.items[1].source_name, 'DOAJ');
  assert.equal(res.items[1].published_at, '2026-12-01');
  assert.equal(res.items[2].source_name, 'arXiv');
  assert.equal(res.items[2].published_at, '2026-11-15');
});
