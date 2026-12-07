async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Erro HTTP ${res.status}`);
  }
  return data;
}

// Fila simples (máx. 2 traduções simultâneas) para traduzir os resumos visíveis sem travar
const translateQueue = [];
let activeTranslations = 0;
const inFlightById = new Map();

function pumpTranslateQueue() {
  while (activeTranslations < 2 && translateQueue.length > 0) {
    const job = translateQueue.shift();
    activeTranslations += 1;
    request(`/api/articles/${job.id}/translate`, { method: 'POST' })
      .then((data) => job.resolve(data))
      .catch((err) => job.reject(err))
      .finally(() => {
        activeTranslations -= 1;
        inFlightById.delete(job.id);
        pumpTranslateQueue();
      });
  }
}

function enqueueTranslation(id) {
  if (inFlightById.has(id)) return inFlightById.get(id);
  const promise = new Promise((resolve, reject) => {
    translateQueue.push({ id, resolve, reject });
    pumpTranslateQueue();
  });
  inFlightById.set(id, promise);
  return promise;
}

export const api = {
  getColumns: () => request('/api/columns'),
  createColumn: (payload) =>
    request('/api/columns', { method: 'POST', body: JSON.stringify(payload) }),
  updateColumn: (id, payload) =>
    request(`/api/columns/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteColumn: (id) =>
    request(`/api/columns/${id}`, { method: 'DELETE' }),
  refreshColumn: (id) =>
    request(`/api/columns/${id}/refresh`, { method: 'POST' }),
  refreshAll: () =>
    request('/api/refresh-all', { method: 'POST' }),
  getSavedArticles: () => request('/api/articles/saved'),
  updateArticle: (id, payload) =>
    request(`/api/articles/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  translateArticle: (id) => enqueueTranslation(id),
  searchJournals: (q) =>
    request(`/api/journals/search?q=${encodeURIComponent(q)}`),
  updateSettings: (payload) =>
    request('/api/settings', { method: 'PATCH', body: JSON.stringify(payload) })
};
