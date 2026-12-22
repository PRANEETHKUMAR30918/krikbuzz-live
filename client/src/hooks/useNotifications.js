import { useCallback, useEffect, useState } from 'react';

const PREF_KEY = 'krikbuzz_wicket_alerts';

export function useNotifications() {
  const supported = typeof window !== 'undefined' && 'Notification' in window;
  const [enabled, setEnabled] = useState(() => {
    if (!supported) return false;
    try {
      return localStorage.getItem(PREF_KEY) === 'true' && Notification.permission === 'granted';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!supported) return;
    if (enabled && Notification.permission !== 'granted') {
      setEnabled(false);
    }
  }, [supported, enabled]);

  const toggle = useCallback(async () => {
    if (!supported) return false;
    if (enabled) {
      setEnabled(false);
      localStorage.setItem(PREF_KEY, 'false');
      return false;
    }
    const perm =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
    const granted = perm === 'granted';
    setEnabled(granted);
    localStorage.setItem(PREF_KEY, String(granted));
    return granted;
  }, [supported, enabled]);

  const notifyWicket = useCallback(
    (ball, matchTitle) => {
      if (!supported || !enabled || Notification.permission !== 'granted') return;
      try {
        new Notification(`WICKET! · ${matchTitle}`, {
          body: ball.commentary || `${ball.dismissedBatter || ball.batter} is out!`,
          icon: '/icon.svg',
          tag: `wicket-${ball.matchId}-${ball.seq}`,
        });
      } catch {
        // Ignore notification errors in restricted contexts
      }
    },
    [supported, enabled]
  );

  return { supported, enabled, toggle, notifyWicket };
}
