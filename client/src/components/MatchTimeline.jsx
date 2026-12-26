import React, { useEffect, useState } from 'react';
import { Clock3 } from 'lucide-react';
import { api } from '../api.js';

export function MatchTimeline({ matchId, cycle, lastSeq }) {
  const [snapshots, setSnapshots] = useState([]);
  useEffect(() => {
    let cancelled = false;
    api.getSnapshots(matchId)
      .then((result) => { if (!cancelled) setSnapshots(result.snapshots || []); })
      .catch(() => { if (!cancelled) setSnapshots([]); });
    return () => { cancelled = true; };
  }, [matchId, cycle, lastSeq]);

  return (
    <section className="rounded-2xl border border-slate-800 bg-pitch-900 p-4 space-y-3" aria-label="Match timeline checkpoints">
      <h2 className="flex items-center gap-2 text-sm font-bold text-white">
        <Clock3 className="h-4 w-4 text-sky-300" aria-hidden="true" />
        Over Checkpoints
      </h2>
      {snapshots.length === 0 ? (
        <p className="text-xs text-slate-500">Completed overs will create replay checkpoints here.</p>
      ) : (
        <ol className="space-y-2">
          {snapshots.map((item) => {
            const innings = item.innings === 1 ? item.snapshot.innings1 : item.snapshot.innings2;
            return (
              <li key={item.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-pitch-950/70 px-3 py-2">
                <div>
                  <p className="text-xs font-semibold text-slate-200">Innings {item.innings} · Seq {item.seq}</p>
                  <p className="text-[10px] text-slate-500">Checkpoint saved at over boundary</p>
                </div>
                <p className="font-mono text-sm font-bold text-emerald-300">{innings?.runs ?? 0}/{innings?.wickets ?? 0}</p>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
