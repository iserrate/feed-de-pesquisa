import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarArrowDown, Loader2, Pin, Search, X } from 'lucide-react';
import { api } from '../api.js';
import ArticleCard from './ArticleCard.jsx';

const AVAILABLE_SOURCES = [
  { id: 'openalex', label: 'OpenAlex' },
  { id: 'crossref', label: 'Crossref' },
  { id: 'pubmed', label: 'PubMed' },
  { id: 'doaj', label: 'DOAJ' },
  { id: 'psyarxiv', label: 'PsyArXiv' },
  { id: 'arxiv', label: 'arXiv' }
];

export default function SearchDrawer({ onClose, onCopyMarkdown, onPinAsColumn }) {
  const [query, setQuery] = useState('');
  const [sources, setSources] = useState(['openalex', 'crossref', 'pubmed', 'doaj', 'psyarxiv', 'arxiv']);
  const [translateQuery, setTranslateQuery] = useState(true);
  const [loading, setLoading] = useState(false);
  const [pinning, setPinning] = useState(false);
  const [error, setError] = useState('');
  const [warnings, setWarnings] = useState([]);
  const [result, setResult] = useState(null);
  const [onlyPdf, setOnlyPdf] = useState(false);

  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  function toggleSource(id) {
    setSources((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((s) => s !== id) : prev;
      }
      return [...prev, id];
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const cleaned = query.trim();
    if (!cleaned) {
      setError('Digite um assunto ou termo para buscar.');
      return;
    }

    setLoading(true);
    setError('');
    setWarnings([]);
    setOnlyPdf(false);

    try {
      const data = await api.searchArticles({
        q: cleaned,
        sources,
        translateQuery,
        limit: 20
      });
      setResult(data);
      setWarnings(data.errors || []);
    } catch (err) {
      setError(err.message || 'Erro ao pesquisar nas bases de dados.');
    } finally {
      setLoading(false);
    }
  }

  async function handlePinColumn() {
    if (!result?.query || pinning) return;
    setPinning(true);
    try {
      const queryToSave = result.translatedQuery
        ? `${result.query} OR ${result.translatedQuery}`
        : result.query;
      const created = await api.createColumn({
        title: result.query,
        type: 'topic',
        config: {
          query: queryToSave,
          sources: result.sources || sources
        }
      });
      onPinAsColumn?.(created);
      onClose();
    } catch (err) {
      setError(err.message || 'Não foi possível criar a coluna.');
    } finally {
      setPinning(false);
    }
  }

  const visibleItems = useMemo(() => {
    const items = result?.items || [];
    if (!onlyPdf) return items;
    return items.filter((item) => Boolean(item.pdf_url));
  }, [result, onlyPdf]);

  const pdfCount = useMemo(
    () => (result?.items || []).filter((item) => Boolean(item.pdf_url)).length,
    [result]
  );

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer-panel search-drawer-panel" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <h2>
            <Search size={16} color="#38bdf8" />
            Pesquisa Direta nas Bases
          </h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>

        <form className="search-form-box" onSubmit={handleSubmit}>
          <div className="search-input-row">
            <input
              ref={inputRef}
              type="text"
              className="field-input"
              placeholder='Ex.: luto no final de ano, ACT grief, luto antecipatório...'
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button type="submit" className="btn primary" disabled={loading}>
              {loading ? <Loader2 size={15} className="spin" /> : <Search size={15} />}
              {loading ? 'Buscando...' : 'Buscar'}
            </button>
          </div>

          <div className="search-options-row">
            <div className="checkbox-row">
              {AVAILABLE_SOURCES.map((src) => (
                <label key={src.id} className="checkbox-item">
                  <input
                    type="checkbox"
                    checked={sources.includes(src.id)}
                    onChange={() => toggleSource(src.id)}
                  />
                  {src.label}
                </label>
              ))}
            </div>

            <label
              className="checkbox-item search-translate-toggle"
              title="Traduz o termo para inglês e busca nos dois idiomas para encontrar mais artigos recentes"
            >
              <input
                type="checkbox"
                checked={translateQuery}
                onChange={(e) => setTranslateQuery(e.target.checked)}
              />
              Expandir busca em inglês
            </label>
          </div>

          {error && <div className="column-error search-inline-error">{error}</div>}
          {warnings.length > 0 && (
            <div className="search-warning">
              Algumas bases retornaram aviso: {warnings.join(' · ')}
            </div>
          )}
        </form>

        {result && (
          <div className="search-meta-bar">
            <div className="search-meta-info">
              <span className="search-sort-tag">
                <CalendarArrowDown size={13} />
                Mais recentes primeiro ({result.total})
              </span>
              {result.translatedQuery && (
                <span className="search-translated-hint" title="Termo expandido automaticamente">
                  + “{result.translatedQuery}”
                </span>
              )}
            </div>

            <div className="search-meta-actions">
              <button
                type="button"
                className={`chip-btn ${!onlyPdf ? 'active' : ''}`}
                onClick={() => setOnlyPdf(false)}
              >
                Todos
              </button>
              <button
                type="button"
                className={`chip-btn pdf-chip ${onlyPdf ? 'active' : ''}`}
                onClick={() => setOnlyPdf(true)}
              >
                PDF ({pdfCount})
              </button>
              <button
                type="button"
                className="pin-column-btn"
                onClick={handlePinColumn}
                disabled={pinning}
                title="Transformar esta busca em uma coluna fixa no Feed"
              >
                <Pin size={12} />
                {pinning ? 'Fixando...' : 'Fixar coluna'}
              </button>
            </div>
          </div>
        )}

        <div className="drawer-body">
          {loading ? (
            <div className="search-loading">
              <Loader2 size={24} className="spin" />
              <span>Consultando bases acadêmicas e ordenando por data...</span>
            </div>
          ) : !result ? (
            <div className="column-empty">
              Digite um tema acima (ex.: <strong>luto no final de ano</strong>) para buscar artigos
              direto nas bases acadêmicas, exibidos do <strong>mais recente para o mais antigo</strong>.
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="column-empty">
              {onlyPdf
                ? 'Nenhum artigo com PDF aberto neste resultado. Clique em "Todos" para ver todos os estudos.'
                : 'Nenhum artigo encontrado para este termo. Tente palavras-chave mais curtas ou ative a expansão em inglês.'}
            </div>
          ) : (
            visibleItems.map((article) => (
              <ArticleCard
                key={article.external_key || article.url || article.title}
                article={article}
                onCopyMarkdown={onCopyMarkdown}
              />
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
