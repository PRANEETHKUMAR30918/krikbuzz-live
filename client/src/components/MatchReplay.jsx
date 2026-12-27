import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';

function scoreAt(balls, sequence) {
  const totals = new Map();
  for (const ball of balls) {
    if (Number(ball.seq) > sequence) break;
    const innings = Number(ball.innings);
    const row = totals.get(innings) || { runs: 0, wickets: 0, legalBalls: 0 };
    row.runs += Number(ball.totalRuns ?? ball.runs ?? 0);
    if (ball.isWicket) row.wickets += 1;
    if (ball.isLegal) row.legalBalls += 1;
    totals.set(innings, row);
  }
  return [...totals.entries()].map(([innings, row]) => ({
    innings, ...row,
    overs: `${Math.floor(row.legalBalls / 6)}.${row.legalBalls % 6}`,
    runRate: row.legalBalls ? (row.runs * 6 / row.legalBalls).toFixed(2) : '0.00',
  }));
}

export function MatchReplay({ matchId, cycle, lastSeq }) {
  const [deliveries, setDeliveries] = useState([]);
  const [sequence, setSequence] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setPlaying(false);
    setLoading(true);
    setError('');
    api.getBallsSince(matchId, 0).then(({ balls = [] }) => {
      if (!active) return;
      const ordered = balls.filter((ball) => Number(ball.cycle) === Number(cycle)).sort((a, b) => a.seq - b.seq);
      setDeliveries(ordered);
      setSequence(ordered.at(-1)?.seq || 0);
    }).catch((err) => {
      if (active) setError(err.message || 'Could not load match replay.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [matchId, cycle, lastSeq]);

  const current = useMemo(() => scoreAt(deliveries, sequence), [deliveries, sequence]);
  const wickets = useMemo(() => deliveries.filter((ball) => ball.isWicket), [deliveries]);
  useEffect(() => {
    if (!playing) return undefined;
    const timer = window.setInterval(() => {
      setSequence((value) => {
        const next = deliveries.find((ball) => ball.seq > value)?.seq;
        if (next == null) { setPlaying(false); return value; }
        return next;
      });
    }, Math.max(100, 900 / speed));
    return () => window.clearInterval(timer);
  }, [playing, deliveries, speed]);

  const jumpToWicket = (direction) => {
    const next = wickets.find((ball) => direction > 0 ? ball.seq > sequence : ball.seq < sequence);
    if (next) { setPlaying(false); setSequence(next.seq); }
  };

  return (
    <section className="space-y-3 rounded-2xl border border-slate-800 bg-pitch-900 p-4" aria-label="Interactive match replay">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="text-sm font-bold text-white">Interactive match replay</h2><p className="text-[11px] text-slate-500">Replay stored deliveries in sequence, with score checkpoints.</p></div>
        <span className="text-[10px] text-slate-400">{deliveries.length} deliveries</span>
      </div>
      {loading ? <p className="text-xs text-slate-400" role="status">Loading replay…</p> : error ? <p className="text-xs text-rose-300" role="alert">{error}</p> : deliveries.length === 0 ? <p className="text-xs text-slate-500">No deliveries have been recorded for this match cycle yet.</p> : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{current.map((innings) => <div key={innings.innings} className="rounded-xl border border-slate-800 bg-pitch-950 p-3"><p className="text-[10px] text-slate-500">Innings {innings.innings}</p><p className="font-mono text-xl font-black text-white">{innings.runs}/{innings.wickets}</p><p className="text-[10px] text-slate-400">{innings.overs} overs · RR {innings.runRate}</p></div>)}</div>
          <label className="block text-[11px] text-slate-400">Delivery sequence: {sequence}
            <input aria-label="Replay delivery sequence" className="mt-2 w-full accent-emerald-400" type="range" min="0" max={deliveries.at(-1)?.seq || 0} value={sequence} onChange={(event) => { setPlaying(false); setSequence(Number(event.target.value)); }} />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950" onClick={() => setPlaying((value) => !value)}>{playing ? 'Pause' : 'Play'}</button>
            <button type="button" className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200" onClick={() => { setPlaying(false); setSequence(0); }}>Restart</button>
            <button type="button" className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200" onClick={() => jumpToWicket(-1)}>Previous wicket</button>
            <button type="button" className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200" onClick={() => jumpToWicket(1)}>Next wicket</button>
            <label className="ml-auto text-[11px] text-slate-400">Speed
              <select aria-label="Replay speed" className="ml-2 rounded-lg border border-slate-700 bg-pitch-950 px-2 py-2 text-xs text-white" value={speed} onChange={(event) => setSpeed(Number(event.target.value))}><option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select>
            </label>
          </div>
          <ol className="max-h-40 space-y-1 overflow-y-auto" aria-label="Replay deliveries">{deliveries.filter((ball) => ball.seq <= sequence).slice(-8).reverse().map((ball) => <li key={ball.id} className="flex items-center justify-between rounded-lg bg-pitch-950 px-3 py-2 text-[11px]"><span className="text-slate-300">#{ball.seq} · {ball.batter} vs {ball.bowler}</span><strong className={ball.isWicket ? 'text-rose-300' : 'text-emerald-300'}>{ball.isWicket ? 'WICKET' : `+${ball.totalRuns ?? ball.runs ?? 0}`}</strong></li>)}</ol>
        </>
      )}
    </section>
  );
}
