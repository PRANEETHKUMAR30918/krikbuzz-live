import React, { useEffect, useState } from 'react';
import { Share2, Sparkles } from 'lucide-react';
import { api } from '../api.js';

export function MatchMoments({ matchId, cycle, lastSeq }) {
  const [moments, setMoments] = useState([]);
  const [error, setError] = useState('');
  const [sharedId, setSharedId] = useState('');

  useEffect(() => {
    let cancelled = false;
    api.getMoments(matchId)
      .then((result) => { if (!cancelled) setMoments(result.moments || []); })
      .catch((err) => { if (!cancelled) setError(err.message || 'Unable to load match moments.'); });
    return () => { cancelled = true; };
  }, [matchId, cycle, lastSeq]);

  async function share(moment) {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Krikbuzz Live moment', text: moment.shareText, url: window.location.href });
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${moment.shareText} — ${window.location.href}`);
      } else {
        throw new Error('Sharing is not supported in this browser.');
      }
      setSharedId(moment.id);
      window.setTimeout(() => setSharedId(''), 1800);
    } catch (err) {
      if (err.name !== 'AbortError') setError(err.message || 'Could not share this moment.');
    }
  }

  return (
    <section className="rounded-2xl border border-slate-800 bg-pitch-900 p-4 space-y-3" aria-label="Shareable match moments">
      <h2 className="flex items-center gap-2 text-sm font-bold text-white">
        <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
        Match Moments
      </h2>
      {moments.length === 0 ? (
        <p className="text-xs text-slate-500">{error || 'Boundaries and wickets will appear here as the match progresses.'}</p>
      ) : (
        <div className="space-y-2">
          {moments.slice(0, 5).map((moment) => (
            <div key={moment.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-pitch-950/70 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-200">{moment.headline}</p>
                <p className="mt-0.5 text-[10px] text-slate-500">Inn {moment.innings} · {moment.over}.{moment.ballInOver} · Seq {moment.seq}</p>
              </div>
              <button type="button" onClick={() => share(moment)} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 px-2 py-1.5 text-[10px] font-semibold text-slate-300 hover:border-emerald-500/50 hover:text-white">
                <Share2 className="h-3 w-3" aria-hidden="true" />
                {sharedId === moment.id ? 'Shared' : 'Share'}
              </button>
            </div>
          ))}
        </div>
      )}
      {error && moments.length > 0 && <p role="alert" className="text-[10px] text-rose-300">{error}</p>}
    </section>
  );
}
