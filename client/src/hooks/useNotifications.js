import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';

const PREF_KEY = 'krikbuzz_wicket_alerts';

function applicationServerKey(value) {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (character) => character.charCodeAt(0));
}

async function registerBackgroundPush(matchId) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  const config = await api.getPushPublicKey();
  if (!config.enabled || !config.publicKey) return false;
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey(config.publicKey),
    });
  }
  await api.subscribePush(matchId, subscription.toJSON());
  return true;
}

export function useNotifications(user, matchId) {
  const supported = typeof window !== 'undefined' && 'Notification' in window;
  const [enabled, setEnabled] = useState(() => {
    if (!supported) return false;
    try {
      return localStorage.getItem(PREF_KEY) === 'true' && Notification.permission === 'granted';
    } catch {
      return false;
    }
  });
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushError, setPushError] = useState('');

  useEffect(() => {
    if (!supported) return;
    if (enabled && Notification.permission !== 'granted') {
      setEnabled(false);
      setPushEnabled(false);
    }
  }, [supported, enabled]);

  // Re-associate an existing browser subscription with the currently selected
  // match after a reload or match switch. Server-side delivery is user-scoped.
  useEffect(() => {
    let cancelled = false;
    if (!enabled || !user?.id || !matchId || !('serviceWorker' in navigator)) {
      setPushEnabled(false);
      return undefined;
    }
    registerBackgroundPush(matchId)
      .then((active) => { if (!cancelled) setPushEnabled(active); })
      .catch((error) => {
        if (!cancelled) {
          setPushEnabled(false);
          setPushError(error.message || 'Background notifications are unavailable.');
        }
      });
    return () => { cancelled = true; };
  }, [enabled, user?.id, matchId]);

  const toggle = useCallback(async () => {
    if (!supported) return false;
    if (enabled) {
      setEnabled(false);
      setPushEnabled(false);
      setPushError('');
      localStorage.setItem(PREF_KEY, 'false');
      try {
        const registration = await navigator.serviceWorker?.getRegistration();
        const subscription = await registration?.pushManager?.getSubscription();
        if (subscription) {
          if (user?.id) await api.unsubscribePush(subscription.endpoint).catch(() => {});
          await subscription.unsubscribe();
        }
      } catch {
        // Local notifications are disabled even if remote unsubscribe is offline.
      }
      return false;
    }
    const permission = Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();
    const granted = permission === 'granted';
    setEnabled(granted);
    localStorage.setItem(PREF_KEY, String(granted));
    setPushError('');
    if (granted && user?.id && matchId) {
      try {
        const active = await registerBackgroundPush(matchId);
        setPushEnabled(active);
      } catch (error) {
        setPushEnabled(false);
        setPushError(error.message || 'Could not enable background push.');
      }
    }
    return granted;
  }, [supported, enabled, user?.id, matchId]);

  const notifyWicket = useCallback((ball, matchTitle) => {
    if (!supported || !enabled || pushEnabled || Notification.permission !== 'granted') return;
    try {
      new Notification(`WICKET! · ${matchTitle}`, {
        body: ball.commentary || `${ball.dismissedBatter || ball.batter} is out!`,
        icon: '/icon.svg',
        tag: `wicket-${ball.matchId}-${ball.seq}`,
      });
    } catch {
      // Ignore foreground notification errors in restricted contexts.
    }
  }, [supported, enabled, pushEnabled]);

  return { supported, enabled, pushEnabled, pushError, toggle, notifyWicket };
}
