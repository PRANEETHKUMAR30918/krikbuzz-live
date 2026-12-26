import React, { useMemo } from 'react';

function buildOverData(balls = []) {
  const ordered = [...balls].sort((a, b) => Number(a.seq) - Number(b.seq));
  const byOver = new Map();
  let cumulative = 0;
  const worm = [];
  const partnerships = [];
  let stand = null;
  for (const ball of ordered) {
    const innings = Number(ball.innings || 1);
    const over = Number(ball.over || 1);
    if (!stand || stand.innings !== innings) {
      if (stand && stand.balls > 0) partnerships.push({ ...stand, batterNames: [...stand.batterNames] });
      stand = { innings, batterNames: new Set(), runs: 0, balls: 0, wickets: 0 };
    }
    if (ball.batter) stand.batterNames.add(ball.batter);
    if (ball.nonStriker) stand.batterNames.add(ball.nonStriker);
    stand.runs += Number(ball.totalRuns || 0);
    if (ball.isLegal) stand.balls += 1;
    if (ball.isWicket) stand.wickets += 1;
    const key = `${innings}-${over}`;
    const row = byOver.get(key) || { innings, over, runs: 0, wickets: 0, legal: 0 };
    row.runs += Number(ball.totalRuns || 0);
    row.wickets += ball.isWicket ? 1 : 0;
    row.legal += ball.isLegal ? 1 : 0;
    byOver.set(key, row);
    cumulative += Number(ball.totalRuns || 0);
    worm.push({ seq: Number(ball.seq), innings, score: cumulative });
    if (ball.isWicket) {
      if (stand && stand.balls > 0) partnerships.push({ ...stand, batterNames: [...stand.batterNames] });
      stand = { innings, batterNames: new Set(), runs: 0, balls: 0, wickets: 0 };
    }
  }
  if (stand && stand.balls > 0) partnerships.push({ ...stand, batterNames: [...stand.batterNames] });
  return { overs: [...byOver.values()].sort((a, b) => a.innings - b.innings || a.over - b.over), worm, partnerships };
}

function ChartFrame({ title, description, children }) {
  return (
    <section className="rounded-2xl border border-slate-800 bg-pitch-900 p-3.5" aria-label={title}>
      <div className="mb-3">
        <h3 className="text-sm font-bold text-white">{title}</h3>
        <p className="mt-0.5 text-[11px] text-slate-400">{description}</p>
      </div>
      {children}
    </section>
  );
}

function ManhattanChart({ data }) {
  if (!data.length) return <p className="py-8 text-center text-xs text-slate-500">Ball data will appear as the match progresses.</p>;
  const max = Math.max(6, ...data.map((d) => d.runs));
  const width = 620;
  const height = 190;
  const left = 28;
  const bottom = 28;
  const plotH = height - bottom - 12;
  const step = (width - left - 12) / data.length;
  const barW = Math.max(5, Math.min(22, step * 0.62));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Runs scored in each over, with wickets marked" className="w-full overflow-visible">
      {[0, 0.5, 1].map((fraction) => {
        const y = 12 + plotH * fraction;
        return <g key={fraction}><line x1={left} y1={y} x2={width - 8} y2={y} stroke="#334155" strokeDasharray="3 4" /><text x={left - 7} y={y + 4} textAnchor="end" fill="#94a3b8" fontSize="10">{Math.round(max * (1 - fraction))}</text></g>;
      })}
      {data.map((d, i) => {
        const x = left + i * step + (step - barW) / 2;
        const h = (d.runs / max) * plotH;
        return <g key={`${d.innings}-${d.over}`}>
          <rect x={x} y={12 + plotH - h} width={barW} height={Math.max(1, h)} rx="3" fill={d.innings === 1 ? "#38bdf8" : "#34d399"} />
          {d.wickets > 0 && <circle cx={x + barW / 2} cy={Math.max(9, 8 + plotH - h)} r="4" fill="#fb7185" />}
          <text x={x + barW / 2} y={height - 9} textAnchor="middle" fill="#94a3b8" fontSize="9">{d.over}</text>
        </g>;
      })}
    </svg>
  );
}

function WormChart({ data }) {
  if (data.length < 2) return <p className="py-8 text-center text-xs text-slate-500">The worm graph needs at least two recorded deliveries.</p>;
  const width = 620;
  const height = 190;
  const left = 30;
  const top = 12;
  const plotW = width - left - 12;
  const plotH = height - 38;
  const max = Math.max(1, ...data.map((d) => d.score));
  const points = data.map((d, i) => `${left + (i / Math.max(1, data.length - 1)) * plotW},${top + plotH - (d.score / max) * plotH}`).join(' ');
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Cumulative runs after each delivery" className="w-full">
      {[0, 0.5, 1].map((fraction) => {
        const y = top + plotH * fraction;
        return <g key={fraction}><line x1={left} y1={y} x2={width - 8} y2={y} stroke="#334155" strokeDasharray="3 4" /><text x={left - 7} y={y + 4} textAnchor="end" fill="#94a3b8" fontSize="10">{Math.round(max * (1 - fraction))}</text></g>;
      })}
      <polyline points={points} fill="none" stroke="#38bdf8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <text x={left} y={height - 8} fill="#94a3b8" fontSize="10">Start</text>
      <text x={width - 8} y={height - 8} textAnchor="end" fill="#94a3b8" fontSize="10">Latest delivery</text>
    </svg>
  );
}

export function MatchAnalytics({ balls = [], match }) {
  const { overs, worm, partnerships } = useMemo(() => buildOverData(balls), [balls]);
  return (
    <div className="space-y-3" aria-label="Match analytics">
      <div className="flex items-center justify-between gap-2">
        <div><h2 className="text-sm font-black text-white">Match Analytics</h2><p className="text-[11px] text-slate-500">Delivery-derived scoring trends</p></div>
        <span className="rounded-full border border-slate-700 px-2 py-1 text-[10px] text-slate-400">{balls.length} deliveries loaded</span>
      </div>
      <div className="grid grid-cols-1 gap-3">
        <ChartFrame title="Manhattan · Runs per over" description="Blue: first innings · Green: second innings · Pink markers: wickets">
          <ManhattanChart data={overs} />
        </ChartFrame>
        <ChartFrame title="Worm · Cumulative score" description="Score progression in the currently loaded delivery sequence">
          <WormChart data={worm} />
        </ChartFrame>
      </div>
      <ChartFrame title="Partnership analysis" description="Partnerships are derived from the loaded ball-by-ball sequence">
        {partnerships.length ? (
          <div className="space-y-2">{partnerships.map((p) => <div key={p.key} className="flex items-center justify-between gap-3 border-b border-slate-800 pb-2 text-xs"><span className="text-slate-300">Innings {p.innings} · {p.batterNames?.join(' & ') || 'Batting stand'}</span><strong className="text-emerald-300">{p.runs} runs · {p.balls} balls</strong></div>)}</div>
        ) : <p className="text-xs text-slate-500">Partnership figures appear as the loaded delivery feed grows.</p>}
      </ChartFrame>
    </div>
  );
}
