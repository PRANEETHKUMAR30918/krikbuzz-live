import { useCallback, useState } from 'react';

const STORAGE_KEY = 'krikbuzz_match_sounds';

function readPreference() {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function useMatchSounds() {
  const [enabled, setEnabled] = useState(readPreference);

  const toggle = useCallback(() => {
    setEnabled((current) => {
      const next = !current;
      try {
        localStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        // Sound preference remains active for this page session.
      }
      return next;
    });
  }, []);

  const playBallEvent = useCallback((ball) => {
    if (!enabled || !ball || ball.replay) return;
    const isWicket = Boolean(ball.isWicket);
    const isSix = Number(ball.batterRuns ?? ball.runs) === 6;
    const isFour = Number(ball.batterRuns ?? ball.runs) === 4;
    if (!isWicket && !isSix && !isFour) return;

    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;

    let context;
    try {
      context = new AudioContextClass();
      const notes = isWicket ? [220, 165] : isSix ? [660, 880, 1100] : [520, 780];
      void context.resume();
      const now = context.currentTime;
      notes.forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const start = now + index * 0.105;
        oscillator.type = isWicket ? 'triangle' : 'sine';
        oscillator.frequency.setValueAtTime(frequency, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.12, start + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.17);
      });
      window.setTimeout(() => { void context.close().catch(() => {}); }, 650);
    } catch {
      if (context) void context.close().catch(() => {});
      // Audio is an optional enhancement; it must never interrupt scoring.
    }
  }, [enabled]);

  return { enabled, toggle, playBallEvent };
}
