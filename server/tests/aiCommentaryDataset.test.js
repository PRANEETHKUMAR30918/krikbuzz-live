import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateRuleCommentary } from '../src/ai.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataset = JSON.parse(fs.readFileSync(path.join(here, 'fixtures/commentary-golden.json'), 'utf8'));

test('rule commentary matches the deterministic golden dataset', () => {
  assert.equal(dataset.version, 1);
  assert.ok(dataset.cases.length >= 10);
  const ids = new Set();
  for (const fixture of dataset.cases) {
    assert.ok(!ids.has(fixture.id), 'fixture ids must be unique');
    ids.add(fixture.id);
    assert.equal(
      generateRuleCommentary(fixture.ball, fixture.scorecard),
      fixture.expected,
      'golden mismatch for ' + fixture.id
    );
  }
});
