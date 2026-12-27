const SOURCE_URL = 'https://sportscore.com/developers/cricket-api/';
const LIVE_PATH = '/api/v1/cricket/live/';
function asText(value) {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object') return String(value.name || value.short_name || value.title || '').trim();
  return '';
}
function scoreText(score, innings) {
  if (typeof score === 'string' && score.trim()) return score.trim();
  const runs = Number.isFinite(Number(innings?.runs)) ? Number(innings.runs) : null;
  const wickets = Number.isFinite(Number(innings?.wickets)) ? Number(innings.wickets) : null;
  if (runs === null) return '';
  return wickets === null ? String(runs) : String(runs) + '/' + String(wickets);
}
function collectMatches(payload) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return null;
  for (const key of ['matches', 'fixtures', 'results', 'items', 'live']) if (Array.isArray(payload[key])) return payload[key];
  if (Array.isArray(payload.data)) return payload.data;
  if (payload.data && typeof payload.data === 'object') {
    const nested = collectMatches(payload.data);
    if (nested) return nested;
  }
  if (payload.match && typeof payload.match === 'object') return [payload.match];
  if (payload.home && payload.away) return [payload];
  return null;
}
export function normalizeSportScoreMatch(input) {
  const match = input?.match && typeof input.match === 'object' ? input.match : input;
  if (!match || typeof match !== 'object') return null;
  const cricket = match.cricket || {};
  const homeRaw = match.home ?? match.home_team ?? match.homeTeam;
  const awayRaw = match.away ?? match.away_team ?? match.awayTeam;
  const homeInnings = cricket.home || match.home_innings?.at?.(-1) || {};
  const awayInnings = cricket.away || match.away_innings?.at?.(-1) || {};
  const homeName = asText(homeRaw);
  const awayName = asText(awayRaw);
  if (!homeName || !awayName) return null;
  const rawStatus = String(match.status || match.state || 'live').toLowerCase();
  const completed = /complete|finished|result|ended|abandoned/.test(rawStatus);
  const upcoming = /scheduled|upcoming|not started|fixture/.test(rawStatus);
  const time = match.time || match.start_time || match.startTime || null;
  const id = String(match.id || match.fixture_id || match.match_id || match.slug || [homeName, awayName, time || 'live'].join('-')).toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  return {
    id, title: homeName + ' vs ' + awayName,
    competition: asText(match.competition || match.series || match.tournament),
    venue: asText(match.venue),
    status: completed ? 'completed' : upcoming ? 'upcoming' : 'live',
    statusLabel: completed ? 'Result' : upcoming ? 'Upcoming' : 'Live',
    startTime: time,
    home: {
      name: homeName,
      scoreText: scoreText(match.home_score_text || match.home_score, homeInnings),
      runs: Number.isFinite(Number(homeInnings.runs)) ? Number(homeInnings.runs) : null,
      wickets: Number.isFinite(Number(homeInnings.wickets)) ? Number(homeInnings.wickets) : null,
      overs: String(homeInnings.overs || ''),
    },
    away: {
      name: awayName,
      scoreText: scoreText(match.away_score_text || match.away_score, awayInnings),
      runs: Number.isFinite(Number(awayInnings.runs)) ? Number(awayInnings.runs) : null,
      wickets: Number.isFinite(Number(awayInnings.wickets)) ? Number(awayInnings.wickets) : null,
      overs: String(awayInnings.overs || ''),
    },
    resultText: String(match.result_text || match.resultText || ''),
  };
}
export function normalizeSportScoreResponse(payload) {
  const rows = collectMatches(payload);
  if (!rows) throw new Error('SportScore returned an unrecognized live-score response');
  return rows.map(normalizeSportScoreMatch).filter(Boolean);
}
export function createCricketLiveService(config, { fetchImpl = globalThis.fetch, now = () => Date.now() } = {}) {
  let cached = null;
  async function getLiveScores({ force = false } = {}) {
    if (config.cricketLiveEnabled === false) return {
      provider: 'SportScore', sourceUrl: SOURCE_URL, attribution: 'Powered by SportScore',
      enabled: false, matches: [], stale: false, updatedAt: null,
    };
    const currentTime = now();
    if (!force && cached && currentTime - cached.fetchedAt < config.sportScoreCacheMs) return cached.response;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), config.sportScoreTimeoutMs);
    timeout.unref?.();
    try {
      const base = new URL(config.sportScoreBaseUrl || 'https://sportscore.com');
      if (base.protocol !== 'https:' && config.nodeEnv === 'production') throw new Error('SportScore API must use HTTPS in production');
      const response = await fetchImpl(new URL(LIVE_PATH, base), {
        method: 'GET',
        headers: { Accept: 'application/json', 'User-Agent': 'KrikbuzzLive/1.0 (+https://github.com/PRANEETHKUMAR30918/krikbuzz-live)' },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('SportScore returned HTTP ' + response.status);
      const matches = normalizeSportScoreResponse(await response.json());
      const responseBody = {
        provider: 'SportScore', sourceUrl: SOURCE_URL, attribution: 'Powered by SportScore',
        enabled: true, matches, stale: false, updatedAt: new Date(now()).toISOString(),
        refreshIntervalSeconds: 60,
        limitations: 'The free feed does not guarantee complete ball-by-ball deliveries or uptime.',
      };
      cached = { fetchedAt: now(), response: responseBody };
      return responseBody;
    } catch (error) {
      if (cached) return { ...cached.response, stale: true, warning: 'Provider refresh failed; showing the last successful response.' };
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
  return {
    getLiveScores,
    getStatus: () => ({ enabled: config.cricketLiveEnabled !== false, provider: 'SportScore', cached: Boolean(cached), updatedAt: cached?.response.updatedAt || null }),
  };
}
