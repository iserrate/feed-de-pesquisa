# Feed de Pesquisa (Estilo TweetDeck)

Aplicação web local em colunas estilo **TweetDeck** para acompanhar artigos científicos recém-publicados sem depender de alertas espalhados no e-mail.

> **Versão pública limpa:** inicia sem feeds RSS, revistas ou pastas pessoais pré-cadastradas. Basta clicar em **+ Nova Coluna** para adicionar suas revistas, termos ou pastas do Semantic Scholar.

---

## Principais Recursos
- **Layout em colunas lado a lado (dark mode editorial):** tipografia *Plus Jakarta Sans* + *Inter*, colunas independentes com faixa de cor por tipo de fonte e barra lateral limpa.
- **Pesquisa Direta nas Bases (`Pesquisar` ou `Ctrl+K`):** pesquise qualquer assunto sob demanda direto em **OpenAlex**, **Crossref**, **PubMed**, **DOAJ**, **PsyArXiv** e **arXiv**, com expansão opcional automática para inglês, resultados deduplicados e ordenados **do mais recente para o mais antigo**, filtro de PDF e botão **Fixar coluna**.
- **4 tipos de coluna (`+ Nova Coluna`):**
  1. **Assunto / Termos:** busca artigos recentes no **OpenAlex**, **Crossref**, **PubMed**, **DOAJ**, **PsyArXiv** e **arXiv**.
  2. **Revista Científica:** busca revistas pelo nome (autocomplete OpenAlex) e monitora publicações via **ISSN** (funciona mesmo quando o site da editora bloqueia RSS).
  3. **Semantic Scholar:** cole o link de uma pasta compartilhada do Semantic Scholar para receber recomendações personalizadas automaticamente.
  4. **Link RSS / Atom:** cole o link direto do feed RSS/Atom de qualquer periódico ou site acadêmico.
- **Tradução automática para PT-BR com cache local:** traduz os resumos visíveis automaticamente para português, salva em cache no SQLite e permite alternar entre **PT-BR** e **Original**.
- **Botão direto de PDF:** exibe o botão verde **`PDF`** ao lado de **`Ler artigo`** sempre que houver versão Open Access disponível, além de filtro **`PDF (N)`** por coluna.
- **Auto-atualização na aba aberta:** intervalo configurável (`15m`, `30m`, `60m` ou manual) com atualização em lotes para evitar rate-limit.
- **Ações rápidas por artigo:** *Ler artigo*, *PDF*, *Salvar*, *Marcar como lido*, *Copiar Markdown* (pronto para colar no Obsidian) e *Não relevante* (oculta permanentemente).
- **Zero Docker e zero banco externo:** roda direto no **Node.js 24+** usando `node:sqlite` nativo.

---

## Requisitos
- **Node.js 24+** (inclui `node:sqlite` nativo)

## Instalação e Uso
```bash
git clone https://github.com/iserrate/feed-de-pesquisa.git
cd feed-de-pesquisa
npm install
npm run build
npm start
```
Abra no navegador: **`http://localhost:3456`**

No Windows, você também pode iniciar com um duplo clique em **`Iniciar Feed de Pesquisa.bat`**.

---

## Scripts Disponíveis
- `npm test` — executa todos os testes automatizados (banco SQLite, conectores e API REST).
- `npm run build` — gera o build de produção do frontend em `dist/`.
- `npm start` — inicia o servidor local na porta `3456`.
- `npm run dev` — inicia o backend em modo watch (`node --watch`).
- `npm run dev:client` — inicia o Vite dev server com proxy para `/api`.

## Estrutura do Projeto
```text
├── client/                  # Frontend React + Vite (estilo TweetDeck)
│   ├── components/          # Sidebar, Column, ArticleCard, AddColumnModal, SavedDrawer, SearchDrawer
│   ├── api.js               # Cliente HTTP + fila de tradução
│   ├── App.jsx              # Estado principal e auto-refresh
│   └── styles.css           # Tema escuro editorial
├── server/                  # Backend Node.js 24 + Express + node:sqlite
│   ├── connectors/          # OpenAlex, Crossref, PubMed, DOAJ, PsyArXiv, arXiv, RSS/Atom, Semantic Scholar
│   ├── app.js               # Rotas REST + servir build estático
│   ├── db.js                # Schema SQLite e persistência
│   ├── translate.js         # Tradução PT-BR com chunking
│   └── index.js             # Entrypoint HTTP (porta 3456)
├── tests/                   # Testes automatizados com node:test
└── Iniciar Feed de Pesquisa.bat
```
