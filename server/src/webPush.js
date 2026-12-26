import crypto from 'node:crypto';

const b64url = (value) => Buffer.from(value).toString('base64url');
const fromB64url = (value) => Buffer.from(String(value || ''), 'base64url');

function hmac(key, value) {
  return crypto.createHmac('sha256', key).update(value).digest();
}

function hkdfExpand(prk, info, length) {
  let previous = Buffer.alloc(0);
  let output = Buffer.alloc(0);
  let counter = 1;
  while (output.length < length) {
    previous = hmac(prk, Buffer.concat([previous, info, Buffer.from([counter])]));
    output = Buffer.concat([output, previous]);
    counter += 1;
  }
  return output.subarray(0, length);
}

function vapidPrivateKey(config) {
  const publicBytes = fromB64url(config.vapidPublicKey);
  const privateBytes = fromB64url(config.vapidPrivateKey);
  if (publicBytes.length !== 65 || privateBytes.length !== 32 || publicBytes[0] !== 4) {
    throw new Error('VAPID keys must be base64url-encoded P-256 public (65-byte) and private (32-byte) keys');
  }
  const key = crypto.createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: b64url(publicBytes.subarray(1, 33)),
      y: b64url(publicBytes.subarray(33, 65)),
      d: b64url(privateBytes),
    },
    format: 'jwk',
  });
  const derivedEcdh = crypto.createECDH('prime256v1');
  derivedEcdh.setPrivateKey(privateBytes);
  const derivedPublic = derivedEcdh.getPublicKey();
  if (!derivedPublic.equals(publicBytes)) {
    throw new Error('VAPID public and private keys do not form a matching pair');
  }
  return { publicBytes, key };
}

function createVapidToken(endpoint, config) {
  const { publicBytes, key } = vapidPrivateKey(config);
  const audience = new URL(endpoint).origin;
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const payload = b64url(JSON.stringify({
    aud: audience,
    exp: now + 12 * 60 * 60,
    sub: config.vapidSubject,
  }));
  const unsigned = `${header}.${payload}`;
  const signature = crypto.sign('sha256', Buffer.from(unsigned), {
    key,
    dsaEncoding: 'ieee-p1363',
  });
  return { token: `${unsigned}.${b64url(signature)}`, publicKey: b64url(publicBytes) };
}

function encryptPayload(subscription, payload) {
  const uaPublic = fromB64url(subscription.keys.p256dh);
  const authSecret = fromB64url(subscription.keys.auth);
  if (uaPublic.length !== 65 || uaPublic[0] !== 4 || authSecret.length !== 16) {
    throw new Error('Invalid Web Push subscription key material');
  }

  const server = crypto.createECDH('prime256v1');
  server.generateKeys();
  const asPublic = server.getPublicKey();
  const sharedSecret = server.computeSecret(uaPublic);
  const authPrk = hmac(authSecret, sharedSecret);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
  const ikm = hkdfExpand(authPrk, keyInfo, 32);
  const salt = crypto.randomBytes(16);
  const prk = hmac(salt, ikm);
  const cek = hkdfExpand(prk, Buffer.from('Content-Encoding: aes128gcm\0'), 16);
  const nonce = hkdfExpand(prk, Buffer.from('Content-Encoding: nonce\0'), 12);
  const plaintext = Buffer.concat([Buffer.from(JSON.stringify(payload)), Buffer.from([2])]);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(4096, 0);
  return Buffer.concat([salt, recordSize, Buffer.from([asPublic.length]), asPublic, encrypted]);
}

function isTrustedPushHost(hostname) {
  return hostname === 'fcm.googleapis.com' ||
    hostname.endsWith('.fcm.googleapis.com') ||
    hostname === 'push.services.mozilla.com' ||
    hostname.endsWith('.push.services.mozilla.com') ||
    hostname === 'web.push.apple.com' ||
    hostname.endsWith('.push.apple.com') ||
    hostname.endsWith('.notify.windows.com');
}

export function validatePushSubscription(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  try {
    const endpoint = new URL(value.endpoint);
    const clientPublicKey = fromB64url(value.keys?.p256dh);
    const authSecret = fromB64url(value.keys?.auth);
    if (clientPublicKey.length !== 65 || clientPublicKey[0] !== 4 || authSecret.length !== 16) return false;
    const curveCheck = crypto.createECDH('prime256v1');
    curveCheck.generateKeys();
    curveCheck.computeSecret(clientPublicKey);
    return typeof value.endpoint === 'string' && value.endpoint.length <= 2048 &&
      !endpoint.username && !endpoint.password && endpoint.protocol === 'https:' &&
      isTrustedPushHost(endpoint.hostname) &&
      typeof value.keys?.p256dh === 'string' &&
      typeof value.keys?.auth === 'string';
  } catch {
    return false;
  }
}

export function createWebPushService(config, db) {
  const enabled = Boolean(config.vapidPublicKey && config.vapidPrivateKey &&
    typeof config.vapidSubject === 'string' && /^(mailto:|https:\/\/)/i.test(config.vapidSubject));
  let vapid = null;
  if (enabled) vapid = vapidPrivateKey(config);
  const metrics = { attempts: 0, delivered: 0, failed: 0, expired: 0, lastDeliveryAt: null };

  async function send(subscription, payload) {
    const { token, publicKey } = createVapidToken(subscription.endpoint, config);
    const body = encryptPayload(subscription, payload);
    const response = await fetch(subscription.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `vapid t=${token}, k=${publicKey}`,
        'Content-Type': 'application/octet-stream',
        'Content-Encoding': 'aes128gcm',
        TTL: '60',
        Urgency: 'high',
      },
      body,
      signal: AbortSignal.timeout(10000),
    });
    return response.status;
  }

  async function notifyWicket({ matchId, matchTitle, ball }) {
    if (!enabled) return { delivered: 0, disabled: true };
    const subscriptions = db.getPushSubscriptions(matchId);
    metrics.attempts += subscriptions.length;
    const results = await Promise.allSettled(subscriptions.map(async (subscription) => {
      const status = await send(subscription, {
        title: `WICKET! · ${matchTitle}`,
        body: ball.commentary || `${ball.dismissedBatter || ball.batter} is out!`,
        tag: `wicket-${matchId}-${ball.seq}`,
        url: `/?match=${encodeURIComponent(matchId)}`,
      });
      if (status === 404 || status === 410) {
        metrics.expired += 1;
        db.deletePushSubscription(subscription.endpoint);
      }
      return status >= 200 && status < 300;
    }));
    const delivered = results.filter((result) => result.status === 'fulfilled' && result.value).length;
    const failed = results.filter((result) => result.status === 'rejected' || !result.value).length;
    metrics.delivered += delivered;
    metrics.failed += failed;
    if (results.length) metrics.lastDeliveryAt = new Date().toISOString();
    return { delivered, failed };
  }

  function getMetrics() {
    return { ...metrics };
  }

  return {
    enabled,
    publicKey: enabled ? vapid.publicBytes.toString('base64url') : null,
    notifyWicket,
    getMetrics,
  };
}
