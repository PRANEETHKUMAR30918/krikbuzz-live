import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { startServer } from '../src/index.js';

const redisUrl = process.env.REDIS_URL || '';

test('two application instances share persisted state and fan out each delivery once in sequence', {
  skip: !redisUrl ? 'REDIS_URL is required for the cross-instance integration test' : false,
}, async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'krikbuzz-multi-instance-'));
  const dbPath = path.join(directory, 'shared.sqlite');
  let first;
  let second;
  let socket;
  try {
    const config = { dbPath, simulatorEnabled: false, redisUrl, port: 0 };
    first = await startServer(config);
    second = await startServer(config);

    const messages = [];
    socket = new WebSocket(`${second.wsUrl}?matchId=demo&since=0`);
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('WebSocket connection timed out')), 5000);
      socket.once('open', () => { clearTimeout(timeout); resolve(); });
      socket.once('error', (error) => { clearTimeout(timeout); reject(error); });
    });
    socket.on('message', (raw) => {
      try {
        const event = JSON.parse(raw.toString());
        if (event.type === 'ball') messages.push(event);
      } catch { /* ignore malformed test frames */ }
    });

    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Initial WebSocket snapshot timed out')), 5000);
      const onMessage = (raw) => {
        try {
          if (JSON.parse(raw.toString()).type === 'snapshot') {
            clearTimeout(timeout);
            socket.off('message', onMessage);
            resolve();
          }
        } catch { /* ignore */ }
      };
      socket.on('message', onMessage);
    });

    await first.simulator.bowlOneBall('demo', { runs: 1, bowler: 'Pat Cummins' });
    await first.simulator.bowlOneBall('demo', { runs: 2, bowler: 'Pat Cummins' });

    const deadline = Date.now() + 5000;
    while (messages.length < 2 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    assert.equal(messages.length, 2, 'the remote instance must receive both deliveries');
    const sequences = messages.map((event) => event.seq);
    assert.deepEqual(sequences, [...new Set(sequences)], 'each delivery must arrive exactly once');
    assert.ok(sequences[0] < sequences[1], 'deliveries must arrive in sequence order');

    const persistedOnSecond = second.db.getCycleBalls('demo', 1);
    assert.deepEqual(
      persistedOnSecond.slice(-2).map((ball) => ball.seq),
      sequences,
      'both application instances must read the same persisted delivery history'
    );
  } finally {
    if (socket && socket.readyState === WebSocket.OPEN) socket.close();
    if (second) await second.close();
    if (first) await first.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
