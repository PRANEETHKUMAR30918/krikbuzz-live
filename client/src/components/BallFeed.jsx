import React from 'react';
import { Sparkles } from 'lucide-react';

function ballBadge(ball) {
  if (ball.isWicket) return { label: 'W', cls: 'bg-rose-500 text-white border-rose-400' };
  if (ball.extraType === 'wide') {
    return {
      label: ball.totalRuns > 1 ? `${ball.totalRuns}Wd` : 'Wd',
      cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    };
  }
  if (ball.extraType === 'noball') {
    return {
      label: ball.batterRuns > 0 ? `${ball.batterRuns}Nb` : 'Nb',
      cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    };
  }
  if (ball.extraType === 'bye') {
    return { label: `${ball.totalRuns}B`, cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40' };
  }
  if (ball.extraType === 'legbye') {
    return { label: `${ball.totalRuns}Lb`, cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40' };
  }
  if (ball.totalRuns === 6) return { label: '6', cls: 'bg-purple-500 text-white border-purple-400' };
  if (ball.totalRuns === 4) return { label: '4', cls: 'bg-amber-400 text-pitch-950 border-amber-300' };
  if (ball.totalRuns === 0) return { label: '0', cls: 'bg-slate-800 text-slate-400 border-slate-700' };
  return { label: String(ball.totalRuns), cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' };
}

export function BallFeed({ balls, loading, hasOlderBalls = false, loadingOlderBalls = false, olderBallsError = '', onLoadOlder }) {
  if (loading && balls.length === 0) {
    return (
      <div className="space-y-2.5 p-3">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-16 animate-pulse rounded-xl bg-pitch-900 border border-slate-800" />
        ))}
      </div>
    );
  }

  if (balls.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center">
        <p className="text-sm font-semibold text-slate-300">Waiting for the first delivery</p>
        <p className="mt-1 text-xs text-slate-500">
          Balls appear here in real time with grounded AI commentary.
        </p>
      </div>
    );
  }

  return (
    <div
      role="feed"
      aria-label="Ball-by-ball commentary"
      aria-live="polite"
      className="space-y-2 max-h-[520px] overflow-y-auto pr-1"
    >
      {balls.map((ball) => {
        const badge = ballBadge(ball);
        const isBig = ball.isWicket || ball.totalRuns >= 4;
        return (
          <article
            key={`${ball.id || ball.seq}`}
            className={`animate-ball-pop flex items-start gap-3 rounded-xl border p-3 transition ${
              ball.isWicket
                ? 'border-rose-500/40 bg-rose-500/10'
                : ball.totalRuns === 6
                  ? 'border-purple-500/30 bg-purple-500/10'
                  : ball.totalRuns === 4
                    ? 'border-amber-500/30 bg-amber-500/10'
                    : 'border-slate-800/80 bg-pitch-900/80'
            }`}
          >
            <div className="flex flex-col items-center shrink-0 gap-1">
              <span
                className={`inline-flex h-8 min-w-[32px] items-center justify-center rounded-full border px-1.5 font-mono text-xs font-black ${badge.cls}`}
              >
                {badge.label}
              </span>
              <span className="font-mono text-[10px] text-slate-500">
                {ball.over - 1}.{Math.min(6, ball.ballInOver)}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400">
                <span className="font-semibold text-slate-200">{ball.bowler}</span>
                <span>to</span>
                <span className="font-semibold text-slate-200">{ball.batter}</span>
                <span className="ml-auto font-mono text-[10px] text-slate-500">
                  #{ball.seq}
                </span>
              </div>

              <p
                className={`mt-1 text-xs sm:text-[13px] leading-relaxed ${
                  isBig ? 'text-white font-medium' : 'text-slate-300'
                }`}
              >
                {ball.commentary}
              </p>

              <div className="mt-1.5 flex items-center gap-2 text-[10px] text-slate-500">
                <span>Inn {ball.innings}</span>
                {ball.aiGenerated && (
                  <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-1.5 py-0.5 text-sky-300">
                    <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                    AI
                  </span>
                )}
                {ball.replay && (
                  <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                    Replayed
                  </span>
                )}
              </div>
            </div>
          </article>
        );
      })}
      {olderBallsError && <p role="alert" className="text-center text-xs text-rose-300">{olderBallsError}</p>}
      {hasOlderBalls && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={onLoadOlder}
            disabled={loadingOlderBalls}
            className="rounded-lg border border-slate-700 bg-pitch-900 px-4 py-2 text-xs font-semibold text-slate-300 transition hover:border-emerald-500/60 hover:text-white disabled:cursor-wait disabled:opacity-60"
          >
            {loadingOlderBalls ? 'Loading older deliveries…' : 'Load older deliveries'}
          </button>
        </div>
      )}
    </div>
  );
}
