import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { api } from './api.js';
import Sidebar from './components/Sidebar.jsx';
import Column from './components/Column.jsx';
import AddColumnModal from './components/AddColumnModal.jsx';
import SavedDrawer from './components/SavedDrawer.jsx';
import SearchDrawer from './components/SearchDrawer.jsx';

function formatTime(iso) {
  if (!iso) return 'ainda não atualizado';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function buildObsidianMarkdown(article) {
  const lines = [
    `## ${article.title}`,
    `- **Autores:** ${article.authors || 'Não informado'}`,
    `- **Periódico:** ${article.journal || 'Não informado'}`,
    `- **Data:** ${article.published_at || 'Não informada'}`,
    article.doi ? `- **DOI:** https://doi.org/${article.doi}` : null,
    article.url ? `- **Link:** ${article.url}` : null,
    article.pdf_url ? `- **PDF:** ${article.pdf_url}` : null,
    article.abstract_pt || article.abstract ? `\n> ${article.abstract_pt || article.abstract}` : null
  ].filter(Boolean);
  return lines.join('\n');
}

export default function App() {
  const [columns, setColumns] = useState([]);
  const [savedArticles, setSavedArticles] = useState([]);
  const [autoRefreshMinutes, setAutoRefreshMinutes] = useState(30);
  const [isRefreshingAll, setIsRefreshingAll] = useState(false);
  const [refreshingColumnIds, setRefreshingColumnIds] = useState(() => new Set());
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showSavedDrawer, setShowSavedDrawer] = useState(false);
  const [showSearchDrawer, setShowSearchDrawer] = useState(false);
  const [toast, setToast] = useState('');

  const columnRefs = useRef({});
  const refreshingAllRef = useRef(false);
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 3200);
  }, []);

  const loadSaved = useCallback(async () => {
    try {
      const data = await api.getSavedArticles();
      setSavedArticles(data.articles || []);
    } catch {
      // silencioso
    }
  }, []);

  const handleRefreshAll = useCallback(
    async ({ silent = false } = {}) => {
      if (refreshingAllRef.current) return;
      refreshingAllRef.current = true;
      setIsRefreshingAll(true);
      try {
        const data = await api.refreshAll();
        setColumns(data.columns || []);
        setLastUpdatedAt(data.refreshedAt || new Date().toISOString());
        await loadSaved();
        if (!silent) {
          showToast(
            data.totalInserted > 0
              ? `${data.totalInserted} novo(s) artigo(s) encontrado(s)!`
              : 'Todas as colunas estão atualizadas.'
          );
        } else if (data.totalInserted > 0) {
          showToast(`Auto-atualização: ${data.totalInserted} novo(s) artigo(s).`);
        }
      } catch (err) {
        if (!silent) showToast(`Erro ao atualizar: ${err.message}`);
      } finally {
        refreshingAllRef.current = false;
        setIsRefreshingAll(false);
      }
    },
    [loadSaved, showToast]
  );

  // Carga inicial + dispara primeira busca se ainda não houver artigos
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await api.getColumns();
        if (!active) return;
        const cols = data.columns || [];
        setColumns(cols);
        setAutoRefreshMinutes(data.settings?.auto_refresh_minutes ?? 30);
        const latest = cols
          .map((c) => c.last_fetched_at)
          .filter(Boolean)
          .sort()
          .pop();
        if (latest) setLastUpdatedAt(latest);
        await loadSaved();

        const hasAnyArticles = cols.some((c) => (c.articles?.length || 0) > 0);
        if (cols.length > 0 && !hasAnyArticles) {
          handleRefreshAll({ silent: true });
        }
      } catch (err) {
        if (active) showToast(`Falha ao carregar colunas: ${err.message}`);
      }
    })();
    return () => {
      active = false;
    };
  }, [handleRefreshAll, loadSaved, showToast]);

  // Atalho Ctrl+K para abrir pesquisa direta
  useEffect(() => {
    function handleShortcut(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSearchDrawer(true);
      }
    }
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  // Auto-atualização periódica enquanto a página está aberta
  useEffect(() => {
    if (!autoRefreshMinutes || autoRefreshMinutes <= 0) return undefined;
    const intervalMs = autoRefreshMinutes * 60 * 1000;
    const id = setInterval(() => {
      handleRefreshAll({ silent: true });
    }, intervalMs);
    return () => clearInterval(id);
  }, [autoRefreshMinutes, handleRefreshAll]);

  async function handleChangeAutoRefresh(minutes) {
    setAutoRefreshMinutes(minutes);
    try {
      await api.updateSettings({ auto_refresh_minutes: minutes });
      showToast(
        minutes > 0
          ? `Auto-atualização definida para cada ${minutes} min.`
          : 'Auto-atualização pausada (modo manual).'
      );
    } catch (err) {
      showToast(err.message);
    }
  }

  async function handleRefreshColumn(columnId) {
    setRefreshingColumnIds((prev) => new Set(prev).add(columnId));
    try {
      const res = await api.refreshColumn(columnId);
      setColumns((prev) => prev.map((c) => (c.id === columnId ? res.column : c)));
      setLastUpdatedAt(new Date().toISOString());
      if (res.insertedCount > 0) {
        showToast(`${res.insertedCount} novo(s) artigo(s) em "${res.column.title}".`);
      }
    } catch (err) {
      showToast(`Erro ao atualizar coluna: ${err.message}`);
    } finally {
      setRefreshingColumnIds((prev) => {
        const next = new Set(prev);
        next.delete(columnId);
        return next;
      });
    }
  }

  async function handleDeleteColumn(column) {
    const ok = window.confirm(`Remover a coluna "${column.title}"?`);
    if (!ok) return;
    try {
      await api.deleteColumn(column.id);
      setColumns((prev) => prev.filter((c) => c.id !== column.id));
      await loadSaved();
      showToast(`Coluna "${column.title}" removida.`);
    } catch (err) {
      showToast(err.message);
    }
  }

  async function handleReorderColumn(columnId, direction) {
    try {
      const data = await api.updateColumn(columnId, { direction });
      if (data.columns) setColumns(data.columns);
    } catch (err) {
      showToast(err.message);
    }
  }

  async function handleToggleSave(article) {
    const nextSaved = !article.is_saved;
    try {
      const { article: updated } = await api.updateArticle(article.id, { is_saved: nextSaved });
      setColumns((prev) =>
        prev.map((c) => ({
          ...c,
          articles: (c.articles || []).map((a) => (a.id === article.id ? { ...a, ...updated } : a))
        }))
      );
      await loadSaved();
      showToast(nextSaved ? 'Artigo salvo.' : 'Removido dos salvos.');
    } catch (err) {
      showToast(err.message);
    }
  }

  async function handleToggleRead(article, nextRead) {
    try {
      const { article: updated } = await api.updateArticle(article.id, { is_read: nextRead });
      setColumns((prev) =>
        prev.map((c) => {
          const articles = (c.articles || []).map((a) =>
            a.id === article.id ? { ...a, ...updated } : a
          );
          return {
            ...c,
            articles,
            unreadCount: articles.filter((a) => !a.is_read).length,
            newCount: articles.filter((a) => a.is_new).length
          };
        })
      );
    } catch (err) {
      showToast(err.message);
    }
  }

  async function handleDismissArticle(article) {
    try {
      await api.updateArticle(article.id, { is_dismissed: true });
      setColumns((prev) =>
        prev.map((c) => {
          const articles = (c.articles || []).filter((a) => a.id !== article.id);
          return {
            ...c,
            articles,
            unreadCount: articles.filter((a) => !a.is_read).length,
            newCount: articles.filter((a) => a.is_new).length
          };
        })
      );
      await loadSaved();
    } catch (err) {
      showToast(err.message);
    }
  }

  async function handleCopyMarkdown(article) {
    try {
      await navigator.clipboard.writeText(buildObsidianMarkdown(article));
      showToast('Referência copiada em Markdown (Obsidian).');
    } catch {
      showToast('Não foi possível copiar para a área de transferência.');
    }
  }

  const handleArticleTranslated = useCallback((updated) => {
    if (!updated?.id) return;
    setColumns((prev) =>
      prev.map((c) => ({
        ...c,
        articles: (c.articles || []).map((a) =>
          a.id === updated.id ? { ...a, abstract_pt: updated.abstract_pt } : a
        )
      }))
    );
  }, []);

  function handleColumnCreated(created) {
    if (created?.column) {
      setColumns((prev) => [...prev, created.column]);
      setLastUpdatedAt(new Date().toISOString());
      showToast(
        `Coluna "${created.column.title}" adicionada (${created.insertedCount || 0} artigos).`
      );
      setTimeout(() => {
        const el = columnRefs.current[created.column.id];
        el?.scrollIntoView({ behavior: 'smooth', inline: 'end' });
      }, 100);
    }
  }

  function handleScrollToColumn(columnId) {
    const el = columnRefs.current[columnId];
    el?.scrollIntoView({ behavior: 'smooth', inline: 'center' });
  }

  return (
    <div className="deck-shell">
      <Sidebar
        columns={columns}
        savedCount={savedArticles.length}
        isRefreshingAll={isRefreshingAll}
        autoRefreshMinutes={autoRefreshMinutes}
        onOpenAddModal={() => setShowAddModal(true)}
        onOpenSearch={() => setShowSearchDrawer(true)}
        onOpenSaved={() => setShowSavedDrawer(true)}
        onRefreshAll={() => handleRefreshAll({ silent: false })}
        onChangeAutoRefresh={handleChangeAutoRefresh}
        onScrollToColumn={handleScrollToColumn}
      />

      <main className="deck-main">
        <div className="deck-statusbar">
          <div className="statusbar-left">
            <span className={`live-dot ${autoRefreshMinutes === 0 ? 'paused' : ''}`} />
            <span className="statusbar-brand">Feed de Pesquisa</span>
            <span className="statusbar-pill">{columns.length} colunas</span>
            <span>
              {autoRefreshMinutes > 0
                ? `Auto-atualização: ${autoRefreshMinutes} min`
                : 'Atualização manual'}
            </span>
          </div>
          <div className="statusbar-right">
            <span>
              {isRefreshingAll
                ? 'Atualizando colunas...'
                : `Última atualização: ${formatTime(lastUpdatedAt)}`}
            </span>
            <button
              type="button"
              className="statusbar-search-btn"
              onClick={() => setShowSearchDrawer(true)}
              title="Pesquisar artigos diretamente nas bases (Ctrl+K)"
            >
              <Search size={14} /> Pesquisar
            </button>
            <button
              type="button"
              className="statusbar-add-btn"
              onClick={() => setShowAddModal(true)}
            >
              <Plus size={14} /> Nova Coluna
            </button>
          </div>
        </div>

        <div className="columns-track">
          {columns.map((col, idx) => (
            <Column
              key={col.id}
              column={col}
              index={idx}
              totalColumns={columns.length}
              isRefreshing={isRefreshingAll || refreshingColumnIds.has(col.id)}
              columnRef={(el) => {
                columnRefs.current[col.id] = el;
              }}
              onRefresh={handleRefreshColumn}
              onDelete={handleDeleteColumn}
              onReorder={handleReorderColumn}
              onToggleSave={handleToggleSave}
              onToggleRead={handleToggleRead}
              onDismiss={handleDismissArticle}
              onCopyMarkdown={handleCopyMarkdown}
              onTranslated={handleArticleTranslated}
            />
          ))}

          <button
            type="button"
            className="add-column-ghost"
            onClick={() => setShowAddModal(true)}
          >
            <Plus size={28} />
            <strong>Adicionar coluna</strong>
            <span style={{ fontSize: 12 }}>Tema, Revista ou RSS</span>
          </button>
        </div>
      </main>

      {showAddModal && (
        <AddColumnModal
          onClose={() => setShowAddModal(false)}
          onCreated={handleColumnCreated}
        />
      )}

      {showSavedDrawer && (
        <SavedDrawer
          articles={savedArticles}
          onClose={() => setShowSavedDrawer(false)}
          onToggleSave={handleToggleSave}
          onToggleRead={handleToggleRead}
          onCopyMarkdown={handleCopyMarkdown}
        />
      )}

      {showSearchDrawer && (
        <SearchDrawer
          onClose={() => setShowSearchDrawer(false)}
          onCopyMarkdown={handleCopyMarkdown}
          onPinAsColumn={handleColumnCreated}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
