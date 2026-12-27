import { useEffect, useRef, useState } from 'react';

/**
 * WebSocket hook with automatic exponential-backoff reconnect,
 * lastSeq tracking, and gapless replay via /ws?matchId=<id>&since=<seq>.
 */
export function useMatchSocket({
  matchId,
  enabled = false,
  initialSeq = null,
  onSnapshot,
  onBall,
  onCorrection,
  onCommentaryUpdate,
  onChat,
  onLeaderboard,
  onPoll,
  onInningsSummary,
  onCycleReset,
  onStatus,
}) {
  const [connectionState, setConnectionState] = useState('connecting');
  const [replayedCount, setReplayedCount] = useState(0);

  const lastSeqRef = useRef(0);
  const callbacksRef = useRef({});
  callbacksRef.current = {
    onSnapshot,
    onBall,
    onCorrection,
    onCommentaryUpdate,
    onChat,
    onLeaderboard,
    onPoll,
    onInningsSummary,
    onCycleReset,
    onStatus,
  };

  useEffect(() => {
    if (
      !matchId ||
      !enabled ||
      !Number.isSafeInteger(initialSeq) ||
      initialSeq < 0
    ) return;

    let closedByUser = false;
    let ws = null;
    let reconnectTimer = null;
    let attempt = 0;
    let hasConnectedOnce = false;
    lastSeqRef.current = initialSeq;

    function buildWsUrl() {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const base = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}`;
      // Always send the bootstrap cursor, including zero. This closes the
      // initial-load race as well as preserving reconnect replay semantics.
      return `${base}&since=${lastSeqRef.current}`;
    }

    function connect() {
      if (closedByUser) return;
      setConnectionState(hasConnectedOnce ? 'reconnecting' : 'connecting');

      const socket = new WebSocket(buildWsUrl());
      ws = socket;

      socket.onopen = () => {
        attempt = 0;
        hasConnectedOnce = true;
        setConnectionState('live');
      };

      socket.onmessage = (event) => {
        // Ignore frames from a socket belonging to a previously selected match.
        if (closedByUser || ws !== socket) return;

        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        const eventMatchId = msg.matchId || msg.match?.id;
        if (eventMatchId && eventMatchId !== matchId) return;

        if (msg.type === 'ball') {
          const seq = Number(msg.seq);
          if (seq <= lastSeqRef.current) {
            return; // client-side dedup safety net
          }
          lastSeqRef.current = seq;
          if (msg.replay) {
            setReplayedCount((c) => c + 1);
          }
          callbacksRef.current.onBall?.(msg);
          return;
        }

        if (msg.type === 'snapshot') {
          if (Number(msg.lastSeq) > lastSeqRef.current) {
            lastSeqRef.current = Number(msg.lastSeq);
          }
          callbacksRef.current.onSnapshot?.(msg);
          return;
        }

        if (msg.type === 'score_correction') {
          callbacksRef.current.onCorrection?.(msg);
        } else if (msg.type === 'commentary_update') {
          callbacksRef.current.onCommentaryUpdate?.(msg);
        } else if (msg.type === 'chat') {
          callbacksRef.current.onChat?.(msg.message);
        } else if (msg.type === 'leaderboard') {
          callbacksRef.current.onLeaderboard?.(msg.leaderboard, msg.settled);
        } else if (msg.type === 'poll_update') {
          callbacksRef.current.onPoll?.(msg.poll);
        } else if (msg.type === 'innings_summary') {
          callbacksRef.current.onInningsSummary?.(msg.inningsSummary);
        } else if (msg.type === 'cycle_reset') {
          callbacksRef.current.onCycleReset?.(msg);
        } else if (msg.type === 'status') {
          callbacksRef.current.onStatus?.(msg.status);
        }
      };

      socket.onclose = () => {
        if (closedByUser) return;
        setConnectionState(navigator.onLine ? 'reconnecting' : 'offline');
        const delay = Math.min(8000, 600 * Math.pow(1.6, attempt));
        attempt += 1;
        reconnectTimer = setTimeout(connect, delay);
      };

      socket.onerror = () => {
        // onclose will trigger reconnect
      };
    }

    const handleOnline = () => {
      if (!closedByUser && (!ws || ws.readyState === WebSocket.CLOSED)) {
        clearTimeout(reconnectTimer);
        attempt = 0;
        connect();
      }
    };

    const handleOffline = () => {
      setConnectionState('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    connect();

    return () => {
      closedByUser = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [matchId, enabled, initialSeq]);

  return { connectionState, replayedCount, lastSeqRef };
}
