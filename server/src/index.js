import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { loadConfig } from './config.js';
import { createDatabase } from './db.js';
import { createPubSub } from './pubsub.js';
import { createAIService } from './ai.js';
import { createWsHub } from './wsHub.js';
import { createSimulator } from './simulator.js';
import { createApp } from './app.js';
import { createWebPushService } from './webPush.js';
import { createCricketLiveService } from './cricketLive.js';

export async function startServer(configOverrides = {}) {
  const config = loadConfig(configOverrides);
  const db = createDatabase(config);
  let winProbabilityCalibration = null;
  if (config.winProbabilityCalibrationFile) {
    const calibrationPath = path.resolve(config.winProbabilityCalibrationFile);
    const artifact = JSON.parse(fs.readFileSync(calibrationPath, 'utf8'));
    if (artifact.method !== 'isotonic-regression-match-grouped-v1' || !Array.isArray(artifact.knots) || artifact.knots.length === 0) {
      throw new Error('WIN_PROBABILITY_CALIBRATION_FILE is not a valid isotonic calibration artifact');
    }
    winProbabilityCalibration = artifact;
  }
  const pubsub = await createPubSub(config);
  const aiService = createAIService(config);
  const pushService = createWebPushService(config, db);
  const cricketLiveService = createCricketLiveService(config);

  const server = http.createServer();
  const wsHub = createWsHub({ server, db, pubsub });
  // Do not accept HTTP/WS traffic until cross-instance event subscription is ready.
  await wsHub.ready;
  const simulator = createSimulator({ db, wsHub, aiService, config, pushService, pubsub });
  const { app, chatLimiter, authLimiter } = createApp({
    db,
    config,
    aiService,
    pushService,
    cricketLiveService,
    winProbabilityCalibration,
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
    authLimiter.stop();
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
    pushService,
    cricketLiveService,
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
