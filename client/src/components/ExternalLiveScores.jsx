import React, { useEffect, useState } from 'react';
import { Radio } from 'lucide-react';
import { api } from '../api.js';
export function ExternalLiveScores() {
  const [state, setState] = useState({ matches: [], loading: true, stale: false, error: '' });
  useEffect(() => {
    let cancelled = false;
    let timer;
    async function load() {
      try {
        const result = await api.getExternalLiveScores();
        if (!cancelled) setState({ ...result, loading: false, error: '' });
      } catch (error) {
        if (!cancelled) setState((current) => ({ ...current, loading: false, error: error.message || 'External scores are unavailable' }));
      }
    }
    load();
    timer = window.setInterval(load, 60000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, []);
  const matches = state.matches || [];
  return (
    <section className="mt-7 rounded-2xl border border-slate-800 bg-pitch-900/80 p-4" aria-label="External live cricket scores">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><p className="text-[10px] font-black uppercase tracking-[0.18em] text-emerald-400">External live data</p><h2 className="mt-1 text-lg font-black text-white">Live cricket around the world</h2><p className="mt-1 text-[11px] text-slate-400">Independent provider scores · refreshed about every 60 seconds</p></div>
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-emerald-300"><Radio className="h-3 w-3" /> SportScore feed</span>
      </div>
      {state.stale && <p className="mt-3 text-[11px] text-amber-300">Showing the last successful provider response; live refresh is delayed.</p>}
      {state.error && matches.length === 0 && <p className="mt-3 text-xs text-slate-400">External scores are temporarily unavailable. Your local match centre remains available.</p>}
      {state.loading && matches.length === 0 && <p className="mt-3 text-xs text-slate-500">Loading external live scores…</p>}
      {!state.loading && !state.error && matches.length === 0 && <p className="mt-3 text-xs text-slate-500">No external live matches are being reported right now.</p>}
      {matches.length > 0 && <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
        {matches.slice(0, 8).map((match) => <article key={match.id} className="rounded-xl border border-slate-800 bg-slate-950/60 p-3">
          <div className="flex items-start justify-between gap-2"><p className="min-w-0 truncate text-[10px] font-semibold uppercase tracking-wider text-slate-500">{match.competition || 'Cricket'} · {match.venue || 'Venue unavailable'}</p><span className="shrink-0 text-[9px] font-black uppercase text-emerald-300">{match.statusLabel}</span></div>
          <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div className="min-w-0"><p className="truncate text-xs font-bold text-slate-200">{match.home.name}</p><p className="mt-1 font-mono text-lg font-black text-white">{match.home.scoreText || '—'}</p><p className="text-[10px] text-slate-500">{match.home.overs ? match.home.overs + ' ov' : ''}</p></div>
            <span className="text-[9px] font-bold text-slate-600">VS</span>
            <div className="min-w-0 text-right"><p className="truncate text-xs font-bold text-slate-200">{match.away.name}</p><p className="mt-1 font-mono text-lg font-black text-white">{match.away.scoreText || '—'}</p><p className="text-[10px] text-slate-500">{match.away.overs ? match.away.overs + ' ov' : ''}</p></div>
          </div>
          {match.resultText && <p className="mt-2 text-[11px] text-emerald-300">{match.resultText}</p>}
          <p className="mt-2 border-t border-slate-800 pt-2 text-[9px] text-slate-500">External score only · no verified ball-by-ball replay in this feed</p>
        </article>)}
      </div>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3 text-[10px] text-slate-500"><span>{state.updatedAt ? 'Updated ' + new Date(state.updatedAt).toLocaleTimeString() : 'Waiting for provider data'}</span><a href="https://sportscore.com/developers/cricket-api/" target="_blank" rel="noreferrer" className="font-bold text-emerald-300 underline underline-offset-2">Powered by SportScore</a></div>
    </section>
  );
}
