import test from 'node:test';
import assert from 'node:assert/strict';
import { createDb } from '../server/db.js';

test('seedDefaults mantém banco limpo na versão pública', () => {
  const db = createDb(':memory:');
  db.seedDefaults();
  db.seedDefaults();

  const columns = db.listColumns();
  assert.equal(columns.length, 0);

  db.close();
});

test('CRUD e reordenação de colunas funcionam corretamente', () => {
  const db = createDb(':memory:');
  const c1 = db.createColumn({
    title: 'Coluna A',
    type: 'rss',
    config: { url: 'https://example.com/rss' }
  });
  const c2 = db.createColumn({
    title: 'Coluna B',
    type: 'topic',
    config: { query: 'grief ACT', sources: ['openalex'] }
  });

  assert.equal(db.listColumns().map((c) => c.title).join(','), 'Coluna A,Coluna B');

  db.reorderColumn(c2.id, 'left');
  assert.equal(db.listColumns().map((c) => c.title).join(','), 'Coluna B,Coluna A');

  const updated = db.updateColumn(c1.id, { title: 'Coluna A Editada' });
  assert.equal(updated.title, 'Coluna A Editada');

  db.deleteColumn(c2.id);
  assert.equal(db.listColumns().length, 1);

  db.close();
});

test('upsertArticles deduplica e preserva is_saved, is_read e is_dismissed', () => {
  const db = createDb(':memory:');
  const col = db.createColumn({
    title: 'Death Studies',
    type: 'journal',
    config: { issn: '0748-1187' }
  });

  const first = db.upsertArticles(col.id, [
    {
      external_key: 'doi:10.1080/07481187.2026.001',
      title: 'Dwelling in the time of dying',
      authors: 'Santos et al.',
      journal: 'Death Studies',
      published_at: '2026-12-01',
      abstract: 'Resumo inicial',
      url: 'https://doi.org/10.1080/07481187.2026.001',
      doi: '10.1080/07481187.2026.001',
      source_name: 'OpenAlex'
    },
    {
      external_key: 'doi:10.1080/07481187.2026.002',
      title: 'Artigo irrelevante',
      authors: 'Outro Autor',
      journal: 'Death Studies',
      published_at: '2026-12-02',
      abstract: 'Texto',
      url: 'https://doi.org/10.1080/07481187.2026.002',
      doi: '10.1080/07481187.2026.002',
      source_name: 'OpenAlex'
    }
  ]);

  assert.equal(first.insertedCount, 2);

  let cols = db.listColumns();
  const a1 = cols[0].articles.find((a) => a.doi === '10.1080/07481187.2026.001');
  const a2 = cols[0].articles.find((a) => a.doi === '10.1080/07481187.2026.002');
  assert.equal(a1.is_new, 1);

  db.updateArticle(a1.id, { is_saved: true, is_read: true });
  db.updateArticle(a2.id, { is_dismissed: true });

  const second = db.upsertArticles(col.id, [
    {
      external_key: 'doi:10.1080/07481187.2026.001',
      title: 'Dwelling in the time of dying (atualizado)',
      authors: 'Santos et al.',
      journal: 'Death Studies',
      published_at: '2026-12-01',
      abstract: 'Resumo atualizado',
      url: 'https://doi.org/10.1080/07481187.2026.001',
      doi: '10.1080/07481187.2026.001',
      source_name: 'Crossref'
    },
    {
      external_key: 'doi:10.1080/07481187.2026.002',
      title: 'Artigo irrelevante',
      authors: 'Outro Autor',
      journal: 'Death Studies',
      published_at: '2026-12-02',
      abstract: 'Texto',
      url: 'https://doi.org/10.1080/07481187.2026.002',
      doi: '10.1080/07481187.2026.002',
      source_name: 'OpenAlex'
    },
    {
      external_key: 'doi:10.1080/07481187.2026.003',
      title: 'Novo estudo sobre luto',
      authors: 'Silva',
      journal: 'Death Studies',
      published_at: '2026-12-07',
      abstract: 'Novo resumo',
      url: 'https://doi.org/10.1080/07481187.2026.003',
      doi: '10.1080/07481187.2026.003',
      source_name: 'OpenAlex'
    }
  ]);

  assert.equal(second.insertedCount, 1);

  cols = db.listColumns();
  assert.equal(cols[0].articles.length, 2); // a2 permanece descartado
  const a1After = cols[0].articles.find((a) => a.doi === '10.1080/07481187.2026.001');
  const a3After = cols[0].articles.find((a) => a.doi === '10.1080/07481187.2026.003');
  assert.equal(a1After.is_saved, 1);
  assert.equal(a1After.is_read, 1);
  assert.equal(a1After.is_new, 0);
  assert.equal(a3After.is_new, 1);

  const saved = db.listSavedArticles();
  assert.equal(saved.length, 1);
  assert.equal(saved[0].doi, '10.1080/07481187.2026.001');

  db.close();
});

test('settings persistem auto_refresh_minutes', () => {
  const db = createDb(':memory:');
  assert.equal(db.getSettings().auto_refresh_minutes, 30);

  db.updateSettings({ auto_refresh_minutes: 15 });
  assert.equal(db.getSettings().auto_refresh_minutes, 15);

  db.close();
});
