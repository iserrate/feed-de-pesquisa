import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  fetchColumnArticles as defaultFetchColumnArticles,
  searchArticlesDirect as defaultSearchArticlesDirect,
  searchJournals as defaultSearchJournals
} from './connectors/index.js';
import {
  translateToEnglish as defaultTranslateToEnglish,
  translateToPortuguese as defaultTranslateToPortuguese
} from './translate.js';

export function createApp({
  db,
  fetchColumnArticles = defaultFetchColumnArticles,
  searchArticlesDirect = defaultSearchArticlesDirect,
  searchJournals = defaultSearchJournals,
  translateToPortuguese = defaultTranslateToPortuguese,
  translateToEnglish = defaultTranslateToEnglish,
  staticDir = null
}) {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  async function refreshSingleColumn(column) {
    const nowIso = new Date().toISOString();
    try {
      const { items, errors } = await fetchColumnArticles(column);
      const { insertedCount } = db.upsertArticles(column.id, items);
      const lastError =
        items.length === 0 && errors.length > 0 ? errors.join(' | ') : null;
      const updated = db.updateColumn(column.id, {
        last_fetched_at: nowIso,
        last_error: lastError
      });
      return {
        column: updated,
        insertedCount,
        fetchedCount: items.length,
        errors
      };
    } catch (err) {
      const updated = db.updateColumn(column.id, {
        last_fetched_at: nowIso,
        last_error: err?.message || 'Erro ao atualizar coluna'
      });
      return {
        column: updated,
        insertedCount: 0,
        fetchedCount: 0,
        errors: [err?.message || 'Erro ao atualizar coluna']
      };
    }
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/columns', (_req, res) => {
    res.json({
      columns: db.listColumns(),
      settings: db.getSettings()
    });
  });

  app.post('/api/columns', async (req, res) => {
    const { title, type, config } = req.body || {};
    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'Título da coluna é obrigatório.' });
    }
    if (!['rss', 'journal', 'topic', 'semantic'].includes(type)) {
      return res.status(400).json({ error: 'Tipo de coluna inválido (use rss, journal, topic ou semantic).' });
    }

    const created = db.createColumn({ title, type, config: config || {} });
    const refresh = await refreshSingleColumn(created);
    return res.status(201).json({
      column: refresh.column,
      insertedCount: refresh.insertedCount,
      errors: refresh.errors
    });
  });

  app.patch('/api/columns/:id', (req, res) => {
    const id = Number(req.params.id);
    const { title, type, config, direction } = req.body || {};

    if (direction === 'left' || direction === 'right') {
      const ok = db.reorderColumn(id, direction);
      if (!ok) return res.status(400).json({ error: 'Não foi possível reordenar a coluna.' });
      return res.json({ columns: db.listColumns() });
    }

    const updated = db.updateColumn(id, { title, type, config });
    if (!updated) return res.status(404).json({ error: 'Coluna não encontrada.' });
    return res.json({ column: updated });
  });

  app.delete('/api/columns/:id', (req, res) => {
    const id = Number(req.params.id);
    const deleted = db.deleteColumn(id);
    if (!deleted) return res.status(404).json({ error: 'Coluna não encontrada.' });
    return res.json({ deleted: true });
  });

  app.post('/api/columns/:id/refresh', async (req, res) => {
    const id = Number(req.params.id);
    const col = db.getColumn(id);
    if (!col) return res.status(404).json({ error: 'Coluna não encontrada.' });
    const result = await refreshSingleColumn(col);
    return res.json(result);
  });

  app.post('/api/refresh-all', async (_req, res) => {
    const columns = db.listColumns();
    const results = [];
    const batchSize = 2;
    for (let i = 0; i < columns.length; i += batchSize) {
      const batch = columns.slice(i, i + batchSize);
      const batchResults = await Promise.all(batch.map((col) => refreshSingleColumn(col)));
      results.push(...batchResults);
    }
    const totalInserted = results.reduce((sum, r) => sum + r.insertedCount, 0);
    return res.json({
      columns: db.listColumns(),
      totalInserted,
      refreshedAt: new Date().toISOString()
    });
  });

  app.get('/api/articles/saved', (_req, res) => {
    res.json({ articles: db.listSavedArticles() });
  });

  app.patch('/api/articles/:id', (req, res) => {
    const id = Number(req.params.id);
    const { is_saved, is_read, is_dismissed, is_new } = req.body || {};
    const updated = db.updateArticle(id, { is_saved, is_read, is_dismissed, is_new });
    if (!updated) return res.status(404).json({ error: 'Artigo não encontrado.' });
    return res.json({ article: updated });
  });

  app.post('/api/articles/:id/translate', async (req, res) => {
    const id = Number(req.params.id);
    const article = db.getArticle(id);
    if (!article) return res.status(404).json({ error: 'Artigo não encontrado.' });
    if (!article.abstract) {
      return res.json({ article, cached: true });
    }
    if (article.abstract_pt) {
      return res.json({ article, cached: true });
    }
    try {
      const translated = await translateToPortuguese(article.abstract);
      const updated = db.updateArticle(id, { abstract_pt: translated });
      return res.json({ article: updated, cached: false });
    } catch (err) {
      return res.status(502).json({ error: err?.message || 'Erro ao traduzir resumo.' });
    }
  });

  app.get('/api/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) {
      return res.status(400).json({ error: 'Informe um termo para pesquisar.' });
    }

    const rawSources = String(req.query.sources || 'openalex,crossref,pubmed');
    const sources = rawSources
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => ['openalex', 'crossref', 'pubmed'].includes(s));
    const activeSources = sources.length > 0 ? sources : ['openalex', 'crossref', 'pubmed'];

    const limitNum = Number(req.query.limit || 20);
    const limit = Number.isFinite(limitNum) ? Math.min(40, Math.max(5, Math.round(limitNum))) : 20;

    const shouldTranslate = String(req.query.translateQuery ?? '1') !== '0';
    let translatedQuery = '';
    if (shouldTranslate) {
      try {
        const en = await translateToEnglish(q);
        if (en && en.trim().toLowerCase() !== q.toLowerCase()) {
          translatedQuery = en.trim();
        }
      } catch {
        // segue apenas com o termo original se a tradução falhar
      }
    }

    try {
      const { items, errors } = await searchArticlesDirect(q, {
        sources: activeSources,
        limit,
        extraQueries: translatedQuery ? [translatedQuery] : []
      });
      return res.json({
        query: q,
        translatedQuery,
        sources: activeSources,
        items,
        total: items.length,
        errors,
        searchedAt: new Date().toISOString()
      });
    } catch (err) {
      return res.status(502).json({ error: err?.message || 'Erro ao pesquisar nas bases de dados.' });
    }
  });

  app.post('/api/translate', async (req, res) => {
    const text = String(req.body?.text || '').trim();
    if (!text) return res.json({ translated: '' });
    try {
      const translated = await translateToPortuguese(text);
      return res.json({ translated });
    } catch (err) {
      return res.status(502).json({ error: err?.message || 'Erro ao traduzir texto.' });
    }
  });

  app.get('/api/journals/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ journals: [] });
    try {
      const journals = await searchJournals(q);
      return res.json({ journals });
    } catch (err) {
      return res.status(502).json({ error: err?.message || 'Erro ao buscar revistas.' });
    }
  });

  app.get('/api/settings', (_req, res) => {
    res.json(db.getSettings());
  });

  app.patch('/api/settings', (req, res) => {
    const updated = db.updateSettings(req.body || {});
    res.json(updated);
  });

  if (staticDir && fs.existsSync(staticDir)) {
    app.use(express.static(staticDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  return app;
}
