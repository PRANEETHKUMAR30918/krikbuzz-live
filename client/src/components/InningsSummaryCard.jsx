import React from 'react';
import { Sparkles, Star } from 'lucide-react';

export function InningsSummaryCard({ summaries }) {
  if (!summaries || summaries.length === 0) return null;

  return (
    <div className="space-y-2.5">
      {summaries.map((sum) => (
        <section
          key={`${sum.cycle}-${sum.innings}`}
          aria-label={`Innings ${sum.innings} AI summary`}
          className="rounded-2xl border border-sky-500/30 bg-gradient-to-br from-sky-500/10 via-pitch-900 to-pitch-900 p-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-sky-300">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>AI Innings {sum.innings} Summary · {sum.teamName}</span>
            </div>
            <span className="font-mono text-[11px] font-bold text-slate-200">
              {sum.scoreLine}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-200 leading-relaxed">{sum.summary}</p>
          <ul className="mt-2.5 space-y-1.5">
            {(sum.highlights || []).map((hl, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2 rounded-lg bg-pitch-950/60 px-2.5 py-1.5 text-[11px] text-slate-300"
              >
                <Star className="h-3 w-3 mt-0.5 shrink-0 text-amber-400" aria-hidden="true" />
                <span>{hl}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
