import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

export function loadConfig(overrides = {}) {
  if (process.env.DATABASE_URL) {
    throw new Error(
      'DATABASE_URL is not supported by the application runtime yet. PostgreSQL schema migrations are available, but the live repository still uses SQLite. Remove DATABASE_URL to avoid silently running against the wrong database.'
    );
  }

  const config = {
    port: Number(process.env.PORT || 4000),
    nodeEnv: process.env.NODE_ENV || 'development',
    winProbabilityCalibrationFile: process.env.WIN_PROBABILITY_CALIBRATION_FILE || '',
    cricketLiveEnabled: process.env.CRICKET_LIVE_ENABLED !== 'false',
    sportScoreBaseUrl: process.env.SPORTSCORE_API_BASE_URL || 'https://sportscore.com',
    sportScoreCacheMs: Number(process.env.SPORTSCORE_CACHE_MS || 30000),
    sportScoreTimeoutMs: Number(process.env.SPORTSCORE_TIMEOUT_MS || 8000),
    dbPath: process.env.DB_PATH
      ? path.resolve(process.env.DB_PATH)
      : path.join(rootDir, 'data', 'krikbuzz.db'),
    clientDistDir: path.join(rootDir, 'client', 'dist'),
    jwtSecret: process.env.JWT_SECRET || 'krikbuzz-dev-secret-change-in-production',
    jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
    adminEmail: (process.env.ADMIN_EMAIL || 'admin@krikbuzz.live').toLowerCase(),
    adminPassword: process.env.ADMIN_PASSWORD || 'admin123',
    adminName: process.env.ADMIN_NAME || 'Match Admin',
    fanEmail: (process.env.FAN_EMAIL || 'fan@krikbuzz.live').toLowerCase(),
    fanPassword: process.env.FAN_PASSWORD || 'fan123',
    fanName: process.env.FAN_NAME || 'Rohit Fan',
    demoLoginEnabled: process.env.DEMO_LOGIN_ENABLED !== 'false',
    simulatorEnabled: process.env.SIMULATOR_ENABLED !== 'false',
    simulatorIntervalMs: Number(process.env.SIMULATOR_INTERVAL_MS || 2000),
    demoOvers: Number(process.env.DEMO_OVERS || 5),
    redisUrl: process.env.REDIS_URL || '',
    redisRequired: process.env.REDIS_REQUIRED === 'true',
    requirePersistentDb: process.env.REQUIRE_PERSISTENT_DB === 'true',
    persistentDataDir: process.env.PERSISTENT_DATA_DIR || '',
    corsOrigin: process.env.CORS_ORIGIN || '*',
    chatRateLimitMax: Number(process.env.CHAT_RATE_LIMIT_MAX || 5),
    chatRateLimitWindowMs: Number(process.env.CHAT_RATE_LIMIT_WINDOW_MS || 10000),
    authRateLimitMax: Number(process.env.AUTH_RATE_LIMIT_MAX || 30),
    authRateLimitWindowMs: Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS || 900000),
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-3.8-flash',
    groqApiKey: process.env.GROQ_API_KEY || '',
    groqModel: process.env.GROQ_MODEL || 'llama-3.1-8b-instant',
    openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
    openrouterModel: process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.1-8b-instruct:free',
    openaiApiKey: process.env.OPENAI_API_KEY || '',
    openaiBaseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
    openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    llmTimeoutMs: Number(process.env.LLM_TIMEOUT_MS || 4500),
    vapidPublicKey: process.env.VAPID_PUBLIC_KEY || '',
    vapidPrivateKey: process.env.VAPID_PRIVATE_KEY || '',
    vapidSubject: process.env.VAPID_SUBJECT || '',
    ...overrides,
  };

  // Derive the provider from the final effective configuration, including overrides.
  // Krikbuzz uses Gemini as its only remote AI provider. Other provider keys
  // are intentionally ignored so deployments cannot silently switch vendors.
  config.aiProvider = overrides.aiProvider || (
    config.geminiApiKey ? 'gemini' : 'grounded-local'
  );

  if (!Number.isInteger(config.port) || config.port < 0 || config.port > 65535) {
    throw new Error('PORT must be an integer between 0 and 65535');
  }
  if (!Number.isInteger(config.demoOvers) || config.demoOvers < 1 || config.demoOvers > 50) {
    throw new Error('DEMO_OVERS must be an integer between 1 and 50');
  }
  if (!Number.isInteger(config.simulatorIntervalMs) || config.simulatorIntervalMs < 500 || config.simulatorIntervalMs > 3000) {
    throw new Error('SIMULATOR_INTERVAL_MS must be an integer between 500 and 3000 to meet the live demo cadence');
  }
  for (const [name, value] of [
    ['CHAT_RATE_LIMIT_MAX', config.chatRateLimitMax],
    ['CHAT_RATE_LIMIT_WINDOW_MS', config.chatRateLimitWindowMs],
    ['AUTH_RATE_LIMIT_MAX', config.authRateLimitMax],
    ['AUTH_RATE_LIMIT_WINDOW_MS', config.authRateLimitWindowMs],
    ['LLM_TIMEOUT_MS', config.llmTimeoutMs],
    ['SPORTSCORE_CACHE_MS', config.sportScoreCacheMs],
    ['SPORTSCORE_TIMEOUT_MS', config.sportScoreTimeoutMs],
  ]) {
    if (!Number.isSafeInteger(value) || value < 1) {
      throw new Error(`${name} must be a positive safe integer`);
    }
  }

  if (config.redisRequired && !config.redisUrl) {
    throw new Error('REDIS_REQUIRED=true requires REDIS_URL; refusing process-local pub/sub.');
  }

  if (config.requirePersistentDb) {
    if (!config.persistentDataDir) {
      throw new Error('PERSISTENT_DATA_DIR is required when REQUIRE_PERSISTENT_DB=true.');
    }
    const persistentRoot = path.resolve(config.persistentDataDir);
    const relativeDbPath = path.relative(persistentRoot, config.dbPath);
    if (!path.isAbsolute(config.dbPath) || relativeDbPath.startsWith('..') || path.isAbsolute(relativeDbPath) || config.dbPath === ':memory:') {
      throw new Error(`DB_PATH must be located inside PERSISTENT_DATA_DIR (${persistentRoot}) when REQUIRE_PERSISTENT_DB=true.`);
    }
  }

  if (config.nodeEnv === 'production') {
    const missing = []
    const validEmail = (value) =>
      typeof value === 'string' &&
      value.length <= 254 &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
    const validOrigins = typeof config.corsOrigin === 'string'
      ? config.corsOrigin.split(',').map((origin) => origin.trim()).filter(Boolean)
      : [];
    const originsAreValid = validOrigins.length > 0 && validOrigins.every((origin) => {
      if (origin === '*') return false;
      try {
        const parsed = new URL(origin);
        return ['http:', 'https:'].includes(parsed.protocol) && parsed.origin === origin;
      } catch {
        return false;
      }
    });

    if (typeof config.jwtSecret !== 'string' || config.jwtSecret.length < 32 ||
        config.jwtSecret === 'local-development-secret-change-before-deployment-please' ||
        config.jwtSecret === 'krikbuzz-dev-secret-change-in-production') {
      missing.push('JWT_SECRET (unique secret of at least 32 characters)');
    }
    if (!validEmail(config.adminEmail)) missing.push('ADMIN_EMAIL (valid email)');
    if (typeof config.adminPassword !== 'string' || config.adminPassword.length < 12) {
      missing.push('ADMIN_PASSWORD (at least 12 characters)');
    }
    if (!validEmail(config.fanEmail)) missing.push('FAN_EMAIL (valid email)');
    if (typeof config.fanPassword !== 'string' || config.fanPassword.length < 12) {
      missing.push('FAN_PASSWORD (at least 12 characters)');
    }
    if (config.adminPassword === config.fanPassword) {
      missing.push('distinct ADMIN_PASSWORD and FAN_PASSWORD values');
    }
    if (!originsAreValid) missing.push('CORS_ORIGIN (comma-separated exact HTTP(S) origins; no wildcard)');
    if (typeof config.geminiApiKey !== 'string' || !config.geminiApiKey.trim()) {
      missing.push('GEMINI_API_KEY (required for the Gemini-powered production application)');
    }
    if (missing.length) {
      throw new Error(`Unsafe production configuration. Set: ${missing.join(', ')}`);
    }
  }

  return config;
}
