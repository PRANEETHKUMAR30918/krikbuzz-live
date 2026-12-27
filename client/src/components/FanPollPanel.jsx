import React, { useState } from 'react';
import { BarChart3, Trophy, Vote } from 'lucide-react';

export function FanPollPanel({ polls = [], user, leaderboard = [], onVote, onSettle, onOpenAuth }) {
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');

  async function vote(poll, index) {
    if (!user) {
      onOpenAuth?.();
      return;
    }
    if (poll.myVote !== null || poll.status !== 'active' || busyId) return;
    setBusyId(poll.id);
    setError('');
    try {
      await onVote(poll.id, index);
    } catch (err) {
      setError(err.message || 'Could not submit your vote.');
    } finally {
      setBusyId('');
    }
  }

  async function settle(poll, index) {
    if (!onSettle || busyId) return;
    setBusyId(poll.id);
    setError('');
    try {
      await onSettle(poll.id, index);
    } catch (err) {
      setError(err.message || 'Could not settle this challenge.');
    } finally {
      setBusyId('');
    }
  }

  if (!polls.length && !leaderboard.length) return null;

  return (
    <div className="space-y-3" aria-label="Fan prediction challenges">
      {polls.map((poll) => {
        const closed = poll.status !== 'active';
        return (
          <section key={poll.id} className="rounded-2xl border border-slate-800 bg-pitch-900 p-4 space-y-3" aria-label={poll.question}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-white"><Vote className="h-4 w-4 text-sky-400" aria-hidden="true" />Fan prediction</h2>
              <span className="text-[10px] text-slate-400">{closed ? 'Settled' : 'Open'} · {poll.totalVotes} entries</span>
            </div>
            <p className="text-xs text-slate-300">{poll.question}</p>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {poll.options.map((option, index) => (
                <div key={option.label} className="space-y-1">
                  <button type="button" disabled={Boolean(busyId) || closed || poll.myVote !== null}
                    onClick={() => vote(poll, index)}
                    className={`min-h-11 w-full rounded-xl border px-3 py-2 text-left text-xs transition disabled:cursor-default ${poll.myVote === index ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200' : poll.correctOptionIndex === index ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-200' : 'border-slate-700 bg-pitch-950/70 text-slate-200 hover:border-sky-500/50'}`}
                    aria-pressed={poll.myVote === index}>
                    <span className="flex items-center justify-between gap-2"><span className="font-bold">{option.label}</span>{(poll.myVote !== null || closed) && <span className="font-mono">{option.percentage}% · {option.votes}</span>}{poll.myVote === null && !closed && <span className="text-slate-400">{busyId === poll.id ? 'Submitting…' : 'Predict'}</span>}</span>
                    {(poll.myVote !== null || closed) && <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-slate-800"><span className="block h-full rounded-full bg-sky-400" style={{ width: option.percentage + '%' }} /></span>}
                  </button>
                  {user?.role === 'admin' && !closed && <button type="button" disabled={Boolean(busyId)} onClick={() => settle(poll, index)} className="text-[10px] font-semibold text-emerald-300 hover:text-emerald-200 disabled:opacity-50">Set “{option.label}” as result</button>}
                  {closed && poll.correctOptionIndex === index && <p className="text-[10px] font-semibold text-emerald-300">Correct result</p>}
                </div>
              ))}
            </div>
            <p className="flex items-center gap-1 text-[10px] text-slate-400"><BarChart3 className="h-3 w-3" aria-hidden="true" />{closed ? 'Challenge settled. Correct predictions earn 10 points.' : poll.myVote !== null ? 'Prediction recorded. One entry per challenge.' : user ? 'One prediction per account for this challenge.' : 'Sign in to submit a prediction.'}</p>
            {!user && !closed && <button type="button" onClick={onOpenAuth} className="min-h-11 w-full rounded-xl border border-emerald-500/30 bg-emerald-500/15 py-2 text-xs font-bold text-emerald-300">Sign in to predict</button>}
          </section>
        );
      })}
      {leaderboard.length > 0 && (
        <section className="rounded-2xl border border-slate-800 bg-pitch-900 p-4 space-y-3" aria-label="Fan challenge leaderboard">
          <h2 className="flex items-center gap-2 text-sm font-bold text-white"><Trophy className="h-4 w-4 text-amber-400" aria-hidden="true" />Challenge leaderboard</h2>
          <div className="space-y-2">
            {leaderboard.slice(0, 10).map((entry) => (
              <div key={entry.userId} className="flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0"><span className="mr-2 font-mono text-slate-500">#{entry.rank}</span><span className="font-semibold text-slate-200">{entry.name}</span><span className="ml-2 text-slate-500">{entry.correctPredictions}/{entry.predictionsCount} correct</span></div>
                <span className="shrink-0 font-mono font-bold text-emerald-300">{entry.points} pts</span>
              </div>
            ))}
          </div>
        </section>
      )}
      {error && <p role="alert" className="text-[11px] text-rose-300">{error}</p>}
    </div>
  );
}
