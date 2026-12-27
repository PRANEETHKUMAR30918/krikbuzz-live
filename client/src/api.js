const TOKEN_KEY = 'krikbuzz_token';
const USER_KEY = 'krikbuzz_user';
const CACHE_PREFIX = 'krikbuzz_offline_';

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredAuth(token, user) {
  try {
    if (token && user) {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function cacheOfflineData(key, value) {
  try {
    localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    // ignore
  }
}

export function loadOfflineData(key) {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${key}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function request(path, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const activeToken = token !== undefined ? token : getStoredToken();
  if (activeToken) {
    headers.Authorization = `Bearer ${activeToken}`;
  }

  const res = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  health: () => request('/api/health'),
  getExternalLiveScores: () => request('/api/cricket/live'),
  getOperations: () => request('/api/admin/operations'),
  getMatchIntegrity: (id) => request(`/api/admin/matches/${encodeURIComponent(id)}/integrity`),
  getMatchScoreAudit: (id) => request(`/api/admin/matches/${encodeURIComponent(id)}/score-audit`),
  signup: (payload) => request('/api/auth/signup', { method: 'POST', body: payload }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: payload }),
  demoLogin: () => request('/api/auth/demo-login', { method: 'POST' }),
  me: () => request('/api/auth/me'),
  listTournaments: () => request('/api/tournaments'),
  createTournament: (payload) => request('/api/tournaments', { method: 'POST', body: payload }),
  updateTournamentStatus: (id, status) => request(`/api/tournaments/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { status } }),
  listFixtures: (id) => request(`/api/tournaments/${encodeURIComponent(id)}/fixtures`),
  getTournamentStandings: (id) => request(`/api/tournaments/${encodeURIComponent(id)}/standings`),
  createFixture: (id, payload) => request(`/api/tournaments/${encodeURIComponent(id)}/fixtures`, { method: 'POST', body: payload }),
  updateFixtureStatus: (id, status) => request(`/api/fixtures/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: { status } }),
  linkFixtureMatch: (id, matchId) => request(`/api/fixtures/${encodeURIComponent(id)}/match`, { method: 'PATCH', body: { matchId: matchId || null } }),
  listMatches: () => request('/api/matches'),
  getMatch: (id) => request(`/api/matches/${encodeURIComponent(id)}`),
  getIntelligence: (id) => request(`/api/matches/${encodeURIComponent(id)}/intelligence`),
  getMoments: (id) => request(`/api/matches/${encodeURIComponent(id)}/moments`),
  getAnalytics: (id) => request(`/api/matches/${encodeURIComponent(id)}/analytics`),
  getPlayerStats: (name) => request(`/api/players/${encodeURIComponent(name)}/stats`),
  getSnapshots: (id) => request(`/api/matches/${encodeURIComponent(id)}/snapshots`),
  getMatchBootstrap: (id, recent = null) => request(`/api/matches/${encodeURIComponent(id)}/bootstrap${recent == null ? '' : `?recent=${encodeURIComponent(recent)}`}`),
  getBallsBefore: (id, before, limit = 120) => {
    if (!Number.isSafeInteger(before) || before < 1) throw new RangeError('before must be a positive safe integer');
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 5000) throw new RangeError('limit must be between 1 and 5000');
    const query = new URLSearchParams({ before: String(before), limit: String(limit) });
    return request(`/api/matches/${encodeURIComponent(id)}/balls?${query.toString()}`);
  },
  getBallsSince: (id, since = 0) => {
    if (!Number.isSafeInteger(since) || since < 0) {
      throw new RangeError('since must be a non-negative safe integer');
    }
    const query = new URLSearchParams({ since: String(since) });
    return request(`/api/matches/${encodeURIComponent(id)}/balls?${query.toString()}`);
  },
  getLeaderboard: (id) => request(`/api/matches/${encodeURIComponent(id)}/leaderboard`),
  getMyPredictions: (id) => request(`/api/matches/${encodeURIComponent(id)}/predictions/me`),
  submitPrediction: (id, payload) =>
    request(`/api/matches/${encodeURIComponent(id)}/predictions`, {
      method: 'POST',
      body: payload,
    }),
  getFantasyTeam: (id) => request(`/api/matches/${encodeURIComponent(id)}/fantasy-team`),
  saveFantasyTeam: (id, payload) => request(`/api/matches/${encodeURIComponent(id)}/fantasy-team`, { method: 'PUT', body: payload }),
  deleteFantasyTeam: (id) => request(`/api/matches/${encodeURIComponent(id)}/fantasy-team`, { method: 'DELETE' }),
  getPoll: (id) => request(`/api/matches/${encodeURIComponent(id)}/poll`),
  getPolls: (id) => request(`/api/matches/${encodeURIComponent(id)}/polls`),
  getPollLeaderboard: (id) => request(`/api/matches/${encodeURIComponent(id)}/poll-leaderboard`),
  settlePoll: (pollId, correctOptionIndex) => request(`/api/admin/polls/${encodeURIComponent(pollId)}/settle`, { method: 'POST', body: { correctOptionIndex } }),
  votePollById: (pollId, optionIndex) => request(`/api/polls/${encodeURIComponent(pollId)}/vote`, { method: 'POST', body: { optionIndex } }),
  votePoll: (id, optionIndex) => request(`/api/matches/${encodeURIComponent(id)}/poll/vote`, { method: 'POST', body: { optionIndex } }),
  getChat: (id) => request(`/api/matches/${encodeURIComponent(id)}/chat`),
  sendChat: (id, text) =>
    request(`/api/matches/${encodeURIComponent(id)}/chat`, {
      method: 'POST',
      body: { text },
    }),
  getPushPublicKey: () => request('/api/push/public-key'),
  subscribePush: (matchId, subscription) => request('/api/push/subscribe', {
    method: 'POST',
    body: { matchId, subscription },
  }),
  unsubscribePush: (endpoint) => request('/api/push/subscribe', {
    method: 'DELETE',
    body: { endpoint },
  }),
  askMatch: (id, question) =>
    request(`/api/matches/${encodeURIComponent(id)}/ask`, {
      method: 'POST',
      body: { question },
    }),
  getDeliveryCorrections: (matchId, cycle) => request(`/api/admin/matches/${encodeURIComponent(matchId)}/corrections${cycle == null ? '' : `?cycle=${encodeURIComponent(cycle)}`}`),
  getCorrectionAnalytics: (matchId) => request(`/api/admin/matches/${encodeURIComponent(matchId)}/correction-analytics`),
  correctDelivery: (matchId, ballId, payload) => request(`/api/admin/matches/${encodeURIComponent(matchId)}/deliveries/${encodeURIComponent(ballId)}/correct`, { method: 'POST', body: payload }),
  simulate: (id, payload = {}) =>
    request(`/api/matches/${encodeURIComponent(id)}/simulate`, {
      method: 'POST',
      body: payload,
    }),
};
