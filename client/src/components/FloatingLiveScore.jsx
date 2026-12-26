import React from 'react';
import { Radio } from 'lucide-react';

export function FloatingLiveScore({ matches = [], onOpenMatch }) {
  const match = matches.find((item) => item.status === 'live');
  if (!match) return null;
  const score = match.scorecard || match.innings1;
  return (
    <button
      type="button"
      onClick={() => onOpenMatch?.(match.id)}
      aria-label={`Open live score: ${match.teamA?.shortName || 'Team A'} versus ${match.teamB?.shortName || 'Team B'}`}
      className="fixed bottom-5 right-3 z-40 flex max-w-[calc(100vw-1.5rem)] items-center gap-3 rounded-2xl border border-emerald-500/40 bg-pitch-900/95 px-3 py-2.5 text-left shadow-2xl shadow-black/40 backdrop-blur-md transition hover:border-emerald-400 sm:bottom-6 sm:right-6"
    >
      <span className="relative flex h-2.5 w-2.5 shrink-0">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-1 text-[9px] font-black uppercase tracking-wider text-emerald-300"><Radio className="h-3 w-3" /> Live score</span>
        <span className="mt-0.5 block truncate text-[11px] font-bold text-white">{match.teamA?.shortName || 'Team A'} vs {match.teamB?.shortName || 'Team B'}</span>
        <span className="block font-mono text-[11px] text-slate-300">{score ? `${score.runs ?? 0}/${score.wickets ?? 0} · ${score.overs || '0.0'} ov` : 'Match in progress'}</span>
      </span>
      <span className="shrink-0 text-[10px] font-bold text-emerald-300">Open →</span>
    </button>
  );
}
