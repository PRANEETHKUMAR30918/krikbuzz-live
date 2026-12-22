import React, { useState } from 'react';

function InningsTable({ team, sc }) {
  if (!sc || (sc.batting.length === 0 && sc.bowling.length === 0)) {
    return (
      <div className="rounded-xl border border-dashed border-slate-800 p-6 text-center text-xs text-slate-500">
        Innings has not started yet.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Batting */}
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-pitch-900">
        <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/70 px-3 py-2">
          <h3 className="text-xs font-bold text-white">
            {team.flag} {team.name} Batting
          </h3>
          <span className="font-mono text-xs font-bold text-emerald-400">
            {sc.runs}/{sc.wickets} ({sc.overs})
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800/80 text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3 py-2">Batter</th>
                <th className="px-2 py-2 text-right">R</th>
                <th className="px-2 py-2 text-right">B</th>
                <th className="px-2 py-2 text-right">4s</th>
                <th className="px-2 py-2 text-right">6s</th>
                <th className="px-3 py-2 text-right">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {sc.batting.map((b) => (
                <tr key={b.name} className="hover:bg-slate-800/30">
                  <td className="px-3 py-2">
                    <div className="font-medium text-slate-200">{b.name}</div>
                    <div className="text-[10px] text-slate-500">{b.dismissal}</div>
                  </td>
                  <td className="px-2 py-2 text-right font-mono font-bold text-white">{b.runs}</td>
                  <td className="px-2 py-2 text-right font-mono text-slate-400">{b.balls}</td>
                  <td className="px-2 py-2 text-right font-mono text-slate-400">{b.fours}</td>
                  <td className="px-2 py-2 text-right font-mono text-slate-400">{b.sixes}</td>
                  <td className="px-3 py-2 text-right font-mono text-slate-300">
                    {Number(b.strikeRate || 0).toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap justify-between gap-2 border-t border-slate-800/80 bg-pitch-950/40 px-3 py-2 text-[11px] text-slate-400">
          <span>
            Extras: <strong className="font-mono text-slate-200">{sc.extras.total}</strong>{' '}
            (w {sc.extras.wides}, nb {sc.extras.noballs}, b {sc.extras.byes}, lb {sc.extras.legbyes})
          </span>
          <span>
            Dot balls: <strong className="font-mono text-slate-200">{sc.dotBalls}</strong>
          </span>
        </div>
      </div>

      {/* Bowling */}
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-pitch-900">
        <div className="border-b border-slate-800 bg-slate-900/70 px-3 py-2">
          <h3 className="text-xs font-bold text-white">Bowling</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800/80 text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3 py-2">Bowler</th>
                <th className="px-2 py-2 text-right">O</th>
                <th className="px-2 py-2 text-right">R</th>
                <th className="px-2 py-2 text-right">W</th>
                <th className="px-3 py-2 text-right">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/50">
              {sc.bowling.map((bw) => (
                <tr key={bw.name} className="hover:bg-slate-800/30">
                  <td className="px-3 py-2 font-medium text-slate-200">{bw.name}</td>
                  <td className="px-2 py-2 text-right font-mono text-slate-400">{bw.overs}</td>
                  <td className="px-2 py-2 text-right font-mono text-slate-300">{bw.runs}</td>
                  <td className="px-2 py-2 text-right font-mono font-bold text-emerald-400">{bw.wickets}</td>
                  <td className="px-3 py-2 text-right font-mono text-slate-300">
                    {Number(bw.economy || 0).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Over-by-over summary */}
      {sc.oversSummary.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-pitch-900 p-3">
          <h3 className="text-xs font-bold text-white mb-2">Over Summary</h3>
          <div className="space-y-1.5">
            {sc.oversSummary.map((ov) => (
              <div
                key={ov.over}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-pitch-950/60 px-2.5 py-1.5 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-slate-200">Ov {ov.over}</span>
                  <span className="text-[11px] text-slate-400">{ov.bowler}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[11px] text-slate-300">
                    {ov.balls.join(' ')}
                  </span>
                  <span className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-400">
                    {ov.runs}r
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Fall of wickets */}
      {sc.fallOfWickets.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-pitch-900 p-3">
          <h3 className="text-xs font-bold text-white mb-1.5">Fall of Wickets</h3>
          <div className="flex flex-wrap gap-1.5">
            {sc.fallOfWickets.map((f) => (
              <span
                key={f.wicketNumber}
                className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-2 py-1 text-[11px] text-rose-200"
              >
                <strong>{f.wicketNumber}-{f.runs}</strong> {f.batter} ({f.over})
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function ScorecardTab({ match }) {
  const [selectedInn, setSelectedInn] = useState(match?.innings || 1);
  if (!match) return null;

  const activeInn =
    selectedInn === 2 && match.innings2?.batting?.length > 0 ? 2 : selectedInn;

  return (
    <div className="space-y-3">
      <div className="flex gap-1.5 rounded-xl bg-pitch-900 p-1 border border-slate-800 w-fit">
        <button
          type="button"
          onClick={() => setSelectedInn(1)}
          className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
            activeInn === 1 ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {match.teamA.shortName} Inn 1
        </button>
        <button
          type="button"
          onClick={() => setSelectedInn(2)}
          className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
            activeInn === 2 ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {match.teamB.shortName} Inn 2
        </button>
      </div>

      <InningsTable
        team={activeInn === 1 ? match.teamA : match.teamB}
        sc={activeInn === 1 ? match.innings1 : match.innings2}
      />
    </div>
  );
}
