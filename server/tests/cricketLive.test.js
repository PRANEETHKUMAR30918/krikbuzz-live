import test from 'node:test';
import assert from 'node:assert/strict';
import { createCricketLiveService, normalizeSportScoreResponse } from '../src/cricketLive.js';
const fixture = { data: [{
  id: 123, home: 'India', away: 'Australia', home_score_text: '182/4', away_score_text: '120/6',
  status: 'live', competition: 'International T20', venue: 'Ahmedabad',
  cricket: { home: { runs: 182, wickets: 4, overs: '18.2' }, away: { runs: 120, wickets: 6, overs: '14.1' } },
}] };
test('normalizes SportScore live cricket fixtures', () => {
  const [match] = normalizeSportScoreResponse(fixture);
  assert.equal(match.id, '123');
  assert.equal(match.home.name, 'India');
  assert.equal(match.home.scoreText, '182/4');
  assert.equal(match.home.overs, '18.2');
  assert.equal(match.status, 'live');
  assert.equal(match.away.name, 'Australia');
});
test('rejects unknown provider payload shapes', () => {
  assert.throws(() => normalizeSportScoreResponse({ unexpected: true }), /unrecognized/);
});
test('caches provider responses and serves stale data when refresh fails', async () => {
  let now = 1000;
  let calls = 0;
  const service = createCricketLiveService({
    cricketLiveEnabled: true, sportScoreBaseUrl: 'https://sportscore.com',
    sportScoreCacheMs: 30000, sportScoreTimeoutMs: 1000, nodeEnv: 'test',
  }, {
    now: () => now,
    fetchImpl: async () => {
      calls += 1;
      if (calls > 1) throw new Error('network down');
      return { ok: true, json: async () => fixture };
    },
  });
  const first = await service.getLiveScores();
  assert.equal(first.matches.length, 1);
  assert.equal(first.stale, false);
  const cached = await service.getLiveScores();
  assert.equal(calls, 1);
  assert.equal(cached.updatedAt, first.updatedAt);
  now += 31000;
  const stale = await service.getLiveScores();
  assert.equal(calls, 2);
  assert.equal(stale.stale, true);
  assert.equal(stale.matches[0].home.scoreText, '182/4');
});
test('can disable external feed without making a network request', async () => {
  const service = createCricketLiveService({ cricketLiveEnabled: false });
  const response = await service.getLiveScores();
  assert.equal(response.enabled, false);
  assert.deepEqual(response.matches, []);
});
