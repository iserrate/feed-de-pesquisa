import React from 'react';
import { Bookmark, X } from 'lucide-react';
import ArticleCard from './ArticleCard.jsx';

export default function SavedDrawer({
  articles,
  onClose,
  onToggleSave,
  onToggleRead,
  onCopyMarkdown
}) {
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <h2>
            <Bookmark size={16} color="#ffad1f" />
            Artigos Salvos ({articles.length})
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          {articles.length === 0 ? (
            <div className="column-empty">
              Nenhum artigo salvo ainda. Clique em <strong>Salvar</strong> em qualquer card para
              guardar estudos aqui.
            </div>
          ) : (
            articles.map((article) => (
              <ArticleCard
                key={article.id}
                article={article}
                showColumnLabel
                onToggleSave={onToggleSave}
                onToggleRead={onToggleRead}
                onCopyMarkdown={onCopyMarkdown}
              />
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
