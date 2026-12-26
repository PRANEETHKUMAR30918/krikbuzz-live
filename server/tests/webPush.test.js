import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePushSubscription } from '../src/webPush.js';

const bytes = (length) => Buffer.alloc(length, 7).toString('base64url');

test('Web Push accepts an HTTPS subscription with correctly sized P-256 and auth keys', () => {
  assert.equal(validatePushSubscription({
    endpoint: 'https://push.example.test/send/abc',
    keys: { p256dh: bytes(65), auth: bytes(16) },
  }), true);
});

test('Web Push rejects insecure endpoints, malformed URLs and invalid key lengths', () => {
  assert.equal(validatePushSubscription({
    endpoint: 'http://push.example.test/send/abc',
    keys: { p256dh: bytes(65), auth: bytes(16) },
  }), false);
  assert.equal(validatePushSubscription({
    endpoint: 'not-a-url',
    keys: { p256dh: bytes(65), auth: bytes(16) },
  }), false);
  assert.equal(validatePushSubscription({
    endpoint: 'https://push.example.test/send/abc',
    keys: { p256dh: bytes(64), auth: bytes(16) },
  }), false);
  assert.equal(validatePushSubscription(null), false);
});
