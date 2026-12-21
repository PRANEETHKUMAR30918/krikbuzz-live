import http from 'node:http';
import { loadConfig } from './config.js';
import { createDatabase } from './db.js';
import { createPubSub } from './pubsub.js';
import { createAIService } from './ai.js';
import { createWsHub } from './wsHub.js';
import { createSimulator } from './simulator.js';
import { createApp } from './app.js';

export async function startServer(configOverrides = {}) {
  const config = loadConfig(configOverrides);
  const db = createDatabase(config);
  const pubsub = await createPubSub(config);
  const aiService = createAIService(config);

  const server = http.createServer();
  const wsHub = createWsHub({ server, db, pubsub });
  const simulator = createSimulator({ db, wsHub, aiService, config });
  const { app, chatLimiter } = createApp({
    db,
    config,
    aiService,
    wsHub,
    simulator,
    pubsub,
  });

  server.on('request', app);

  await new Promise((resolve) => {
    server.listen(config.port, resolve);
  });

  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : config.port;

  simulator.startDemoLoop();

  async function close() {
    simulator.stopDemoLoop();
    chatLimiter.stop();
    await wsHub.close();
    await pubsub.close();
    await new Promise((resolve) => server.close(resolve));
    db.close();
  }

  return {
    server,
    port: actualPort,
    baseUrl: `http://127.0.0.1:${actualPort}`,
    wsUrl: `ws://127.0.0.1:${actualPort}/ws`,
    db,
    config,
    aiService,
    wsHub,
    simulator,
    pubsub,
    chatLimiter,
    close,
  };
}

// Run when executed directly
const isMain = process.argv[1] && process.argv[1].endsWith('index.js');
if (isMain) {
  startServer()
    .then((ctx) => {
      console.log(`🏏 Krikbuzz Live listening on ${ctx.baseUrl} (WS: ${ctx.wsUrl})`);
      console.log(`   AI Provider : ${ctx.aiService.provider}`);
      console.log(`   Pub/Sub Mode: ${ctx.pubsub.mode}`);
      console.log(`   Seeded Admin: ${ctx.config.adminEmail} / ${ctx.config.adminPassword}`);
      console.log(`   Seeded Fan  : ${ctx.config.fanEmail} / ${ctx.config.fanPassword}`);

      const shutdown = async () => {
        console.log('\nShutting down Krikbuzz Live...');
        await ctx.close();
        process.exit(0);
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
