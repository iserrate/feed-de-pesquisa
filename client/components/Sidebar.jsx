import React from 'react';
import {
  Bookmark,
  BookOpen,
  Plus,
  RefreshCw,
  Rss,
  Search,
  Sparkles
} from 'lucide-react';

export default function Sidebar({
  columns,
  savedCount,
  isRefreshingAll,
  autoRefreshMinutes,
  onOpenAddModal,
  onOpenSearch,
  onOpenSaved,
  onRefreshAll,
  onChangeAutoRefresh,
  onScrollToColumn
}) {
  return (
    <aside className="sidebar" aria-label="Navegação principal">
      <div className="sidebar-logo" title="Feed de Pesquisa">
        <Sparkles size={19} />
      </div>

      <button
        type="button"
        className="sidebar-btn primary"
        title="Adicionar nova coluna"
        onClick={onOpenAddModal}
      >
        <Plus size={19} />
      </button>

      <button
        type="button"
        className="sidebar-btn"
        title="Pesquisa direta nas bases (Ctrl+K)"
        onClick={onOpenSearch}
      >
        <Search size={18} />
      </button>

      <button
        type="button"
        className="sidebar-btn"
        title={savedCount > 0 ? `Artigos salvos (${savedCount})` : 'Artigos salvos'}
        onClick={onOpenSaved}
      >
        <Bookmark size={18} />
        {savedCount > 0 && <span className="sidebar-dot saved" />}
      </button>

      <button
        type="button"
        className="sidebar-btn"
        title="Atualizar todas as colunas agora"
        onClick={onRefreshAll}
        disabled={isRefreshingAll}
      >
        <RefreshCw size={17} className={isRefreshingAll ? 'spin' : ''} />
      </button>

      <div className="sidebar-divider" />

      <div className="sidebar-columns-nav" title="Ir para coluna">
        {columns.map((col, index) => {
          const Icon =
            col.type === 'rss'
              ? Rss
              : col.type === 'journal'
                ? BookOpen
                : col.type === 'semantic'
                  ? Sparkles
                  : Search;
          return (
            <button
              key={col.id}
              type="button"
              className="sidebar-btn"
              title={`${index + 1}. ${col.title}`}
              onClick={() => onScrollToColumn(col.id)}
            >
              <Icon size={16} />
            </button>
          );
        })}
      </div>

      <div className="sidebar-footer">
        <select
          className="refresh-select"
          title="Intervalo de auto-atualização"
          value={autoRefreshMinutes}
          onChange={(e) => onChangeAutoRefresh(Number(e.target.value))}
        >
          <option value={15}>15m</option>
          <option value={30}>30m</option>
          <option value={60}>60m</option>
          <option value={0}>Off</option>
        </select>
      </div>
    </aside>
  );
}
