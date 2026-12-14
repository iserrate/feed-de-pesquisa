import test from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../server/db.js';
import { createApp } from '../server/app.js';

async function startTestServer(overrides = {}) {
  const db = createDb(':memory:');
  db.seedDefaults();
  const app = createApp({
    db,
    fetchColumnArticles:
      overrides.fetchColumnArticles ||
      (async (col) => ({
        items: [
          {
            external_key: `doi:10.1000/${col.id}.1`,
            title: `Estudo recente de ${col.title}`,
            authors: 'Autor Teste',
            journal: col.title,
            published_at: '2026-12-07',
            abstract: 'Resumo do estudo',
            url: `https://doi.org/10.1000/${col.id}.1`,
            doi: `10.1000/${col.id}.1`,
            source_name: 'Mock'
          }
        ],
        errors: []
      })),
    searchJournals:
      overrides.searchJournals ||
      (async (q) => [{ id: 'S1', name: q, issn: '0748-1187', publisher: 'T&F', worksCount: 100 }])
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          db.close();
          resolve();
        });
      })
  };
}

test('API cria colunas, faz refresh-all, salva e descarta artigos', async () => {
  const srv = await startTestServer();
  try {
    await fetch(`${srv.baseUrl}/api/columns`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Coluna Teste',
        type: 'topic',
        config: { query: 'psychology', sources: ['openalex'] }
      })
    });

    const listRes = await fetch(`${srv.baseUrl}/api/columns`);
    assert.equal(listRes.status, 200);
    const listData = await listRes.json();
    assert.equal(listData.columns.length, 1);

    const refreshRes = await fetch(`${srv.baseUrl}/api/refresh-all`, { method: 'POST' });
    assert.equal(refreshRes.status, 200);
    const refreshData = await refreshRes.json();
    assert.equal(refreshData.totalInserted, 0);

    const firstArticle = refreshData.columns[0].articles[0];
    const saveRes = await fetch(`${srv.baseUrl}/api/articles/${firstArticle.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_saved: true, is_read: true })
    });
    assert.equal(saveRes.status, 200);

    const savedRes = await fetch(`${srv.baseUrl}/api/articles/saved`);
    const savedData = await savedRes.json();
    assert.equal(savedData.articles.length, 1);
    assert.equal(savedData.articles[0].id, firstArticle.id);

    const dismissRes = await fetch(`${srv.baseUrl}/api/articles/${firstArticle.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_dismissed: true })
    });
    assert.equal(dismissRes.status, 200);

    const afterCols = await (await fetch(`${srv.baseUrl}/api/columns`)).json();
    assert.equal(afterCols.columns[0].articles.length, 0);
  } finally {
    await srv.close();
  }
});

test('API cria coluna, busca revista, atualiza settings e isola erro de conector', async () => {
  const srv = await startTestServer({
    fetchColumnArticles: async (col) => {
      if (col.title === 'Com Erro') {
        throw new Error('Timeout na fonte');
      }
      return { items: [], errors: [] };
    }
  });
  try {
    const createRes = await fetch(`${srv.baseUrl}/api/columns`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Com Erro',
        type: 'rss',
        config: { url: 'https://invalid.local/rss' }
      })
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    assert.match(created.column.last_error, /Timeout na fonte/);

    const journalsRes = await fetch(`${srv.baseUrl}/api/journals/search?q=Death+Studies`);
    const journalsData = await journalsRes.json();
    assert.equal(journalsData.journals[0].issn, '0748-1187');

    const settingsRes = await fetch(`${srv.baseUrl}/api/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ auto_refresh_minutes: 15 })
    });
    const settingsData = await settingsRes.json();
    assert.equal(settingsData.auto_refresh_minutes, 15);
  } finally {
    await srv.close();
  }
});

test('API traduz resumo e salva em cache no banco', async () => {
  let calls = 0;
  const db = createDb(':memory:');
  const col = db.createColumn({ title: 'Teste', type: 'topic', config: { query: 'grief' } });
  db.upsertArticles(col.id, [
    {
      external_key: 'doi:10.1000/tr.1',
      title: 'Grief Study',
      abstract: 'The loss of a mother evokes sadness.',
      url: 'https://doi.org/10.1000/tr.1',
      doi: '10.1000/tr.1',
      source_name: 'Mock'
    }
  ]);
  const articleId = db.listColumns()[0].articles[0].id;
  const app = createApp({
    db,
    translateToPortuguese: async () => {
      calls += 1;
      return 'A perda de uma mãe evoca tristeza.';
    }
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  try {
    const r1 = await (await fetch(`${baseUrl}/api/articles/${articleId}/translate`, { method: 'POST' })).json();
    assert.equal(r1.article.abstract_pt, 'A perda de uma mãe evoca tristeza.');
    assert.equal(r1.cached, false);

    const r2 = await (await fetch(`${baseUrl}/api/articles/${articleId}/translate`, { method: 'POST' })).json();
    assert.equal(r2.cached, true);
    assert.equal(calls, 1);
  } finally {
    await new Promise((resolve) => server.close(() => { db.close(); resolve(); }));
  }
});

test('API pesquisa diretamente nas bases e ordena do mais recente para o mais antigo', async () => {
  let receivedArgs = null;
  const db = createDb(':memory:');
  const app = createApp({
    db,
    translateToEnglish: async (q) => (q === 'luto no final de ano' ? 'holiday grief' : q),
    translateToPortuguese: async (t) => `PT:${t}`,
    searchArticlesDirect: async (q, opts) => {
      receivedArgs = { q, ...opts };
      return {
        items: [
          {
            external_key: 'doi:10.1000/newest',
            title: 'Newest Holiday Grief Study',
            published_at: '2026-12-10',
            url: 'https://doi.org/10.1000/newest',
            doi: '10.1000/newest',
            source_name: 'OpenAlex'
          },
          {
            external_key: 'doi:10.1000/older',
            title: 'Older Grief Study',
            published_at: '2025-12-01',
            url: 'https://doi.org/10.1000/older',
            doi: '10.1000/older',
            source_name: 'PubMed'
          }
        ],
        errors: []
      };
    }
  });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const emptyRes = await fetch(`${baseUrl}/api/search?q=`);
    assert.equal(emptyRes.status, 400);

    const res = await fetch(
      `${baseUrl}/api/search?q=${encodeURIComponent('luto no final de ano')}&sources=openalex,pubmed&translateQuery=1`
    );
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.query, 'luto no final de ano');
    assert.equal(data.translatedQuery, 'holiday grief');
    assert.deepEqual(receivedArgs.sources, ['openalex', 'pubmed']);
    assert.deepEqual(receivedArgs.extraQueries, ['holiday grief']);
    assert.equal(data.total, 2);
    assert.equal(data.items[0].published_at, '2026-12-10');
    assert.equal(data.items[1].published_at, '2025-12-01');

    const trRes = await fetch(`${baseUrl}/api/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Holiday grief abstract' })
    });
    assert.equal(trRes.status, 200);
    const trData = await trRes.json();
    assert.equal(trData.translated, 'PT:Holiday grief abstract');
  } finally {
    await new Promise((resolve) => server.close(() => { db.close(); resolve(); }));
  }
});
