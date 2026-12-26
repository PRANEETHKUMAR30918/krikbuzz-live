// High-performance WebSocket hub with gapless reconnect replay (M3).
// Endpoint: /ws?matchId=<id>&since=<seq>
// Every ball frame has { type: "ball", seq: <increasing integer>, ... }.

import { WebSocketServer, WebSocket } from 'ws';
import { computeMatchState } from './cricket.js';

export function createWsHub({ server, db, pubsub }) {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 16 * 1024,
    perMessageDeflate: false,
  });
  // matchId -> Set<ClientState>
  const rooms = new Map();
  const metrics = {
    startedAt: Date.now(), broadcasts: 0, ballBroadcasts: 0,
    liveBallDeliveries: 0, replayedBallDeliveries: 0,
    framesSent: 0, bytesSent: 0, replayErrors: 0, sendErrors: 0,
  };

  function getRoom(matchId) {
    if (!rooms.has(matchId)) {
      rooms.set(matchId, new Set());
    }
    return rooms.get(matchId);
  }

  function safeSend(ws, dataString, onWritten = null) {
    if (ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(dataString, (error) => {
        if (error) {
          metrics.sendErrors += 1;
          return;
        }
        metrics.framesSent += 1;
        metrics.bytesSent += Buffer.byteLength(dataString);
        onWritten?.();
      });
      return true;
    } catch {
      metrics.sendErrors += 1;
      return false;
    }
  }

  function deliverEventToClient(client, event) {
    if (event.type === 'ball') {
      const seq = Number(event.seq);
      if (client.replaying) {
        client.liveBuffer.push(event);
        return;
      }
      if (seq <= client.lastSentSeq) {
        return; // Deduplicate strictly
      }
      client.lastSentSeq = seq;
    }

    safeSend(
      client.ws,
      event._serialized || JSON.stringify(event),
      event.type === 'ball' ? () => { metrics.liveBallDeliveries += 1; } : null
    );
  }

  // Subscribe to Redis / memory pub/sub channels for cross-instance fan-out (G1)
  const unsubscribePromise = pubsub.subscribe('krikbuzz:events', (event) => {
    const room = rooms.get(event.matchId);
    if (!room || room.size === 0) return;

    // Pre-serialize ONCE per broadcast for ultra-low latency across 50-1000+ sockets
    metrics.broadcasts += 1;
    if (event.type === 'ball') metrics.ballBroadcasts += 1;
    const serialized = JSON.stringify(event);
    const wrapped = { ...event, _serialized: serialized };

    for (const client of room) {
      deliverEventToClient(client, wrapped);
    }
  });

  function rejectUpgrade(socket, status, message) {
    const body = message;
    const statusText = status === 404 ? 'Not Found' : 'Bad Request';
    socket.end(
      `HTTP/1.1 ${status} ${statusText}\r\n` +
      'Connection: close\r\n' +
      'Content-Type: text/plain; charset=utf-8\r\n' +
      `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n` +
      body
    );
  }

  // Handle HTTP -> WS upgrade cleanly at /ws
  server.on('upgrade', (req, socket, head) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws') {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
      }

      const matchId = url.searchParams.get('matchId') || 'demo';
      const match = db.getMatch(matchId);
      if (!match) {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
      }

      const sinceValues = url.searchParams.getAll('since');
      let sinceSeq = null;
      if (sinceValues.length > 1) {
        rejectUpgrade(socket, 400, 'since must appear at most once');
        return;
      }
      if (sinceValues.length === 1) {
        const raw = sinceValues[0];
        if (
          !/^(0|[1-9]\d*)$/.test(raw) ||
          !Number.isSafeInteger(Number(raw)) ||
          Number(raw) > match.lastSeq
        ) {
          rejectUpgrade(socket, 400, 'since must be a non-negative safe integer not greater than the latest sequence');
          return;
        }
        sinceSeq = Number(raw);
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req, { matchId, sinceSeq });
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws, _req, { matchId, sinceSeq }) => {
    const room = getRoom(matchId);
    const client = {
      ws,
      matchId,
      replaying: true,
      liveBuffer: [],
      lastSentSeq: sinceSeq !== null ? sinceSeq : 0,
    };

    // Register FIRST so any live ball broadcast during replay goes into liveBuffer
    room.add(client);

    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'ping') {
          safeSend(ws, JSON.stringify({ type: 'pong', ts: Date.now() }));
        }
      } catch {
        // ignore malformed client frames
      }
    });

    ws.on('close', () => {
      room.delete(client);
      if (room.size === 0) rooms.delete(matchId);
    });

    ws.on('error', () => {
      room.delete(client);
      if (room.size === 0) rooms.delete(matchId);
    });

    // Perform gapless replay strictly in seq order BEFORE switching to live delivery
    try {
      const match = db.getMatch(matchId);
      const cycleBalls = db.getCycleBalls(matchId, match.cycle);
      const state = computeMatchState(match, cycleBalls);

      if (sinceSeq !== null) {
        // Replay in bounded pages. A single capped query can silently leave a
        // gap for clients that were offline longer than the first page.
        const replayPageSize = 500;
        let cursor = sinceSeq;
        while (true) {
          const page = db.getBallsSince(matchId, cursor, replayPageSize);
          if (page.length === 0) break;

          for (const ball of page) {
            if (ball.seq <= client.lastSentSeq) continue;
            safeSend(
              ws,
              JSON.stringify({
                type: 'ball',
                ...ball,
                replay: true,
              }),
              () => { metrics.replayedBallDeliveries += 1; }
            );
            client.lastSentSeq = ball.seq;
            cursor = ball.seq;
          }

          // The store returns ascending sequence order. A short page means
          // there was no more persisted history at the time of this query.
          if (page.length < replayPageSize) break;
        }
      } else {
        client.lastSentSeq = match.lastSeq;
      }

      // Send initial snapshot for UI hydration (after replay or immediately)
      const recentChat = db.getRecentChatMessages(matchId, 40);
      safeSend(
        ws,
        JSON.stringify({
          type: 'snapshot',
          match: { ...match, ...state },
          // Advertise only the sequence already delivered before buffered live events.
          // Otherwise clients advance their cursor past buffered balls and discard them.
          lastSeq: client.lastSentSeq,
          leaderboard: db.getLeaderboard(matchId),
          chatHistory: recentChat,
          inningsSummaries: db.getInningsSummaries(matchId, match.cycle),
          replayed: sinceSeq !== null,
        })
      );

      // Flush any live balls buffered during replay, strictly ordered & deduplicated
      client.liveBuffer.sort((a, b) => Number(a.seq) - Number(b.seq));
      for (const buffered of client.liveBuffer) {
        if (buffered.type === 'ball' && Number(buffered.seq) <= client.lastSentSeq) {
          continue;
        }
        if (buffered.type === 'ball') {
          client.lastSentSeq = Number(buffered.seq);
        }
        safeSend(
          ws,
          buffered._serialized || JSON.stringify(buffered),
          buffered.type === 'ball' ? () => { metrics.liveBallDeliveries += 1; } : null
        );
      }
      client.liveBuffer = [];
      client.replaying = false;
    } catch (err) {
      metrics.replayErrors += 1;
      console.error('[WS Replay Error]', err.message);
      client.replaying = false;
    }
  });

  // Heartbeat to prune dead mobile sockets
  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const client of room) {
        if (client.ws.isAlive === false) {
          client.ws.terminate();
          room.delete(client);
          continue;
        }
        client.ws.isAlive = false;
        client.ws.ping();
      }
    }
  }, 25000);
  heartbeat.unref?.();

  async function broadcast(event) {
    // Strip internal helper if accidentally attached
    const clean = { ...event };
    delete clean._serialized;
    await pubsub.publish('krikbuzz:events', clean);
  }

  function getConnectedCount(matchId = null) {
    if (matchId) return rooms.get(matchId)?.size || 0;
    let total = 0;
    for (const r of rooms.values()) total += r.size;
    return total;
  }

  function getMetrics() {
    const connectionsByMatch = {};
    for (const [matchId, room] of rooms) connectionsByMatch[matchId] = room.size;
    return {
      ...metrics,
      uptimeSeconds: Math.floor((Date.now() - metrics.startedAt) / 1000),
      connectedClients: getConnectedCount(),
      activeMatches: rooms.size,
      connectionsByMatch,
    };
  }

  async function close() {
    clearInterval(heartbeat);
    const unsub = await unsubscribePromise;
    unsub?.();
    for (const room of rooms.values()) {
      for (const client of room) {
        client.ws.close(1001, 'Server shutting down');
      }
    }
    rooms.clear();
    await new Promise((resolve) => wss.close(resolve));
  }

  // The caller must await readiness before accepting traffic, especially when
  // Redis subscription setup is asynchronous. Otherwise the first live events
  // can be published before this instance has joined the channel.
  return { broadcast, getConnectedCount, getMetrics, close, ready: unsubscribePromise };
}
