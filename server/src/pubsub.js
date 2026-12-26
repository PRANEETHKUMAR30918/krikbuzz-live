// Pub/Sub abstraction (G1): Redis pub/sub when REDIS_URL is configured,
// otherwise ultra-fast in-memory EventEmitter for single-node mode.

import { EventEmitter } from 'node:events';

export async function createPubSub(config) {
  const localEmitter = new EventEmitter();
  localEmitter.setMaxListeners(100);
  const instanceId = `inst-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  const localRateBuckets = new Map();
  const localLeases = new Map();
  function acquireLocalLease(name, owner, ttlMs) {
    const current = localLeases.get(name);
    const now = Date.now();
    if (current && current.expiresAt > now && current.owner !== owner) return false;
    localLeases.set(name, { owner, expiresAt: now + ttlMs });
    return true;
  }
  function releaseLocalLease(name, owner) {
    const current = localLeases.get(name);
    if (!current || current.owner !== owner) return false;
    localLeases.delete(name);
    return true;
  }
  function localRateCheck(key, max, windowMs, now = Date.now()) {
    const active = (localRateBuckets.get(key) || []).filter((stamp) => stamp > now - windowMs);
    if (active.length >= max) {
      const retryAfterMs = Math.max(250, active[0] + windowMs - now);
      localRateBuckets.set(key, active);
      return { allowed: false, remaining: 0, limit: max, resetMs: retryAfterMs, retryAfterSec: Math.ceil(retryAfterMs / 1000) };
    }
    active.push(now);
    localRateBuckets.set(key, active);
    return { allowed: true, remaining: Math.max(0, max - active.length), limit: max, resetMs: windowMs, retryAfterSec: 0 };
  }

  if (!config.redisUrl) {
    return {
      mode: 'memory',
      instanceId,
      async checkRateLimit(key, { max, windowMs }) {
        return localRateCheck(key, max, windowMs);
      },
      async acquireLease(name, owner, ttlMs) {
        const key = `krikbuzz:lease:${name}`;
        const script = `
          local current = redis.call('GET', KEYS[1])
          if current == ARGV[1] then
            redis.call('PEXPIRE', KEYS[1], ARGV[2])
            return 1
          end
          if not current then
            local result = redis.call('SET', KEYS[1], ARGV[1], 'NX', 'PX', ARGV[2])
            if result then return 1 end
          end
          return 0
        `;
        return Number(await pub.eval(script, { keys: [key], arguments: [owner, String(ttlMs)] })) === 1;
      },
      async releaseLease(name, owner) {
        const key = `krikbuzz:lease:${name}`;
        const script = "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end";
        return Number(await pub.eval(script, { keys: [key], arguments: [owner] })) === 1;
      },
      async publish(channel, payload) {
        localEmitter.emit(channel, payload);
      },
      async subscribe(channel, handler) {
        localEmitter.on(channel, handler);
        return () => localEmitter.off(channel, handler);
      },
      async close() {
        localEmitter.removeAllListeners();
      },
    };
  }

  // Try connecting Redis (optional dependency)
  try {
    const { createClient } = await import('redis');
    const pub = createClient({ url: config.redisUrl });
    const sub = pub.duplicate();

    pub.on('error', (err) => console.error('[Redis Pub Error]', err.message));
    sub.on('error', (err) => console.error('[Redis Sub Error]', err.message));

    await Promise.all([pub.connect(), sub.connect()]);
    console.log(`[PubSub] Connected to Redis at ${config.redisUrl} (instance=${instanceId})`);

    return {
      mode: 'redis',
      instanceId,
      async checkRateLimit(key, { max, windowMs }) {
        const now = Date.now();
        const redisKey = `krikbuzz:ratelimit:chat:${key}`;
        const script = `
          redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1] - ARGV[2])
          local count = redis.call('ZCARD', KEYS[1])
          if count >= tonumber(ARGV[3]) then
            local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
            local retry = math.max(250, tonumber(oldest[2]) + tonumber(ARGV[2]) - tonumber(ARGV[1]))
            return {0, retry, count}
          end
          redis.call('ZADD', KEYS[1], ARGV[1], ARGV[4])
          redis.call('PEXPIRE', KEYS[1], ARGV[2])
          return {1, 0, count + 1}
        `;
        const result = await pub.eval(script, {
          keys: [redisKey],
          arguments: [String(now), String(windowMs), String(max), `${now}:${process.pid}:${Math.random()}`],
        });
        const allowed = Number(result[0]) === 1;
        const retryAfterMs = Number(result[1]) || 0;
        const count = Number(result[2]) || 0;
        return { allowed, remaining: Math.max(0, max - count), limit: max, resetMs: allowed ? windowMs : retryAfterMs, retryAfterSec: Math.ceil(retryAfterMs / 1000) };
      },
      async publish(channel, payload) {
        await pub.publish(channel, JSON.stringify(payload));
      },
      async subscribe(channel, handler) {
        await sub.subscribe(channel, (raw) => {
          try {
            handler(JSON.parse(raw));
          } catch (err) {
            console.error('[Redis Parse Error]', err.message);
          }
        });
        return () => sub.unsubscribe(channel);
      },
      async close() {
        await Promise.allSettled([pub.quit(), sub.quit()]);
      },
    };
  } catch (err) {
    if (config.nodeEnv === 'production') {
      throw new Error(`Redis was configured but could not be reached in production; refusing a silent in-memory fallback: ${err.message}`);
    }
    console.warn(`[PubSub] Redis unavailable (${err.message}); falling back to in-memory pub/sub.`);
    return {
      mode: 'memory',
      instanceId,
      async checkRateLimit(key, { max, windowMs, namespace = 'chat' }) {
        return localRateCheck(`${namespace}:${key}`, max, windowMs);
      },
      async acquireLease(name, owner, ttlMs) { return acquireLocalLease(name, owner, ttlMs); },
      async releaseLease(name, owner) { return releaseLocalLease(name, owner); },
      async publish(channel, payload) {
        localEmitter.emit(channel, payload);
      },
      async subscribe(channel, handler) {
        localEmitter.on(channel, handler);
        return () => localEmitter.off(channel, handler);
      },
      async close() {
        localEmitter.removeAllListeners();
      },
    };
  }
}
