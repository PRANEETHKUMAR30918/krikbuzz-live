import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');

export function loadConfig(overrides = {}) {
  const aiProvider = (() => {
    if (process.env.GEMINI_API_KEY) return 'gemini';
    if (process.env.GROQ_API_KEY) return 'groq';
    if (process.env.OPENROUTER_API_KEY) return 'openrouter';
    if (process.env.OPENAI_API_KEY) return 'openai';
    return 'grounded-local';
  })();

  return {
    port: Number(process.env.PORT || 4000),
    nodeEnv: process.env.NODE_ENV || 'development',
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
    simulatorEnabled: process.env.SIMULATOR_ENABLED !== 'false',
    simulatorIntervalMs: Number(process.env.SIMULATOR_INTERVAL_MS || 2500),
    demoOvers: Number(process.env.DEMO_OVERS || 5),
    redisUrl: process.env.REDIS_URL || '',
    corsOrigin: process.env.CORS_ORIGIN || '*',
    chatRateLimitMax: Number(process.env.CHAT_RATE_LIMIT_MAX || 5),
    chatRateLimitWindowMs: Number(process.env.CHAT_RATE_LIMIT_WINDOW_MS || 10000),
    aiProvider,
    geminiApiKey: process.env.GEMINI_API_KEY || '',
    geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
    groqApiKey: process.env.GROQ_API_KEY || '',
    groqModel: process.env.GROQ_MODEL || 'llama-3.1-8b-instant',
    openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
    openrouterModel: process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.1-8b-instruct:free',
    openaiApiKey: process.env.OPENAI_API_KEY || '',
    openaiBaseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
    openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    llmTimeoutMs: Number(process.env.LLM_TIMEOUT_MS || 4500),
    ...overrides,
  };
}
