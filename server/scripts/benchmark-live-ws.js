#!/usr/bin/env node
/**
 * Production WebSocket fan-out smoke benchmark.
 * Usage: node server/scripts/benchmark-live-ws.js https://your-render-app.onrender.com 50 10
 * Measures client-to-client delivery spread for each live ball, not server ingress latency.
 */
import WebSocket from 'ws';

const base = process.argv[2];
const clientCount = Number(process.argv[3] || 50);
const targetBalls = Number(process.argv[4] || 10);
if (!base || !/^https?:\/\//.test(base)) {
  console.error('Usage: node server/scripts/benchmark-live-ws.js https://host 50 10');
  process.exit(2);
}
if (!Number.isInteger(clientCount) || clientCount < 1 || clientCount > 500 ||
    !Number.isInteger(targetBalls) || targetBalls < 1 || targetBalls > 100) {
  console.error('Client count must be 1-500 and ball count 1-100.');
  process.exit(2);
}

const wsBase = base.replace(/^http/, 'ws').replace(/\/$/, '');
const sockets = [];
const baselines = new Map();
const arrivals = new Map();
const started = Date.now();
let resolveReady;
let rejectReady;
const ready = new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
const timeout = setTimeout(() => rejectReady(new Error('Timed out waiting for all WebSocket snapshots')), 30000);

for (let i = 0; i < clientCount; i += 1) {
  const socket = new WebSocket(`${wsBase}/ws?matchId=demo`);
  sockets.push(socket);
  socket.on('message', (raw) => {
    let message;
    try { message = JSON.parse(raw.toString()); } catch { return; }
    if (message.type === 'snapshot') {
      baselines.set(i, Number(message.lastSeq || 0));
      if (baselines.size === clientCount) resolveReady();
      return;
    }
    if (message.type !== 'ball') return;
    const seq = Number(message.seq);
    if (!Number.isSafeInteger(seq) || seq <= (baselines.get(i) ?? Number.MAX_SAFE_INTEGER)) return;
    if (!arrivals.has(seq)) arrivals.set(seq, new Map());
    const receivedAt = performance.now();
    const serverTimestamp = Date.parse(message.timestamp);
    arrivals.get(seq).set(i, {
      receivedAt,
      endToEndMs: Number.isFinite(serverTimestamp) ? Date.now() - serverTimestamp : null,
    });
  });
  socket.on('error', (error) => rejectReady(error));
}

try {
  await ready;
  clearTimeout(timeout);
  console.log(`Connected ${clientCount} clients in ${((Date.now() - started) / 1000).toFixed(2)}s. Waiting for ${targetBalls} live balls...`);
  const deadline = Date.now() + Math.max(60000, targetBalls * 10000);
  while (Date.now() < deadline) {
    const complete = [...arrivals.entries()].filter(([, clients]) => clients.size === clientCount);
    if (complete.length >= targetBalls) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const complete = [...arrivals.entries()]
    .filter(([, clients]) => clients.size === clientCount)
    .sort(([a], [b]) => a - b)
    .slice(0, targetBalls);
  if (complete.length < targetBalls) {
    throw new Error(`Only ${complete.length}/${targetBalls} balls reached all ${clientCount} clients before timeout.`);
  }
  const spreads = complete.map(([seq, clients]) => {
    const samples = [...clients.values()];
    const times = samples.map((sample) => sample.receivedAt);
    const latencies = samples.map((sample) => sample.endToEndMs).filter(Number.isFinite);
    return {
      seq,
      spreadMs: Math.max(...times) - Math.min(...times),
      maxEndToEndMs: latencies.length === clientCount ? Math.max(...latencies) : null,
    };
  });
  const sorted = spreads.map((x) => x.spreadMs).sort((a, b) => a - b);
  const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)];
  const max = Math.max(...sorted);
  const endToEnd = spreads.map((x) => x.maxEndToEndMs).filter(Number.isFinite);
  const maxEndToEnd = endToEnd.length === spreads.length ? Math.max(...endToEnd) : null;
  console.log(JSON.stringify({
    target: { clients: clientCount, balls: targetBalls },
    received: complete.length,
    missingClientsOrBalls: 0,
    fanoutSpreadMs: { p50: Number(sorted[Math.floor(sorted.length * 0.5)].toFixed(2)), p95: Number(p95.toFixed(2)), max: Number(max.toFixed(2)) },
    serverTimestampToClientMs: maxEndToEnd === null ? null : { max: Number(maxEndToEnd.toFixed(2)) },
    thresholdMs: 1000,
    pass: max < 1000 && maxEndToEnd !== null && maxEndToEnd < 1000,
    note: 'Server-timestamp-to-client latency assumes synchronized Render and benchmark-host clocks. Fan-out spread is earliest-to-latest client receipt.',
    samples: spreads.map((x) => ({ seq: x.seq, spreadMs: Number(x.spreadMs.toFixed(2)), maxEndToEndMs: x.maxEndToEndMs === null ? null : Number(x.maxEndToEndMs.toFixed(2)) })),
  }, null, 2));
  if (max >= 1000) process.exitCode = 1;
} finally {
  clearTimeout(timeout);
  for (const socket of sockets) {
    if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) socket.close();
  }
}
