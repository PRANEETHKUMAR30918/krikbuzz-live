import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createWebPushService, validatePushSubscription } from '../src/webPush.js';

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

test('Web Push service initializes a valid P-256 VAPID key pair', () => {
  const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicJwk = pair.publicKey.export({ format: 'jwk' });
  const privateJwk = pair.privateKey.export({ format: 'jwk' });
  const publicKey = Buffer.concat([
    Buffer.from([4]),
    Buffer.from(publicJwk.x, 'base64url'),
    Buffer.from(publicJwk.y, 'base64url'),
  ]).toString('base64url');
  const service = createWebPushService({
    vapidPublicKey: publicKey,
    vapidPrivateKey: privateJwk.d,
    vapidSubject: 'mailto:ops@example.test',
  }, { getPushSubscriptions: () => [], deletePushSubscription: () => {} });

  assert.equal(service.enabled, true);
  assert.equal(service.publicKey, publicKey);
});

test('Web Push rejects a VAPID public/private key mismatch', () => {
  const first = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const second = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicJwk = first.publicKey.export({ format: 'jwk' });
  const privateJwk = second.privateKey.export({ format: 'jwk' });
  const publicKey = Buffer.concat([
    Buffer.from([4]),
    Buffer.from(publicJwk.x, 'base64url'),
    Buffer.from(publicJwk.y, 'base64url'),
  ]).toString('base64url');

  assert.throws(() => createWebPushService({
    vapidPublicKey: publicKey,
    vapidPrivateKey: privateJwk.d,
    vapidSubject: 'mailto:ops@example.test',
  }, { getPushSubscriptions: () => [] }), /do not form a matching pair/);
});
