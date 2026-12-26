import React, { useState } from 'react';
import { Award, CheckCircle2, Lock, Target, Trophy } from 'lucide-react';

const BUCKETS = [
  { id: '0-5', label: '0–5 runs', hint: 'Tight over' },
  { id: '6-10', label: '6–10 runs', hint: 'Balanced' },
  { id: '11+', label: '11+ runs', hint: 'Big over' },
];

export function PredictionsPanel({
  match,
  user,
  myPredictions,
  leaderboard,
  onSubmitPrediction,
  onOpenAuth,
}) {
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const nextOver = match?.nextPredictableOver || null;

  const existingPick = nextOver
    ? myPredictions.find(
        (p) => p.innings === nextOver.innings && p.over === nextOver.over
      )
    : null;

  async function handlePick(bucket) {
    if (!user) {
      onOpenAuth();
      return;
    }
    if (!nextOver || existingPick || submitting) return;

    setSubmitting(true);
    setFeedback(null);
    try {
      await onSubmitPrediction({
        innings: nextOver.innings,
        over: nextOver.over,
        bucket,
      });
      setFeedback({
        type: 'success',
        text: `Locked in "${bucket}" for Inn ${nextOver.innings}, Over ${nextOver.over}!`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.message || 'Could not submit prediction',
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Next over prediction card */}
      <div className="rounded-2xl border border-slate-800 bg-pitch-900 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <Target className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            <span>Predict Next Over</span>
          </div>
          <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
            10 exact · 3 next
          </span>
        </div>

        {nextOver ? (
          <>
            <p className="mt-1.5 text-xs text-slate-400">
              How many runs in{' '}
              <strong className="text-white">
                Innings {nextOver.innings}, Over {nextOver.over}
              </strong>
              ? Locks on first ball.
            </p>

            <div className="mt-3 grid grid-cols-3 gap-2">
              {BUCKETS.map((b) => {
                const picked = existingPick?.bucket === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    disabled={submitting || Boolean(existingPick)}
                    onClick={() => handlePick(b.id)}
                    className={`rounded-xl border p-2.5 text-center transition ${
                      picked
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                        : existingPick
                          ? 'border-slate-800 bg-pitch-950/50 text-slate-500 cursor-not-allowed'
                          : 'border-slate-700 bg-pitch-950/70 text-slate-100 hover:border-emerald-500/60 hover:bg-emerald-500/10'
                    }`}
                  >
                    <div className="font-mono text-xs font-bold">{b.id}</div>
                    <div className="mt-0.5 text-[10px] text-slate-400">{b.hint}</div>
                    {picked && (
                      <CheckCircle2
                        className="mx-auto mt-1 h-3.5 w-3.5 text-emerald-400"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {existingPick && (
              <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-emerald-300">
                <Lock className="h-3 w-3" aria-hidden="true" />
                Picked <strong>{existingPick.bucket}</strong> for Over {nextOver.over}. Scores after over finishes.
              </p>
            )}
          </>
        ) : (
          <p className="mt-2 text-xs text-slate-400">
            All overs in this match are locked or complete.
          </p>
        )}

        {!user && (
          <button
            type="button"
            onClick={onOpenAuth}
            className="mt-3 w-full rounded-xl bg-emerald-500/15 border border-emerald-500/30 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 transition"
          >
            Sign in to save your predictions & rank up
          </button>
        )}

        {feedback && (
          <p
            role="status"
            className={`mt-2.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium ${
              feedback.type === 'success'
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
            }`}
          >
            {feedback.text}
          </p>
        )}
      </div>

      {/* User's picks this match */}
      {user && myPredictions.length > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-pitch-900 p-3.5">
          <h3 className="text-xs font-bold text-white mb-2 flex items-center gap-1.5">
            <Award className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            My Picks (This Match)
          </h3>
          <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
            {myPredictions.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-lg bg-pitch-950/60 px-2.5 py-1.5 text-xs"
              >
                <span className="text-slate-300">
                  Inn {p.innings} · Ov {p.over}{' '}
                  <strong className="font-mono text-white">{p.bucket}</strong>
                </span>
                {p.scored ? (
                  <span
                    className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                      p.points === 10
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : p.points === 3
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    +{p.points} ({p.actualRuns}r)
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-500">Pending</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Live Leaderboard */}
      <div className="rounded-2xl border border-slate-800 bg-pitch-900 p-3.5">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
            <Trophy className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            Live Leaderboard
          </h3>
          <span className="text-[10px] text-slate-500">{leaderboard.length} fans</span>
        </div>

        {leaderboard.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-500">
            No predictions yet — be the first on the board!
          </p>
        ) : (
          <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
            {leaderboard.map((row) => {
              const isMe = user && row.userId === user.id;
              return (
                <div
                  key={row.userId}
                  className={`flex items-center justify-between rounded-xl px-2.5 py-2 text-xs ${
                    isMe
                      ? 'bg-emerald-500/15 border border-emerald-500/30'
                      : 'bg-pitch-950/60 border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`font-mono text-[11px] font-black w-5 text-center ${
                        row.rank === 1
                          ? 'text-amber-400'
                          : row.rank === 2
                            ? 'text-slate-300'
                            : row.rank === 3
                              ? 'text-amber-600'
                              : 'text-slate-500'
                      }`}
                    >
                      #{row.rank}
                    </span>
                    <div className="min-w-0">
                      <span className="block truncate font-medium text-slate-100">
                        {row.name}
                        {isMe && <span className="ml-1 text-[10px] text-emerald-400">(you)</span>}
                      </span>
                      {row.badges?.length > 0 && (
                        <span className="mt-0.5 block truncate text-[9px] text-amber-300/80" title={row.badges.join(' · ')}>
                          {row.badges.join(' · ')}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] text-slate-500">
                      {row.exactHits}✓ {row.nearHits}~
                    </span>
                    <span className="font-mono font-black text-emerald-400">
                      {row.points}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
