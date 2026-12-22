import React, { useState } from 'react';
import { Pause, Play, Shield, Zap } from 'lucide-react';

export function AdminControls({ match, onSimulate }) {
  const [busy, setBusy] = useState(false);

  async function trigger(payload) {
    if (busy) return;
    setBusy(true);
    try {
      await onSimulate(payload);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 mr-1">
          <Shield className="h-3.5 w-3.5" aria-hidden="true" />
          Admin Controls:
        </span>

        <button
          type="button"
          disabled={busy}
          onClick={() => trigger({ action: 'ball' })}
          className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
        >
          <Zap className="h-3 w-3 text-emerald-400" /> +1 Ball
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => trigger({ runs: 4 })}
          className="rounded-lg bg-amber-500/20 border border-amber-400/40 px-2 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-500/30 disabled:opacity-50"
        >
          Four
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => trigger({ runs: 6 })}
          className="rounded-lg bg-purple-500/20 border border-purple-400/40 px-2 py-1 text-[11px] font-bold text-purple-200 hover:bg-purple-500/30 disabled:opacity-50"
        >
          Six
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => trigger({ isWicket: true, wicketType: 'caught' })}
          className="rounded-lg bg-rose-500/20 border border-rose-400/40 px-2 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/30 disabled:opacity-50"
        >
          Wicket
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => trigger({ extraType: 'wide', runs: 1 })}
          className="rounded-lg bg-sky-500/20 border border-sky-400/40 px-2 py-1 text-[11px] font-bold text-sky-200 hover:bg-sky-500/30 disabled:opacity-50"
        >
          Wide
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            trigger({ action: match.status === 'live' ? 'pause' : 'resume' })
          }
          className="ml-auto inline-flex items-center gap-1 rounded-lg bg-pitch-900 border border-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:text-white"
        >
          {match.status === 'live' ? (
            <>
              <Pause className="h-3 w-3" /> Pause
            </>
          ) : (
            <>
              <Play className="h-3 w-3" /> Resume
            </>
          )}
        </button>
      </div>
    </div>
  );
}
