(() => {
  const API_BASE = 'https://dtopv6f09d4t7.cloudfront.net';
  const listeners = new Set();
  let latestStats = null;

  async function sha256Hex(text) {
    const data = new TextEncoder().encode(text);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = new Uint8Array(hashBuffer);
    let hex = '';
    for (let i = 0; i < hashArray.length; i += 1) {
      hex += hashArray[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  async function apiGet(path) {
    const res = await fetch(`${API_BASE}${path}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function apiPost(path, payload = {}) {
    const body = JSON.stringify(payload);
    const contentHash = await sha256Hex(body);
    const res = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-amz-content-sha256': contentHash
      },
      body
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  function emitStats(stats) {
    latestStats = stats;
    listeners.forEach((cb) => {
      try {
        cb(stats);
      } catch {
        // Ignore listener errors
      }
    });
  }

  window.SITE_API = {
    baseUrl: API_BASE,
    getLatestStats() {
      return latestStats;
    },
    onStats(cb) {
      listeners.add(cb);
      if (latestStats) cb(latestStats);
      return () => listeners.delete(cb);
    },
    async getStats() {
      const data = await apiGet('/api/stats');
      emitStats(data);
      return data;
    },
    async recordVisit() {
      const data = await apiPost('/api/visit', {});
      if (latestStats) {
        emitStats({ ...latestStats, pv: data.pv, uv: data.uv, pokes: data.pokes, viewer: data.viewer });
      }
      return data;
    },
    async sendPoke() {
      const data = await apiPost('/api/poke', {});
      if (latestStats) {
        const recent = [
          {
            type: 'poke',
            label: '打了个招呼',
            city: data.viewer?.city || '',
            country: data.viewer?.country || '',
            createdAt: new Date().toISOString()
          },
          ...(latestStats.recent || []).slice(0, 7)
        ];
        emitStats({ ...latestStats, pokes: data.pokes, recent });
      }
      return data;
    },
    async recordPlay({ countKey, title, artist }) {
      const data = await apiPost('/api/music/play', { countKey, title, artist });
      if (latestStats) {
        const songs = { ...(latestStats.songs || {}) };
        songs[countKey] = {
          ...(songs[countKey] || {}),
          plays: data.plays,
          likes: data.likes,
          title,
          artist
        };
        emitStats({ ...latestStats, songs });
      }
      return data;
    },
    async toggleLike({ countKey, title, artist, action }) {
      const data = await apiPost('/api/music/like', { countKey, title, artist, action });
      if (latestStats) {
        const songs = { ...(latestStats.songs || {}) };
        songs[countKey] = {
          ...(songs[countKey] || {}),
          plays: data.plays,
          likes: data.likes,
          title,
          artist
        };
        emitStats({ ...latestStats, songs });
      }
      return data;
    },
    async requestSong({ title, artist, note }) {
      const data = await apiPost('/api/music/request', { title, artist, note });
      if (latestStats && data.request) {
        const requests = [data.request, ...(latestStats.requests || []).slice(0, 9)];
        const recent = [
          {
            type: 'request',
            label: artist ? `${title} - ${artist}` : title,
            city: data.request.city || '',
            country: data.request.country || '',
            createdAt: data.request.createdAt
          },
          ...(latestStats.recent || []).slice(0, 7)
        ];
        emitStats({ ...latestStats, requests, recent });
      }
      return data;
    },
    getGitHub() {
      return apiGet('/api/github');
    }
  };
})();
