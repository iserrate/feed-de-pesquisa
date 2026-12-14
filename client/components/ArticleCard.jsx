import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Languages,
  ThumbsDown
} from 'lucide-react';
import { api } from '../api.js';

function formatDate(iso) {
  if (!iso) return '';
  const match = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export default function ArticleCard({
  article,
  onToggleSave,
  onToggleRead,
  onDismiss,
  onCopyMarkdown,
  onTranslated,
  showColumnLabel = false
}) {
  const [expanded, setExpanded] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [localPt, setLocalPt] = useState(article.abstract_pt || '');
  const cardRef = useRef(null);
  const requestedRef = useRef(false);

  useEffect(() => {
    if (article.abstract_pt && article.abstract_pt !== localPt) {
      setLocalPt(article.abstract_pt);
    }
  }, [article.abstract_pt, localPt]);

  // Traduz automaticamente para PT-BR quando o card aparece na tela (com cache em SQLite)
  useEffect(() => {
    if (!article.abstract || localPt || requestedRef.current) return undefined;
    const node = cardRef.current;
    if (!node) return undefined;

    let cancelled = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        if (requestedRef.current) return;
        requestedRef.current = true;
        setTranslating(true);
        const promise = article.id
          ? api.translateArticle(article.id).then((res) => ({
              pt: res?.article?.abstract_pt || '',
              updated: res?.article
            }))
          : api.translateText(article.abstract).then((res) => ({
              pt: res?.translated || '',
              updated: null
            }));

        promise
          .then(({ pt, updated }) => {
            if (cancelled) return;
            if (pt) {
              setLocalPt(pt);
              if (updated) onTranslated?.(updated);
            }
          })
          .catch(() => {
            // mantém o resumo original em caso de falha de rede
          })
          .finally(() => {
            if (!cancelled) setTranslating(false);
          });
      },
      { rootMargin: '140px' }
    );

    observer.observe(node);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [article.id, article.abstract, localPt, onTranslated]);

  const rawAbstract = article.abstract || '';
  const hasTranslation = Boolean(localPt);
  const activeAbstract = hasTranslation && !showOriginal ? localPt : rawAbstract;
  const shouldTruncate = activeAbstract.length > 260;
  const visibleAbstract =
    !shouldTruncate || expanded
      ? activeAbstract
      : `${activeAbstract.slice(0, 260).trim()}…`;

  const cardClasses = [
    'article-card',
    article.is_read ? 'is-read' : '',
    article.is_new ? 'is-new' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <article ref={cardRef} className={cardClasses}>
      <div className="article-top-meta">
        <span className="article-journal" title={article.journal || article.column_title}>
          {showColumnLabel && article.column_title
            ? `${article.column_title} · ${article.journal || ''}`
            : article.journal || 'Periódico'}
        </span>
        <div className="article-badges">
          {Boolean(article.is_new) && <span className="badge-new">NOVO</span>}
          {article.published_at && <span>{formatDate(article.published_at)}</span>}
          {article.source_name && <span className="badge-source">{article.source_name}</span>}
        </div>
      </div>

      <a
        className="article-title"
        href={article.url || article.pdf_url || '#'}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => {
          if (onToggleRead && !article.is_read) onToggleRead(article, true);
        }}
      >
        {article.title}
      </a>

      {article.authors && <div className="article-authors">{article.authors}</div>}

      {rawAbstract && (
        <div className="article-abstract">
          <div>{visibleAbstract}</div>
          <div className="abstract-footer">
            <button
              type="button"
              className="abstract-lang-btn"
              onClick={() => setShowOriginal((v) => !v)}
              disabled={!hasTranslation}
              title={
                hasTranslation
                  ? 'Alternar entre resumo traduzido (PT-BR) e original'
                  : 'Traduzindo resumo para português'
              }
            >
              <Languages size={12} />
              {translating
                ? 'Traduzindo para PT-BR…'
                : hasTranslation
                  ? showOriginal
                    ? 'Ver em PT-BR'
                    : 'PT-BR · Ver original'
                  : 'Original'}
            </button>

            {shouldTruncate && (
              <button
                type="button"
                className="expand-btn"
                onClick={() => setExpanded((v) => !v)}
              >
                {expanded ? 'Recolher' : 'Ler resumo completo'}
              </button>
            )}
          </div>
        </div>
      )}

      <div className="article-actions">
        {article.url && (
          <a
            className="card-action-btn primary"
            href={article.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              if (!article.is_read) onToggleRead(article, true);
            }}
          >
            <ExternalLink size={12} />
            Ler artigo
          </a>
        )}

        {article.pdf_url && (
          <a
            className="card-action-btn pdf"
            href={article.pdf_url}
            target="_blank"
            rel="noopener noreferrer"
            title="Abrir PDF disponível (Acesso Aberto)"
            onClick={() => {
              if (!article.is_read) onToggleRead(article, true);
            }}
          >
            <FileText size={12} />
            PDF
          </a>
        )}

        {onToggleSave && (
          <button
            type="button"
            className={`card-action-btn ${article.is_saved ? 'saved' : ''}`}
            onClick={() => onToggleSave(article)}
            title={article.is_saved ? 'Remover dos salvos' : 'Salvar artigo'}
          >
            <Bookmark size={12} fill={article.is_saved ? 'currentColor' : 'none'} />
            {article.is_saved ? 'Salvo' : 'Salvar'}
          </button>
        )}

        {onToggleRead && (
          <button
            type="button"
            className="card-action-btn icon-only"
            onClick={() => onToggleRead(article, !article.is_read)}
            title={article.is_read ? 'Marcar como não lido' : 'Marcar como lido'}
          >
            <Check size={13} />
          </button>
        )}

        <button
          type="button"
          className="card-action-btn icon-only"
          onClick={() => onCopyMarkdown(article)}
          title="Copiar referência em Markdown para Obsidian"
        >
          <Copy size={12} />
        </button>

        <div className="actions-spacer" />

        {onDismiss && (
          <button
            type="button"
            className="card-action-btn icon-only dismiss"
            onClick={() => onDismiss(article)}
            title="Não relevante (ocultar da coluna)"
          >
            <ThumbsDown size={12} />
          </button>
        )}
      </div>
    </article>
  );
}
