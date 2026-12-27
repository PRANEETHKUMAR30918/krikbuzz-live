import React, { useState } from 'react';
import { BarChart3, Vote } from 'lucide-react';

export function FanPollPanel({ polls = [], user, onVote, onOpenAuth }) {
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  if (!polls.length) return null;

  async function vote(poll, index) {
    if (!user) {
      onOpenAuth?.();
      return;
    }
    if (poll.myVote !== null || busyId) return;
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

  return (
    <div className="space-y-3" aria-label="Fan prediction challenges">
      {polls.map((poll) => (
        <section key={poll.id} className="rounded-2xl border border-slate-800 bg-pitch-900 p-4 space-y-3" aria-label={poll.question}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-white"><Vote className="h-4 w-4 text-sky-400" aria-hidden="true" />Fan prediction</h2>
            <span className="text-[10px] text-slate-500">{poll.totalVotes} entries</span>
          </div>
          <p className="text-xs text-slate-300">{poll.question}</p>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {poll.options.map((option, index) => (
              <button key={option.label} type="button" disabled={Boolean(busyId) || poll.myVote !== null}
                onClick={() => vote(poll, index)}
                className={`min-h-11 w-full rounded-xl border px-3 py-2 text-left text-xs transition disabled:cursor-default ${poll.myVote === index ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200' : 'border-slate-700 bg-pitch-950/70 text-slate-200 hover:border-sky-500/50'}`}
                aria-pressed={poll.myVote === index}>
                <span className="flex items-center justify-between gap-2"><span className="font-bold">{option.label}</span>{poll.myVote !== null && <span className="font-mono">{option.percentage}% · {option.votes}</span>}{poll.myVote === null && <span className="text-slate-500">{busyId === poll.id ? 'Submitting…' : 'Predict'}</span>}</span>
                {poll.myVote !== null && <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-slate-800"><span className="block h-full rounded-full bg-sky-400" style={{ width: option.percentage + '%' }} /></span>}
              </button>
            ))}
          </div>
          <p className="flex items-center gap-1 text-[10px] text-slate-500"><BarChart3 className="h-3 w-3" aria-hidden="true" />{poll.myVote !== null ? 'Prediction recorded. One entry per challenge.' : user ? 'One prediction per account for this challenge.' : 'Sign in to submit a prediction.'}</p>
          {!user && <button type="button" onClick={onOpenAuth} className="min-h-11 w-full rounded-xl border border-emerald-500/30 bg-emerald-500/15 py-2 text-xs font-bold text-emerald-300">Sign in to predict</button>}
          {error && <p role="alert" className="text-[11px] text-rose-300">{error}</p>}
        </section>
      ))}
    </div>
  );
}
