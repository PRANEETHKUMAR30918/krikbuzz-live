import React from 'react';
import { Activity, Lightbulb, TrendingUp } from 'lucide-react';

export function MatchIntelligence({ data, loading }) {
  if (loading && !data) {
    return <section className="rounded-2xl border border-slate-800 bg-pitch-900 p-4 text-xs text-slate-400">Calculating match intelligence…</section>;
  }
  if (!data) return null;

  const probability = data.probability;
  return (
    <section className="rounded-2xl border border-slate-800 bg-pitch-900 p-4 space-y-3" aria-label="Match intelligence">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-white">
          <Activity className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          Match Intelligence
        </h2>
        <span className="text-[10px] text-slate-500">HEURISTIC · NOT CALIBRATED</span>
      </div>
      {probability?.available ? (
        <>
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-slate-400">{probability.battingTeam} chase probability</p>
              <p className="font-mono text-3xl font-black text-emerald-300">{probability.battingWinProbability}%</p>
            </div>
            <div className="text-right text-xs text-slate-400">
              <p>{probability.factors?.runsNeeded ?? 0} needed</p>
              <p>{probability.factors?.ballsRemaining ?? 0} balls left</p>
              <p>{probability.factors?.wicketsRemaining ?? 0} wickets left</p>
            </div>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-800" role="img" aria-label={`${probability.battingWinProbability}% estimated chance for ${probability.battingTeam}`}>
            <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${probability.battingWinProbability}%` }} />
          </div>
          {data.whatIf?.length > 0 && (
            <div className="space-y-2 pt-1">
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                <Lightbulb className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                What-if: next over scenarios
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {data.whatIf.map((scenario) => (
                  <div key={scenario.id} className="rounded-xl border border-slate-800 bg-pitch-950/70 p-2.5">
                    <p className="text-[11px] font-semibold text-slate-200">{scenario.label}</p>
                    <p className="mt-1 font-mono text-lg font-bold text-white">{scenario.battingWinProbability}%</p>
                    <p className={`text-[10px] ${scenario.probabilityChange >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {scenario.probabilityChange > 0 ? '+' : ''}{scenario.probabilityChange} pts · {scenario.runs} runs{scenario.wickets ? ', 1 wicket' : ''}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <p className="text-xs text-slate-400">{probability?.reason || 'Match intelligence is not available yet.'}</p>
      )}
      <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-500">
        <TrendingUp className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
        {data.disclaimer}
      </p>
    </section>
  );
}
