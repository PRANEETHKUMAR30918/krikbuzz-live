import React from 'react';
import { Activity, Flame, Trophy } from 'lucide-react';

function badgeStyle(ball) {
  if (ball.isWicket || ball.label === 'W') {
    return 'bg-rose-500 text-white border-rose-400 shadow-sm shadow-rose-500/30';
  }
  if (ball.label === '6') {
    return 'bg-purple-500 text-white border-purple-400 shadow-sm shadow-purple-500/30';
  }
  if (ball.label === '4') {
    return 'bg-amber-400 text-pitch-950 border-amber-300 shadow-sm shadow-amber-400/20';
  }
  if (ball.extraType) {
    return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
  }
  if (ball.label === '0') {
    return 'bg-slate-800 text-slate-400 border-slate-700';
  }
  return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
}

export function Scoreboard({ match, flashKey, isOfflineCached }) {
  if (!match) return null;

  const sc = match.scorecard || match.innings1;
  const battingTeam = match.battingTeam || match.teamA;
  const bowlingTeam = match.bowlingTeam || match.teamB;
  const recentBalls = sc?.recentBalls || [];

  return (
    <section
      key={flashKey}
      aria-label="Live scoreboard"
      aria-live="polite"
      className={`relative overflow-hidden rounded-2xl border border-slate-800/90 bg-gradient-to-br from-pitch-900 via-pitch-900 to-slate-900/90 p-4 sm:p-5 shadow-xl ${
        flashKey > 0 ? 'animate-score-flash' : ''
      }`}
    >
      {/* Subtle accent glow */}
      <div
        className="pointer-events-none absolute -right-20 -top-20 h-48 w-48 rounded-full opacity-15 blur-3xl"
        style={{ backgroundColor: battingTeam.color || '#10B981' }}
      />

      {/* Match meta row */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-slate-800 px-2 py-0.5 font-bold text-slate-200">
            {match.format}
          </span>
          <span className="truncate max-w-[210px] sm:max-w-none">{match.venue}</span>
        </div>
        <div className="flex items-center gap-2 font-mono text-[10px]">
          {isOfflineCached && (
            <span className="rounded-full bg-amber-500/20 border border-amber-500/30 px-2 py-0.5 text-amber-300 font-sans font-semibold">
              Cached Offline
            </span>
          )}
          <span className="text-slate-500">Match #{match.cycle || 1}</span>
          <span className="text-slate-500">Seq #{match.lastSeq || 0}</span>
        </div>
      </div>

      {/* Main score display */}
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xl" aria-hidden="true">{battingTeam.flag}</span>
            <span className="text-sm sm:text-base font-bold text-slate-200">
              {battingTeam.name}
            </span>
            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300 uppercase">
              Inn {match.innings}
            </span>
          </div>

          <div className="mt-1 flex items-baseline gap-2.5">
            <span className="font-mono text-4xl sm:text-5xl font-black tracking-tight text-white">
              {sc?.runs ?? 0}/{sc?.wickets ?? 0}
            </span>
            <span className="font-mono text-base sm:text-lg font-semibold text-slate-300">
              ({sc?.overs ?? '0.0'} / {match.maxOvers})
            </span>
          </div>

          {/* 1st innings summary chip when in 2nd innings */}
          {match.innings === 2 && (
            <p className="mt-1 text-xs text-slate-400">
              {match.teamA.flag} {match.teamA.shortName}:{' '}
              <span className="font-mono font-semibold text-slate-200">
                {match.innings1.runs}/{match.innings1.wickets}
              </span>{' '}
              ({match.innings1.overs}) · Target{' '}
              <span className="font-mono font-bold text-amber-300">{match.target}</span>
            </p>
          )}
        </div>

        {/* Rates */}
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-slate-800 bg-pitch-950/70 px-3 py-2 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              CRR
            </div>
            <div className="font-mono text-lg font-bold text-emerald-400">
              {(sc?.runRate ?? 0).toFixed(2)}
            </div>
          </div>

          {match.innings === 2 && sc?.requiredRunRate !== null && !match.resultText && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-center">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                RRR
              </div>
              <div className="font-mono text-lg font-bold text-amber-300">
                {Number(sc.requiredRunRate).toFixed(2)}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Match equation or result banner */}
      {match.resultText ? (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs sm:text-sm font-bold text-amber-200">
          <Trophy className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
          <span>{match.resultText}</span>
          {match.id === 'demo' && (
            <span className="ml-auto text-[11px] font-normal text-amber-300/80">
              Next match starting shortly…
            </span>
          )}
        </div>
      ) : match.innings === 2 && match.target !== null ? (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-sky-500/25 bg-sky-500/10 px-3 py-1.5 text-xs font-semibold text-sky-200">
          <Flame className="h-3.5 w-3.5 text-sky-400 shrink-0" aria-hidden="true" />
          <span>
            {battingTeam.shortName} need{' '}
            <strong className="font-mono text-white">{sc.runsNeeded}</strong> runs from{' '}
            <strong className="font-mono text-white">{sc.ballsRemaining}</strong> balls
          </span>
        </div>
      ) : null}

      {/* Batters & Bowler strip */}
      <div className="mt-3.5 grid grid-cols-1 gap-2 sm:grid-cols-2 border-t border-slate-800/80 pt-3">
        <div className="space-y-1">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            At the crease
          </div>
          {(sc?.currentBatters || []).length === 0 ? (
            <p className="text-xs text-slate-500">Waiting for first delivery…</p>
          ) : (
            sc.currentBatters.map((b) => (
              <div key={b.name} className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-200 truncate">
                  {b.name}
                  {b.onStrike && <span className="ml-1 text-emerald-400 font-bold">*</span>}
                </span>
                <span className="font-mono text-slate-300 shrink-0">
                  <strong className="text-white">{b.runs}</strong> ({b.balls})
                  <span className="ml-1.5 text-[10px] text-slate-500">
                    SR {Number(b.strikeRate || 0).toFixed(0)}
                  </span>
                </span>
              </div>
            ))
          )}
        </div>

        <div className="space-y-1 sm:border-l sm:border-slate-800/80 sm:pl-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Bowling · {bowlingTeam.shortName}
          </div>
          {sc?.currentBowler ? (
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200 truncate">
                {sc.currentBowler.name}
              </span>
              <span className="font-mono text-slate-300 shrink-0">
                <strong className="text-white">
                  {sc.currentBowler.wickets}-{sc.currentBowler.runs}
                </strong>{' '}
                ({sc.currentBowler.overs})
                <span className="ml-1.5 text-[10px] text-slate-500">
                  E {Number(sc.currentBowler.economy || 0).toFixed(1)}
                </span>
              </span>
            </div>
          ) : (
            <p className="text-xs text-slate-500">—</p>
          )}
          <div className="flex items-center gap-3 text-[11px] text-slate-400 pt-0.5">
            <span>
              P&apos;ship:{' '}
              <span className="font-mono text-slate-200">
                {sc?.partnership?.runs ?? 0} ({sc?.partnership?.balls ?? 0})
              </span>
            </span>
            <span>
              4s/6s:{' '}
              <span className="font-mono text-slate-200">
                {sc?.fours ?? 0}/{sc?.sixes ?? 0}
              </span>
            </span>
          </div>
        </div>
      </div>

      {/* Recent deliveries ticker */}
      <div className="mt-3 flex items-center gap-2 border-t border-slate-800/80 pt-3">
        <Activity className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {recentBalls.length === 0 ? (
            <span className="text-xs text-slate-500">No balls bowled yet</span>
          ) : (
            recentBalls.map((b) => (
              <span
                key={b.seq}
                title={`Over ${b.over - 1}.${b.ballInOver}`}
                className={`inline-flex h-7 min-w-[28px] shrink-0 items-center justify-center rounded-full border px-1.5 font-mono text-[11px] font-bold ${badgeStyle(
                  b
                )}`}
              >
                {b.label}
              </span>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
