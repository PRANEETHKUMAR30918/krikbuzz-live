import test from 'node:test';
import assert from 'node:assert/strict';
import { createAIService } from '../src/ai.js';

const config = {
  aiProvider: 'openai',
  llmTimeoutMs: 1000,
  openaiBaseUrl: 'https://api.example.test/v1',
  openaiApiKey: 'test-key',
  openaiModel: 'test-model',
};

const ball = {
  over: 1,
  ballInOver: 1,
  batter: 'A Batter',
  bowler: 'C Bowler',
  batterRuns: 1,
  extras: 0,
  totalRuns: 1,
  isWicket: false,
};
const scorecard = { runs: 1, wickets: 0, legalBalls: 1 };

test('AI metrics distinguish validated commentary from deterministic fallback', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      choices: [{ message: { content: 'A Batter rotates strike against C Bowler for one.' } }],
    }),
  });
  try {
    const ai = createAIService(config);
    const result = await ai.generateCommentary(ball, scorecard);
    const metrics = ai.getMetrics();
    assert.equal(result.aiGenerated, true);
    assert.equal(metrics.remoteRequests, 1);
    assert.equal(metrics.remoteFailures, 0);
    assert.equal(metrics.commentaryValidated, 1);
    assert.equal(metrics.commentaryFallbacks, 0);
    assert.ok(metrics.averageRemoteLatencyMs >= 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('AI metrics count provider failures and deterministic commentary fallback', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('simulated provider outage'); };
  try {
    const ai = createAIService(config);
    const result = await ai.generateCommentary(ball, scorecard);
    const metrics = ai.getMetrics();
    assert.equal(result.aiGenerated, false);
    assert.equal(metrics.remoteRequests, 1);
    assert.equal(metrics.remoteFailures, 1);
    assert.equal(metrics.commentaryValidated, 0);
    assert.equal(metrics.commentaryFallbacks, 1);
    assert.equal(metrics.commentaryFallbackRate, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('AI metrics remain useful in grounded-local mode without remote calls', async () => {
  const ai = createAIService({ aiProvider: 'grounded-local', llmTimeoutMs: 1000 });
  const result = await ai.generateCommentary(ball, scorecard);
  const metrics = ai.getMetrics();
  assert.equal(result.aiGenerated, false);
  assert.equal(metrics.remoteRequests, 0);
  assert.equal(metrics.commentaryFallbacks, 1);
  assert.equal(metrics.averageRemoteLatencyMs, 0);
});
