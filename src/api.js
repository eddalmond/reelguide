async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getStatus: () => request('/api/status'),
  getHome: (type = 'all') => request(`/api/home?type=${encodeURIComponent(type)}`),
  getTrueCrime: () => request('/api/true-crime'),
  browse: (params = {}) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
    }
    return request(`/api/browse?${sp.toString()}`);
  },
  getGenres: () => request('/api/genres'),
  getPicks: (params = {}) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && v !== '') sp.set(k, String(v));
    }
    return request(`/api/pick?${sp.toString()}`);
  },
  getTitle: (id) => request(`/api/titles/${id}`),
  updateListState: (id, payload) =>
    request(`/api/titles/${id}/list`, { method: 'POST', body: JSON.stringify(payload) }),
  getCategories: () => request('/api/categories'),
  saveCategories: (payload) =>
    request('/api/categories', { method: 'POST', body: JSON.stringify(payload) }),
  refreshCategories: () => request('/api/categories/refresh', { method: 'POST' }),
  getSettings: () => request('/api/settings'),
  saveSettings: (payload) =>
    request('/api/settings', { method: 'POST', body: JSON.stringify(payload) }),
  triggerIptvSync: (refreshCategories = true) =>
    request('/api/sync/iptv', { method: 'POST', body: JSON.stringify({ refreshCategories }) }),
  triggerTmdbSync: (tailLimit = 800) =>
    request('/api/sync/tmdb', { method: 'POST', body: JSON.stringify({ tailLimit }) }),
  triggerIndieSync: () => request('/api/sync/indie', { method: 'POST' }),
  cancelTmdbSync: () => request('/api/sync/tmdb/cancel', { method: 'POST' }),
};
