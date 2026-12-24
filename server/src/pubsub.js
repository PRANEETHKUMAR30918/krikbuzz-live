// Pub/Sub abstraction (G1): Redis pub/sub when REDIS_URL is configured,
// otherwise ultra-fast in-memory EventEmitter for single-node mode.

import { EventEmitter } from 'node:events';

export async function createPubSub(config) {
  const localEmitter = new EventEmitter();
  localEmitter.setMaxListeners(100);
  const instanceId = `inst-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;

  if (!config.redisUrl) {
    return {
      mode: 'memory',
      instanceId,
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
