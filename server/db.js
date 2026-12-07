import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Versão pública inicia limpa (sem RSS ou pastas pessoais pré-cadastradas).
// Adicione suas próprias colunas pela interface (+ Nova Coluna).
const DEFAULT_COLUMNS = [];

function parseJsonSafe(str, fallback = {}) {
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

export function createDb(dbPath = ':memory:') {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const sqlite = new DatabaseSync(dbPath);
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec('PRAGMA journal_mode = WAL;');

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS columns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('rss', 'journal', 'topic', 'semantic')),
      config_json TEXT NOT NULL DEFAULT '{}',
      position INTEGER NOT NULL DEFAULT 0,
      last_fetched_at TEXT,
      last_error TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS articles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      column_id INTEGER NOT NULL,
      external_key TEXT NOT NULL,
      title TEXT NOT NULL,
      authors TEXT NOT NULL DEFAULT '',
      journal TEXT NOT NULL DEFAULT '',
      published_at TEXT NOT NULL DEFAULT '',
      abstract TEXT NOT NULL DEFAULT '',
      abstract_pt TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL DEFAULT '',
      pdf_url TEXT NOT NULL DEFAULT '',
      doi TEXT NOT NULL DEFAULT '',
      source_name TEXT NOT NULL DEFAULT '',
      is_saved INTEGER NOT NULL DEFAULT 0,
      is_read INTEGER NOT NULL DEFAULT 0,
      is_dismissed INTEGER NOT NULL DEFAULT 0,
      is_new INTEGER NOT NULL DEFAULT 1,
      fetched_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (column_id) REFERENCES columns(id) ON DELETE CASCADE,
      UNIQUE(column_id, external_key)
    );

    CREATE INDEX IF NOT EXISTS idx_articles_column_pub
      ON articles(column_id, is_dismissed, published_at DESC, fetched_at DESC);

    CREATE INDEX IF NOT EXISTS idx_articles_saved
      ON articles(is_saved, fetched_at DESC);

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  sqlite
    .prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('auto_refresh_minutes', '30')")
    .run();

  const articleCols = sqlite.prepare('PRAGMA table_info(articles)').all();
  if (!articleCols.some((c) => c.name === 'pdf_url')) {
    sqlite.exec("ALTER TABLE articles ADD COLUMN pdf_url TEXT NOT NULL DEFAULT '';");
  }
  if (!articleCols.some((c) => c.name === 'abstract_pt')) {
    sqlite.exec("ALTER TABLE articles ADD COLUMN abstract_pt TEXT NOT NULL DEFAULT '';");
  }

  function formatColumn(row, articles = []) {
    if (!row) return null;
    const unreadCount = articles.filter((a) => !a.is_read).length;
    const newCount = articles.filter((a) => a.is_new).length;
    return {
      id: row.id,
      title: row.title,
      type: row.type,
      config: parseJsonSafe(row.config_json, {}),
      position: row.position,
      last_fetched_at: row.last_fetched_at,
      last_error: row.last_error,
      created_at: row.created_at,
      unreadCount,
      newCount,
      articles
    };
  }

  function seedDefaults() {
    const countRow = sqlite.prepare('SELECT COUNT(*) AS count FROM columns').get();
    if (countRow.count > 0) return;

    const insert = sqlite.prepare(
      'INSERT INTO columns (title, type, config_json, position) VALUES (?, ?, ?, ?)'
    );
    DEFAULT_COLUMNS.forEach((col, idx) => {
      insert.run(col.title, col.type, JSON.stringify(col.config), idx);
    });
  }

  function listColumns() {
    const rows = sqlite
      .prepare('SELECT * FROM columns ORDER BY position ASC, id ASC')
      .all();

    const articlesStmt = sqlite.prepare(`
      SELECT * FROM articles
      WHERE column_id = ? AND is_dismissed = 0
      ORDER BY published_at DESC, fetched_at DESC, id DESC
      LIMIT 60
    `);

    return rows.map((row) => formatColumn(row, articlesStmt.all(row.id)));
  }

  function getColumn(id) {
    const row = sqlite.prepare('SELECT * FROM columns WHERE id = ?').get(id);
    if (!row) return null;
    const articles = sqlite
      .prepare(`
        SELECT * FROM articles
        WHERE column_id = ? AND is_dismissed = 0
        ORDER BY published_at DESC, fetched_at DESC, id DESC
        LIMIT 60
      `)
      .all(row.id);
    return formatColumn(row, articles);
  }

  function createColumn({ title, type, config = {} }) {
    const maxRow = sqlite.prepare('SELECT COALESCE(MAX(position), -1) AS maxPos FROM columns').get();
    const position = maxRow.maxPos + 1;
    const res = sqlite
      .prepare('INSERT INTO columns (title, type, config_json, position) VALUES (?, ?, ?, ?)')
      .run(String(title).trim(), type, JSON.stringify(config), position);
    return getColumn(Number(res.lastInsertRowid));
  }

  function updateColumn(id, patch = {}) {
    const existing = sqlite.prepare('SELECT * FROM columns WHERE id = ?').get(id);
    if (!existing) return null;

    const nextTitle = patch.title !== undefined ? String(patch.title).trim() : existing.title;
    const nextType = patch.type !== undefined ? patch.type : existing.type;
    const nextConfig =
      patch.config !== undefined ? JSON.stringify(patch.config) : existing.config_json;
    const nextLastFetched =
      patch.last_fetched_at !== undefined ? patch.last_fetched_at : existing.last_fetched_at;
    const nextLastError =
      patch.last_error !== undefined ? patch.last_error : existing.last_error;

    sqlite
      .prepare(`
        UPDATE columns
        SET title = ?, type = ?, config_json = ?, last_fetched_at = ?, last_error = ?
        WHERE id = ?
      `)
      .run(nextTitle, nextType, nextConfig, nextLastFetched, nextLastError, id);

    return getColumn(id);
  }

  function deleteColumn(id) {
    const res = sqlite.prepare('DELETE FROM columns WHERE id = ?').run(id);
    return res.changes > 0;
  }

  function reorderColumn(id, direction) {
    const rows = sqlite
      .prepare('SELECT id, position FROM columns ORDER BY position ASC, id ASC')
      .all();
    const idx = rows.findIndex((r) => r.id === Number(id));
    if (idx === -1) return false;

    const targetIdx = direction === 'left' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= rows.length) return false;

    const swapped = [...rows];
    [swapped[idx], swapped[targetIdx]] = [swapped[targetIdx], swapped[idx]];

    const updatePos = sqlite.prepare('UPDATE columns SET position = ? WHERE id = ?');
    swapped.forEach((row, newPos) => {
      updatePos.run(newPos, row.id);
    });
    return true;
  }

  function clearNewFlags(columnId) {
    sqlite.prepare('UPDATE articles SET is_new = 0 WHERE column_id = ?').run(columnId);
  }

  function upsertArticles(columnId, items = []) {
    sqlite.prepare('UPDATE articles SET is_new = 0 WHERE column_id = ?').run(columnId);

    const findExisting = sqlite.prepare(
      'SELECT id FROM articles WHERE column_id = ? AND external_key = ?'
    );
    const insertStmt = sqlite.prepare(`
      INSERT INTO articles (
        column_id, external_key, title, authors, journal, published_at,
        abstract, url, pdf_url, doi, source_name, is_new, fetched_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))
    `);
    const updateStmt = sqlite.prepare(`
      UPDATE articles
      SET
        title = CASE WHEN ? != '' THEN ? ELSE title END,
        authors = CASE WHEN ? != '' THEN ? ELSE authors END,
        journal = CASE WHEN ? != '' THEN ? ELSE journal END,
        published_at = CASE WHEN ? != '' THEN ? ELSE published_at END,
        abstract = CASE WHEN length(?) > length(abstract) THEN ? ELSE abstract END,
        url = CASE WHEN ? != '' THEN ? ELSE url END,
        pdf_url = CASE WHEN ? != '' THEN ? ELSE pdf_url END,
        doi = CASE WHEN ? != '' THEN ? ELSE doi END
      WHERE id = ?
    `);

    let insertedCount = 0;
    const seenKeys = new Set();

    for (const item of items) {
      if (!item || !item.external_key || !item.title) continue;
      if (seenKeys.has(item.external_key)) continue;
      seenKeys.add(item.external_key);

      const existing = findExisting.get(columnId, item.external_key);
      const title = String(item.title || '').trim();
      const authors = String(item.authors || '').trim();
      const journal = String(item.journal || '').trim();
      const publishedAt = String(item.published_at || '').trim();
      const abstract = String(item.abstract || '').trim();
      const url = String(item.url || '').trim();
      const pdfUrl = String(item.pdf_url || '').trim();
      const doi = String(item.doi || '').trim();
      const sourceName = String(item.source_name || '').trim();

      if (!existing) {
        insertStmt.run(
          columnId,
          item.external_key,
          title,
          authors,
          journal,
          publishedAt,
          abstract,
          url,
          pdfUrl,
          doi,
          sourceName
        );
        insertedCount += 1;
      } else {
        updateStmt.run(
          title, title,
          authors, authors,
          journal, journal,
          publishedAt, publishedAt,
          abstract, abstract,
          url, url,
          pdfUrl, pdfUrl,
          doi, doi,
          existing.id
        );
      }
    }

    return { insertedCount, totalCount: seenKeys.size };
  }

  function getArticle(id) {
    return sqlite.prepare('SELECT * FROM articles WHERE id = ?').get(id) || null;
  }

  function updateArticle(id, patch = {}) {
    const existing = sqlite.prepare('SELECT * FROM articles WHERE id = ?').get(id);
    if (!existing) return null;

    const isSaved =
      patch.is_saved !== undefined ? (patch.is_saved ? 1 : 0) : existing.is_saved;
    const isRead =
      patch.is_read !== undefined ? (patch.is_read ? 1 : 0) : existing.is_read;
    const isDismissed =
      patch.is_dismissed !== undefined ? (patch.is_dismissed ? 1 : 0) : existing.is_dismissed;
    const isNew =
      patch.is_new !== undefined
        ? patch.is_new
          ? 1
          : 0
        : patch.is_read
          ? 0
          : existing.is_new;
    const abstractPt =
      patch.abstract_pt !== undefined ? String(patch.abstract_pt || '') : existing.abstract_pt;

    sqlite
      .prepare(`
        UPDATE articles
        SET is_saved = ?, is_read = ?, is_dismissed = ?, is_new = ?, abstract_pt = ?
        WHERE id = ?
      `)
      .run(isSaved, isRead, isDismissed, isNew, abstractPt, id);

    return sqlite.prepare('SELECT * FROM articles WHERE id = ?').get(id);
  }

  function listSavedArticles() {
    return sqlite
      .prepare(`
        SELECT a.*, c.title AS column_title
        FROM articles a
        JOIN columns c ON c.id = a.column_id
        WHERE a.is_saved = 1 AND a.is_dismissed = 0
        ORDER BY a.fetched_at DESC, a.id DESC
      `)
      .all();
  }

  function getSettings() {
    const rows = sqlite.prepare('SELECT key, value FROM settings').all();
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return {
      auto_refresh_minutes: Number(map.auto_refresh_minutes ?? 30)
    };
  }

  function updateSettings(patch = {}) {
    if (patch.auto_refresh_minutes !== undefined) {
      const val = Number(patch.auto_refresh_minutes);
      const safe = Number.isFinite(val) && val >= 0 ? Math.round(val) : 30;
      sqlite
        .prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('auto_refresh_minutes', ?)")
        .run(String(safe));
    }
    return getSettings();
  }

  function close() {
    sqlite.close();
  }

  return {
    seedDefaults,
    listColumns,
    getColumn,
    createColumn,
    updateColumn,
    deleteColumn,
    reorderColumn,
    clearNewFlags,
    upsertArticles,
    getArticle,
    updateArticle,
    listSavedArticles,
    getSettings,
    updateSettings,
    close
  };
}
