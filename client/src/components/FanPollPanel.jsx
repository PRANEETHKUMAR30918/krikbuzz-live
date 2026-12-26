import React, { useState } from 'react';
import { BarChart3, Vote } from 'lucide-react';

export function FanPollPanel({ poll, user, onVote, onOpenAuth }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!poll) return null;

  async function vote(index) {
    if (!user) {
      onOpenAuth?.();
      return;
    }
    if (poll.myVote !== null || busy) return;
    setBusy(true);
    setError('');
    try {
      await onVote(index);
    } catch (err) {
      setError(err.message || 'Could not submit your vote.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-pitch-900 p-4 space-y-3" aria-label="Fan match poll">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-white">
          <Vote className="h-4 w-4 text-sky-400" aria-hidden="true" />
          Fan Match Poll
        </h2>
        <span className="text-[10px] text-slate-500">{poll.totalVotes} votes</span>
      </div>
      <p className="text-xs text-slate-300">{poll.question}</p>
      <div className="space-y-2">
        {poll.options.map((option, index) => (
          <div key={option.label}>
            <button
              type="button"
              disabled={busy || poll.myVote !== null}
              onClick={() => vote(index)}
              className={`w-full rounded-xl border px-3 py-2 text-left text-xs transition disabled:cursor-default ${
                poll.myVote === index
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200'
                  : 'border-slate-700 bg-pitch-950/70 text-slate-200 hover:border-sky-500/50'
              }`}
              aria-pressed={poll.myVote === index}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-bold">{option.label}</span>
                {poll.myVote !== null && <span className="font-mono">{option.percentage}% · {option.votes}</span>}
                {poll.myVote === null && <span className="text-slate-500">{busy ? 'Submitting…' : 'Vote'}</span>}
              </span>
              {poll.myVote !== null && (
                <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-slate-800">
                  <span className="block h-full rounded-full bg-sky-400" style={{ width: `${option.percentage}%` }} />
                </span>
              )}
            </button>
          </div>
        ))}
      </div>
      <p className="flex items-center gap-1 text-[10px] text-slate-500">
        <BarChart3 className="h-3 w-3" aria-hidden="true" />
        {poll.myVote !== null ? 'Your vote is recorded. Results update live.' : user ? 'One vote per account.' : 'Sign in to cast one vote.'}
      </p>
      {error && <p role="alert" className="text-[11px] text-rose-300">{error}</p>}
    </section>
  );
}
