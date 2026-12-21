// Sliding window in-memory rate limiter (5 messages per 10 seconds per user per match).
export function createSlidingWindowLimiter({ max, windowMs }) {
  const buckets = new Map();

  function check(key, now = Date.now()) {
    const cutoff = now - windowMs;
    const timestamps = (buckets.get(key) || []).filter((ts) => ts > cutoff);

    if (timestamps.length >= max) {
      const retryAfterMs = Math.max(250, timestamps[0] + windowMs - now);
      buckets.set(key, timestamps);
      return {
        allowed: false,
        remaining: 0,
        limit: max,
        resetMs: retryAfterMs,
        retryAfterSec: Math.ceil(retryAfterMs / 1000),
      };
    }

    timestamps.push(now);
    buckets.set(key, timestamps);
    return {
      allowed: true,
      remaining: Math.max(0, max - timestamps.length),
      limit: max,
      resetMs: windowMs,
      retryAfterSec: 0,
    };
  }

  function reset() {
    buckets.clear();
  }

  // Periodic cleanup to keep memory bounded
  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, list] of buckets.entries()) {
      const active = list.filter((ts) => ts > cutoff);
      if (active.length === 0) buckets.delete(key);
      else buckets.set(key, active);
    }
  }, Math.max(windowMs * 2, 30000));
  cleanupTimer.unref?.();

  return { check, reset, stop: () => clearInterval(cleanupTimer) };
}
