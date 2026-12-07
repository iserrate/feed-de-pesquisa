import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ExternalLink,
  RefreshCw,
  Rss,
  Search,
  Sparkles,
  Trash2
} from 'lucide-react';
import ArticleCard from './ArticleCard.jsx';

function formatSubtitle(column) {
  if (column.type === 'rss') return column.config?.url || 'Feed RSS';
  if (column.type === 'semantic') {
    return `Semantic Scholar · Pasta #${column.config?.folderId || ''}`;
  }
  if (column.type === 'journal') {
    return column.config?.issn ? `ISSN ${column.config.issn}` : 'Revista científica';
  }
  return column.config?.query || 'Busca por termos';
}

export default function Column({
  column,
  index,
  totalColumns,
  isRefreshing,
  columnRef,
  onRefresh,
  onDelete,
  onReorder,
  onToggleSave,
  onToggleRead,
  onDismiss,
  onCopyMarkdown,
  onTranslated
}) {
  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'unread' | 'pdf'
  const Icon =
    column.type === 'rss'
      ? Rss
      : column.type === 'journal'
        ? BookOpen
        : column.type === 'semantic'
          ? Sparkles
          : Search;

  const allArticles = column.articles || [];
  const pdfCount = allArticles.filter((a) => Boolean(a.pdf_url)).length;
  const externalLink =
    column.config?.recommendationsUrl ||
    column.config?.folderUrl ||
    column.config?.journalUrl ||
    '';

  const visibleArticles =
    filterMode === 'unread'
      ? allArticles.filter((a) => !a.is_read)
      : filterMode === 'pdf'
        ? allArticles.filter((a) => Boolean(a.pdf_url))
        : allArticles;

  return (
    <section
      className={`column column--${column.type}`}
      ref={columnRef}
      aria-label={`Coluna ${column.title}`}
    >
      <header className="column-header">
        <div className="column-header-top">
          <div className="column-title-wrap">
            <Icon size={15} className="column-type-icon" />
            <h2 className="column-title" title={column.title}>
              {column.title}
            </h2>
          </div>

          <div className="column-actions">
            {externalLink && (
              <a
                className="icon-btn"
                href={externalLink}
                target="_blank"
                rel="noopener noreferrer"
                title="Abrir site oficial / pasta original"
              >
                <ExternalLink size={13} />
              </a>
            )}
            <button
              type="button"
              className="icon-btn"
              title="Mover para a esquerda"
              disabled={index === 0}
              onClick={() => onReorder(column.id, 'left')}
            >
              <ArrowLeft size={14} />
            </button>
            <button
              type="button"
              className="icon-btn"
              title="Mover para a direita"
              disabled={index === totalColumns - 1}
              onClick={() => onReorder(column.id, 'right')}
            >
              <ArrowRight size={14} />
            </button>
            <button
              type="button"
              className="icon-btn"
              title="Atualizar coluna"
              disabled={isRefreshing}
              onClick={() => onRefresh(column.id)}
            >
              <RefreshCw size={14} className={isRefreshing ? 'spin' : ''} />
            </button>
            <button
              type="button"
              className="icon-btn danger"
              title="Excluir coluna"
              onClick={() => onDelete(column)}
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>

        <div className="column-meta-row">
          <span className="column-subtitle" title={formatSubtitle(column)}>
            {formatSubtitle(column)}
          </span>
          <div className="column-filter-tabs">
            <button
              type="button"
              className={`chip-btn ${filterMode === 'all' ? 'active' : ''}`}
              onClick={() => setFilterMode('all')}
            >
              Todos ({allArticles.length})
            </button>
            <button
              type="button"
              className={`chip-btn ${filterMode === 'unread' ? 'active' : ''}`}
              onClick={() => setFilterMode('unread')}
            >
              Novos ({column.unreadCount || 0})
            </button>
            {pdfCount > 0 && (
              <button
                type="button"
                className={`chip-btn pdf-chip ${filterMode === 'pdf' ? 'active' : ''}`}
                onClick={() => setFilterMode('pdf')}
                title="Mostrar apenas artigos com PDF disponível"
              >
                PDF ({pdfCount})
              </button>
            )}
          </div>
        </div>
      </header>

      {column.last_error && (
        <div className="column-error" title={column.last_error}>
          {column.last_error}
        </div>
      )}

      <div className="column-feed">
        {visibleArticles.length === 0 ? (
          <div className="column-empty">
            {isRefreshing
              ? 'Buscando artigos recentes...'
              : filterMode === 'unread'
                ? 'Nenhum artigo não lido nesta coluna.'
                : filterMode === 'pdf'
                  ? 'Nenhum artigo com PDF aberto nesta coluna.'
                  : 'Nenhum artigo carregado ainda. Clique em atualizar.'}
          </div>
        ) : (
          visibleArticles.map((article) => (
            <ArticleCard
              key={article.id}
              article={article}
              onToggleSave={onToggleSave}
              onToggleRead={onToggleRead}
              onDismiss={onDismiss}
              onCopyMarkdown={onCopyMarkdown}
              onTranslated={onTranslated}
            />
          ))
        )}
      </div>
    </section>
  );
}
