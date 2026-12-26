import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createWebPushService, validatePushSubscription } from '../src/webPush.js';

const bytes = (length) => Buffer.alloc(length, 7).toString('base64url');
const publicKeyBytes = () => {
  const key = crypto.createECDH('prime256v1');
  key.generateKeys();
  return key.getPublicKey().toString('base64url');
};

test('Web Push accepts an HTTPS subscription with correctly sized P-256 and auth keys', () => {
  assert.equal(validatePushSubscription({
    endpoint: 'https://fcm.googleapis.com/send/abc',
    keys: { p256dh: publicKeyBytes(), auth: bytes(16) },
  }), true);
});

test('Web Push allows supported browser push providers and blocks arbitrary HTTPS hosts', () => {
  for (const endpoint of [
    'https://updates.push.services.mozilla.com/wpush/v2/test',
    'https://web.push.apple.com/test',
    'https://wns2.notify.windows.com/test',
  ]) {
    assert.equal(validatePushSubscription({
      endpoint,
      keys: { p256dh: publicKeyBytes(), auth: bytes(16) },
    }), true);
  }
  assert.equal(validatePushSubscription({
    endpoint: 'https://attacker.example.test/collect',
    keys: { p256dh: publicKeyBytes(), auth: bytes(16) },
  }), false);
});

test('Web Push rejects insecure endpoints, malformed URLs and invalid key lengths', () => {
  assert.equal(validatePushSubscription({
    endpoint: 'http://fcm.googleapis.com/send/abc',
    keys: { p256dh: publicKeyBytes(), auth: bytes(16) },
  }), false);
  assert.equal(validatePushSubscription({
    endpoint: 'not-a-url',
    keys: { p256dh: publicKeyBytes(), auth: bytes(16) },
  }), false);
  assert.equal(validatePushSubscription({
    endpoint: 'https://fcm.googleapis.com/send/abc',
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

test('Web Push encrypts payloads with the subscription ECDH key and aes128gcm record format', async () => {
  const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicJwk = pair.publicKey.export({ format: 'jwk' });
  const privateJwk = pair.privateKey.export({ format: 'jwk' });
  const vapidPublic = Buffer.concat([
    Buffer.from([4]),
    Buffer.from(publicJwk.x, 'base64url'),
    Buffer.from(publicJwk.y, 'base64url'),
  ]);
  const vapidPublicKey = vapidPublic.toString('base64url');
  const client = crypto.createECDH('prime256v1');
  client.generateKeys();
  const auth = crypto.randomBytes(16);
  const subscription = {
    endpoint: 'https://fcm.googleapis.com/send/abc',
    keys: { p256dh: client.getPublicKey().toString('base64url'), auth: auth.toString('base64url') },
  };
  const expected = { title: 'WICKET! · India vs Australia', body: 'A Batter is out!' };
  let captured;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (_url, options) => {
    captured = options;
    return { status: 201 };
  };
  try {
    const service = createWebPushService({
      vapidPublicKey,
      vapidPrivateKey: privateJwk.d,
      vapidSubject: 'mailto:ops@example.test',
    }, {
      getPushSubscriptions: () => [subscription],
      deletePushSubscription: () => {},
    });
    const result = await service.notifyWicket({
      matchId: 'demo',
      matchTitle: 'India vs Australia',
      ball: { seq: 9, batter: 'A Batter', commentary: expected.body },
    });
    assert.equal(result.delivered, 1);
    assert.equal(captured.headers['Content-Encoding'], 'aes128gcm');
    const body = Buffer.from(captured.body);
    assert.equal(body.length > 86, true);
    const salt = body.subarray(0, 16);
    const recordSize = body.readUInt32BE(16);
    const keyLength = body[20];
    const serverPublic = body.subarray(21, 21 + keyLength);
    const encrypted = body.subarray(21 + keyLength);
    assert.equal(recordSize, 4096);
    assert.equal(keyLength, 65);

    const shared = client.computeSecret(serverPublic);
    const hmac = (key, value) => crypto.createHmac('sha256', key).update(value).digest();
    const expand = (prk, info, length) => {
      let previous = Buffer.alloc(0), output = Buffer.alloc(0), counter = 1;
      while (output.length < length) {
        previous = hmac(prk, Buffer.concat([previous, info, Buffer.from([counter++])]));
        output = Buffer.concat([output, previous]);
      }
      return output.subarray(0, length);
    };
    const authPrk = hmac(auth, shared);
    const ikm = expand(authPrk, Buffer.concat([
      Buffer.from('WebPush: info\0'),
      client.getPublicKey(),
      serverPublic,
    ]), 32);
    const prk = hmac(salt, ikm);
    const cek = expand(prk, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
    const nonce = expand(prk, Buffer.from('Content-Encoding: nonce\0'), 12);
    const ciphertext = encrypted.subarray(0, -16);
    const tag = encrypted.subarray(-16);
    const decipher = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    assert.equal(plaintext.at(-1), 2);
    const payload = JSON.parse(plaintext.subarray(0, -1).toString('utf8'));
    assert.equal(payload.title, expected.title);
    assert.equal(payload.body, expected.body);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Web Push metrics count successful, failed and expired subscriptions', async () => {
  const pair = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const publicJwk = pair.publicKey.export({ format: 'jwk' });
  const privateJwk = pair.privateKey.export({ format: 'jwk' });
  const vapidPublicKey = Buffer.concat([
    Buffer.from([4]),
    Buffer.from(publicJwk.x, 'base64url'),
    Buffer.from(publicJwk.y, 'base64url'),
  ]).toString('base64url');
  const subscriptions = ['ok', 'gone'].map((name) => {
    const client = crypto.createECDH('prime256v1');
    client.generateKeys();
    return {
      endpoint: `https://fcm.googleapis.com/${name}`,
      keys: { p256dh: client.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') },
    };
  });
  const removed = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url) => ({ status: String(url).endsWith('/gone') ? 410 : 201 });
  try {
    const service = createWebPushService({
      vapidPublicKey,
      vapidPrivateKey: privateJwk.d,
      vapidSubject: 'mailto:ops@example.test',
    }, {
      getPushSubscriptions: () => subscriptions,
      deletePushSubscription: (endpoint) => removed.push(endpoint),
    });
    const result = await service.notifyWicket({
      matchId: 'demo',
      matchTitle: 'India vs Australia',
      ball: { seq: 10, batter: 'A Batter', commentary: 'Wicket!' },
    });
    const metrics = service.getMetrics();
    assert.deepEqual(result, { delivered: 1, failed: 1 });
    assert.equal(metrics.attempts, 2);
    assert.equal(metrics.delivered, 1);
    assert.equal(metrics.failed, 1);
    assert.equal(metrics.expired, 1);
    assert.deepEqual(removed, ['https://fcm.googleapis.com/gone']);
    assert.ok(metrics.lastDeliveryAt);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('disabled Web Push service does not query subscriptions or attempt delivery', async () => {
  let queried = false;
  const service = createWebPushService({
    vapidPublicKey: '',
    vapidPrivateKey: '',
    vapidSubject: '',
  }, {
    getPushSubscriptions: () => { queried = true; return []; },
    deletePushSubscription: () => {},
  });
  const result = await service.notifyWicket({
    matchId: 'demo',
    matchTitle: 'India vs Australia',
    ball: { seq: 11, batter: 'A Batter' },
  });
  assert.equal(service.enabled, false);
  assert.deepEqual(result, { delivered: 0, disabled: true });
  assert.equal(queried, false);
  assert.equal(service.getMetrics().attempts, 0);
});
