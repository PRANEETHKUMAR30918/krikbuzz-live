import React from 'react';
import { Bell, BellOff, LogOut, Radio, Shield, User, WifiOff, RefreshCw, Volume2, VolumeX, Sun, Moon } from 'lucide-react';

export function Header({
  matches,
  selectedMatchId,
  onSelectMatch,
  connectionState,
  user,
  onOpenAuth,
  onLogout,
  notifSupported,
  notifEnabled,
  notifPushEnabled,
  notifPushError,
  onToggleNotif,
  soundEnabled = false,
  onToggleSound,
  theme = 'dark',
  onToggleTheme,
}) {
  const statusMeta = {
    live: {
      label: 'LIVE',
      dot: 'bg-emerald-400 animate-pulse',
      pill: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      icon: Radio,
    },
    connecting: {
      label: 'SYNCING',
      dot: 'bg-amber-400 animate-ping',
      pill: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      icon: RefreshCw,
    },
    reconnecting: {
      label: 'CATCHING UP',
      dot: 'bg-amber-400 animate-pulse',
      pill: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      icon: RefreshCw,
    },
    offline: {
      label: 'OFFLINE',
      dot: 'bg-rose-400',
      pill: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
      icon: WifiOff,
    },
  }[connectionState] || {
    label: 'SYNCING',
    dot: 'bg-slate-400',
    pill: 'bg-slate-800 text-slate-300 border-slate-700',
    icon: Radio,
  };

  const StatusIcon = statusMeta.icon;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-pitch-950/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
        {/* Brand */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-cyan-500 text-pitch-950 font-black text-sm shadow-lg shadow-emerald-500/20">
            KB
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-white leading-none truncate">
              Krikbuzz <span className="text-emerald-400">Live</span>
            </h1>
            <p className="hidden sm:block text-[11px] text-slate-400 mt-0.5">
              Real-time AI Match Centre
            </p>
          </div>
        </div>

        {/* Match selector */}
        <div className="hidden md:flex items-center gap-1.5 rounded-xl bg-pitch-900 p-1 border border-slate-800">
          {matches.map((m) => {
            const active = m.id === selectedMatchId;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMatch(m.id)}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                  active
                    ? 'bg-slate-800 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {m.status === 'live' && (
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                )}
                <span>{m.teamA.shortName} vs {m.teamB.shortName}</span>
              </button>
            );
          })}
        </div>

        {/* Right controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-pressed={theme === 'light'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="rounded-lg border border-slate-800 bg-pitch-900 p-1.5 text-slate-400 transition hover:text-white"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
          </button>

          <span
            role="status"
            aria-live="polite"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] sm:text-[11px] font-bold tracking-wider ${statusMeta.pill}`}
          >
            <StatusIcon className="h-3 w-3 hidden sm:inline" aria-hidden="true" />
            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
            {statusMeta.label}
          </span>

          {notifSupported && (
            <button
              type="button"
              onClick={onToggleNotif}
              aria-label={notifEnabled ? 'Disable wicket notifications' : 'Enable wicket notifications'}
              title={notifPushError || (notifEnabled ? (notifPushEnabled ? 'Background wicket push ON' : 'Foreground wicket alerts ON') : 'Enable wicket push alerts')}
              className={`rounded-lg border p-1.5 transition ${
                notifEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-800 bg-pitch-900 text-slate-400 hover:text-white'
              }`}
            >
              {notifEnabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleSound}
            aria-label={soundEnabled ? 'Disable match sounds' : 'Enable match sounds'}
            aria-pressed={soundEnabled}
            title={soundEnabled ? 'Boundary and wicket sounds on' : 'Turn on boundary and wicket sounds'}
            className={`rounded-lg border p-1.5 transition ${soundEnabled ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' : 'border-slate-800 bg-pitch-900 text-slate-400 hover:text-white'}`}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" aria-hidden="true" /> : <VolumeX className="h-4 w-4" aria-hidden="true" />}
          </button>

          {user ? (
            <div className="flex items-center gap-1.5">
              <span className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-pitch-900 px-2.5 py-1 text-xs font-medium text-slate-200">
                {user.role === 'admin' ? (
                  <Shield className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                ) : (
                  <User className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                )}
                <span className="max-w-[100px] truncate">{user.name}</span>
              </span>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Log out"
                title="Log out"
                className="rounded-lg border border-slate-800 bg-pitch-900 p-1.5 text-slate-400 hover:text-rose-300 hover:border-rose-500/30 transition"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-pitch-950 hover:bg-emerald-400 transition shadow-sm"
            >
              Sign in
            </button>
          )}
        </div>
      </div>

      {/* Mobile match switcher */}
      {matches.length > 1 && (
        <div className="flex md:hidden gap-1.5 overflow-x-auto px-3 pb-2">
          {matches.map((m) => {
            const active = m.id === selectedMatchId;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMatch(m.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                  active
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                    : 'border-slate-800 bg-pitch-900 text-slate-400'
                }`}
              >
                {m.status === 'live' && (
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                )}
                {m.teamA.shortName} vs {m.teamB.shortName}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
}
