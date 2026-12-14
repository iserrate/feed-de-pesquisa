import React, { useState } from 'react';
import { BookOpen, Rss, Search, Sparkles, X } from 'lucide-react';
import { api } from '../api.js';

const TOPIC_SOURCE_OPTIONS = [
  { id: 'openalex', label: 'OpenAlex' },
  { id: 'crossref', label: 'Crossref' },
  { id: 'pubmed', label: 'PubMed' },
  { id: 'doaj', label: 'DOAJ' },
  { id: 'psyarxiv', label: 'PsyArXiv' },
  { id: 'arxiv', label: 'arXiv' }
];

export default function AddColumnModal({ onClose, onCreated }) {
  const [tab, setTab] = useState('topic'); // 'topic' | 'journal' | 'rss' | 'semantic'
  const [title, setTitle] = useState('');
  const [query, setQuery] = useState('');
  const [sources, setSources] = useState({
    openalex: true,
    crossref: true,
    pubmed: true,
    doaj: true,
    psyarxiv: true,
    arxiv: false
  });

  const [journalSearch, setJournalSearch] = useState('');
  const [journalResults, setJournalResults] = useState([]);
  const [searchingJournals, setSearchingJournals] = useState(false);
  const [selectedJournal, setSelectedJournal] = useState(null);
  const [manualIssn, setManualIssn] = useState('');

  const [rssUrl, setRssUrl] = useState('');
  const [semanticUrl, setSemanticUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSearchJournals() {
    if (!journalSearch.trim()) return;
    setSearchingJournals(true);
    setError('');
    try {
      const data = await api.searchJournals(journalSearch.trim());
      setJournalResults(data.journals || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setSearchingJournals(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    let payload;
    if (tab === 'topic') {
      const cleanQuery = query.trim();
      if (!cleanQuery) {
        setError('Informe os termos ou assunto da pesquisa.');
        return;
      }
      const enabledSources = Object.entries(sources)
        .filter(([, v]) => v)
        .map(([k]) => k);
      payload = {
        title: title.trim() || cleanQuery,
        type: 'topic',
        config: {
          query: cleanQuery,
          sources: enabledSources.length > 0 ? enabledSources : ['openalex']
        }
      };
    } else if (tab === 'journal') {
      const issn = (selectedJournal?.issn || manualIssn).trim();
      const jName = title.trim() || selectedJournal?.name || journalSearch.trim();
      if (!issn) {
        setError('Selecione uma revista da busca ou informe o ISSN.');
        return;
      }
      payload = {
        title: jName || `Revista ${issn}`,
        type: 'journal',
        config: {
          journalName: jName,
          issn,
          rssUrl: rssUrl.trim() || undefined
        }
      };
    } else if (tab === 'semantic') {
      const cleanSem = semanticUrl.trim();
      const match = cleanSem.match(/(?:folder\/|folderIds=)(\d+)/i);
      const folderId = /^\d+$/.test(cleanSem) ? cleanSem : match?.[1] || '';
      if (!folderId) {
        setError('Cole um link válido de pasta compartilhada do Semantic Scholar ou o ID numérico.');
        return;
      }
      payload = {
        title: title.trim() || `Semantic Scholar #${folderId}`,
        type: 'semantic',
        config: {
          folderId,
          folderUrl: `https://www.semanticscholar.org/shared/library/folder/${folderId}`,
          recommendationsUrl: `https://www.semanticscholar.org/me/recommendations?folderIds=${folderId}`
        }
      };
    } else {
      const cleanUrl = rssUrl.trim();
      if (!cleanUrl) {
        setError('Cole o link do feed RSS/Atom da revista.');
        return;
      }
      payload = {
        title: title.trim() || 'Feed RSS',
        type: 'rss',
        config: { url: cleanUrl }
      };
    }

    setSubmitting(true);
    try {
      const created = await api.createColumn(payload);
      onCreated(created);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Adicionar Nova Coluna</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar">
            <X size={18} />
          </button>
        </div>

        <div className="modal-tabs">
          <button
            type="button"
            className={`modal-tab ${tab === 'topic' ? 'active' : ''}`}
            onClick={() => setTab('topic')}
          >
            <Search size={13} /> Assunto
          </button>
          <button
            type="button"
            className={`modal-tab ${tab === 'journal' ? 'active' : ''}`}
            onClick={() => setTab('journal')}
          >
            <BookOpen size={13} /> Revista
          </button>
          <button
            type="button"
            className={`modal-tab ${tab === 'semantic' ? 'active' : ''}`}
            onClick={() => setTab('semantic')}
          >
            <Sparkles size={13} /> Semantic
          </button>
          <button
            type="button"
            className={`modal-tab ${tab === 'rss' ? 'active' : ''}`}
            onClick={() => setTab('rss')}
          >
            <Rss size={13} /> RSS
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {tab === 'topic' && (
              <>
                <label className="field-label">
                  Nome da coluna
                  <input
                    className="field-input"
                    placeholder="Ex.: Psicoterapia Baseada em Evidências"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>

                <label className="field-label">
                  Termos de busca (inglês ou português)
                  <input
                    className="field-input"
                    placeholder="Ex.: cognitive behavioral therapy outcomes"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    autoFocus
                  />
                </label>

                <div className="field-label">
                  <span>Fontes acadêmicas</span>
                  <div className="checkbox-row">
                    {TOPIC_SOURCE_OPTIONS.map((src) => (
                      <label key={src.id} className="checkbox-item">
                        <input
                          type="checkbox"
                          checked={sources[src.id]}
                          onChange={(e) =>
                            setSources((prev) => ({ ...prev, [src.id]: e.target.checked }))
                          }
                        />
                        {src.label}
                      </label>
                    ))}
                  </div>
                </div>
              </>
            )}

            {tab === 'journal' && (
              <>
                <div className="field-label">
                  <span>Buscar revista pelo nome (OpenAlex)</span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      className="field-input"
                      placeholder="Ex.: Nature, Psychological Science, Lancet..."
                      value={journalSearch}
                      onChange={(e) => setJournalSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSearchJournals();
                        }
                      }}
                      autoFocus
                    />
                    <button
                      type="button"
                      className="btn"
                      onClick={handleSearchJournals}
                      disabled={searchingJournals}
                    >
                      {searchingJournals ? '...' : 'Buscar'}
                    </button>
                  </div>
                </div>

                {journalResults.length > 0 && (
                  <div className="journal-results">
                    {journalResults.map((j) => (
                      <button
                        key={j.id}
                        type="button"
                        className={`journal-option ${
                          selectedJournal?.id === j.id ? 'selected' : ''
                        }`}
                        onClick={() => {
                          setSelectedJournal(j);
                          setManualIssn(j.issn);
                          if (!title.trim()) setTitle(j.name);
                        }}
                      >
                        <strong>{j.name}</strong>
                        <span className="journal-option-meta">
                          ISSN: {j.issn} {j.publisher ? `· ${j.publisher}` : ''}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <label className="field-label">
                  Nome da coluna
                  <input
                    className="field-input"
                    placeholder="Ex.: Psychological Science"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>

                <label className="field-label">
                  ISSN da revista
                  <input
                    className="field-input"
                    placeholder="Ex.: 0956-7976"
                    value={manualIssn}
                    onChange={(e) => setManualIssn(e.target.value)}
                  />
                </label>
              </>
            )}

            {tab === 'semantic' && (
              <>
                <label className="field-label">
                  Nome da coluna
                  <input
                    className="field-input"
                    placeholder="Ex.: Meu Feed de Recomendações"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>

                <label className="field-label">
                  Link da pasta compartilhada do Semantic Scholar (ou ID)
                  <input
                    className="field-input"
                    placeholder="https://www.semanticscholar.org/shared/library/folder/SEU_ID"
                    value={semanticUrl}
                    onChange={(e) => setSemanticUrl(e.target.value)}
                    autoFocus
                  />
                </label>
              </>
            )}

            {tab === 'rss' && (
              <>
                <label className="field-label">
                  Nome da coluna
                  <input
                    className="field-input"
                    placeholder="Ex.: Revista Científica (RSS)"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>

                <label className="field-label">
                  URL do Feed RSS / Atom
                  <input
                    className="field-input"
                    placeholder="https://revista.exemplo.org/feed/rss"
                    value={rssUrl}
                    onChange={(e) => setRssUrl(e.target.value)}
                    autoFocus
                  />
                </label>
              </>
            )}

            {error && (
              <div className="column-error" style={{ borderRadius: 6 }}>
                {error}
              </div>
            )}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn primary" disabled={submitting}>
              {submitting ? 'Adicionando e buscando...' : 'Adicionar Coluna'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
