import test from 'node:test';
import assert from 'node:assert/strict';
import { createAIService } from '../src/ai.js';

const config = {
  aiProvider: 'gemini',
  geminiApiKey: 'test-secret-key',
  geminiModel: 'gemini-3.8-flash',
  llmTimeoutMs: 1000,
};

const ball = {
  over: 1,
  ballInOver: 1,
  batter: 'A Batter',
  bowler: 'B Bowler',
  batterRuns: 1,
  extras: 0,
  extraType: null,
  totalRuns: 1,
  isWicket: false,
};

const scorecard = {
  runs: 1,
  wickets: 0,
  legalBalls: 1,
  batting: [{ name: 'A Batter' }],
  bowling: [{ name: 'B Bowler' }],
};

test('Gemini commentary uses server-side API-key header and parses generated text', async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url: String(url), options };
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{
          content: {
            parts: [{ text: 'A Batter rotates strike against B Bowler.' }],
          },
        }],
      }),
    };
  };

  try {
    const service = createAIService(config);
    const result = await service.generateCommentary(ball, scorecard);

    assert.equal(service.provider, 'gemini');
    assert.equal(service.model, 'gemini-3.8-flash');
    assert.equal(result.aiGenerated, true);
    assert.match(result.commentary, /A Batter rotates strike/);
    assert.equal(request.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent');
    assert.equal(request.options.headers['x-goog-api-key'], 'test-secret-key');
    assert.equal(request.url.includes('test-secret-key'), false);
    assert.equal(request.options.method, 'POST');

    const body = JSON.parse(request.options.body);
    assert.equal(body.systemInstruction.parts[0].text.includes('cricket commentator'), true);
    assert.equal(body.contents[0].role, 'user');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Gemini API errors safely fall back to deterministic commentary', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: false,
    status: 429,
    json: async () => ({}),
  });

  try {
    const service = createAIService(config);
    const result = await service.generateCommentary(ball, scorecard);

    assert.equal(result.aiGenerated, false);
    assert.match(result.commentary, /A Batter/);
    assert.equal(service.getMetrics().remoteFailures, 1);
    assert.equal(service.getMetrics().commentaryFallbacks, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
