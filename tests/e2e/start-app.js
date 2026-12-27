import { startServer } from '../../server/src/index.js';

const app = await startServer({
  port: 4000,
  dbPath: ':memory:',
  nodeEnv: 'test',
  simulatorEnabled: false,
  jwtSecret: 'e2e-only-secret-that-is-at-least-32-characters',
  adminEmail: 'admin@e2e.krikbuzz.test',
  adminPassword: 'e2e-admin-password-123',
  fanEmail: 'fan@e2e.krikbuzz.test',
  fanPassword: 'e2e-fan-password-123',
  corsOrigin: 'http://127.0.0.1:4173',
});

console.log(`E2E API ready at ${app.baseUrl}`);

let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  await app.close();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
