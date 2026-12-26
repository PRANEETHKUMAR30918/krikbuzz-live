import React from 'react';
import { PlayerComparison } from './PlayerComparison.jsx';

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

function ManhattanChart({ data = [] }) {
  if (!data.length) return <p className="py-8 text-center text-xs text-slate-500">Ball data will appear as the match progresses.</p>;
  const max = Math.max(6, ...data.map((d) => d.runs));
  const width = 620, height = 190, left = 28, bottom = 28;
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
        return <g key={d.key || `${d.innings}-${d.over}`}>
          <rect x={x} y={12 + plotH - h} width={barW} height={Math.max(1, h)} rx="3" fill={d.innings === 1 ? "#38bdf8" : "#34d399"} />
          {d.wickets > 0 && <circle cx={x + barW / 2} cy={Math.max(9, 8 + plotH - h)} r="4" fill="#fb7185" />}
          <text x={x + barW / 2} y={height - 9} textAnchor="middle" fill="#94a3b8" fontSize="9">{d.over}</text>
        </g>;
      })}
    </svg>
  );
}

function WormChart({ data = [] }) {
  if (data.length < 2) return <p className="py-8 text-center text-xs text-slate-500">The worm graph needs at least two recorded deliveries.</p>;
  const width = 620, height = 190, left = 30, top = 12;
  const plotW = width - left - 12, plotH = height - 38;
  const max = Math.max(1, ...data.map((d) => d.score));
  const innings = [...new Set(data.map((d) => d.innings))].sort();
  const colors = { 1: '#38bdf8', 2: '#34d399' };
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Cumulative runs after each delivery, separated by innings" className="w-full">
      {[0, 0.5, 1].map((fraction) => {
        const y = top + plotH * fraction;
        return <g key={fraction}><line x1={left} y1={y} x2={width - 8} y2={y} stroke="#334155" strokeDasharray="3 4" /><text x={left - 7} y={y + 4} textAnchor="end" fill="#94a3b8" fontSize="10">{Math.round(max * (1 - fraction))}</text></g>;
      })}
      {innings.map((inn) => {
        const series = data.filter((d) => d.innings === inn);
        const points = series.map((d, i) => `${left + (i / Math.max(1, series.length - 1)) * plotW},${top + plotH - (d.score / max) * plotH}`).join(' ');
        return <polyline key={inn} points={points} fill="none" stroke={colors[inn] || '#38bdf8'} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />;
      })}
      <text x={left} y={height - 8} fill="#94a3b8" fontSize="10">Start of innings</text>
      <text x={width - 8} y={height - 8} textAnchor="end" fill="#94a3b8" fontSize="10">Latest delivery</text>
    </svg>
  );
}

function RunRateChart({ data = [] }) {
  if (!data.length) return <p className="py-6 text-center text-xs text-slate-500">Run-rate progression appears after the first over.</p>;
  const width = 620, height = 160, left = 32, top = 12;
  const plotW = width - left - 12, plotH = height - 34;
  const max = Math.max(1, ...data.map((d) => d.runRate));
  const innings = [...new Set(data.map((d) => d.innings))].sort();
  const colors = { 1: '#38bdf8', 2: '#34d399' };
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Run rate progression by over, separated by innings" className="w-full">
      {innings.map((inn) => {
        const series = data.filter((d) => d.innings === inn);
        const points = series.map((d, i) => `${left + (i / Math.max(1, series.length - 1)) * plotW},${top + plotH - (d.runRate / max) * plotH}`).join(' ');
        return <g key={inn}>
          <polyline points={points} fill="none" stroke={colors[inn] || '#38bdf8'} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          {series.map((d, i) => <circle key={d.over} cx={left + (i / Math.max(1, series.length - 1)) * plotW} cy={top + plotH - (d.runRate / max) * plotH} r="3" fill={colors[inn] || '#38bdf8'} />)}
        </g>;
      })}
      <text x={left} y={height - 7} fill="#94a3b8" fontSize="10">Start of innings</text>
      <text x={width - 8} y={height - 7} textAnchor="end" fill="#94a3b8" fontSize="10">Latest over</text>
    </svg>
  );
}

export function MatchAnalytics({ analytics, balls = [], match }) {
  const data = analytics || {};
  const overs = data.overs || [];
  const worm = data.worm || [];
  const partnerships = data.partnerships || [];
  const distribution = data.scoringDistribution || {};
  const boundary = data.boundaries || {};
  const distributionRows = [
    ['Dot', distribution.dot || 0],
    ['1 run', distribution.one || 0],
    ['2 runs', distribution.two || 0],
    ['3 runs', distribution.three || 0],
    ['4 runs', distribution.four || 0],
    ['5+ runs', distribution.fivePlus || 0],
  ];
  const maxDistribution = Math.max(1, ...distributionRows.map(([, count]) => count));
  return (
    <div className="space-y-3" aria-label="Match analytics">
      <div className="flex items-center justify-between gap-2">
        <div><h2 className="text-sm font-black text-white">Match Analytics</h2><p className="text-[11px] text-slate-500">Full-cycle aggregates from stored deliveries</p></div>
        <span className="rounded-full border border-slate-700 px-2 py-1 text-[10px] text-slate-400">{data.deliveryCount ?? balls.length} deliveries analysed</span>
      </div>
      <div className="grid grid-cols-1 gap-3">
        <ChartFrame title="Manhattan · Runs per over" description="Blue: first innings · Green: second innings · Pink markers: wickets">
          <ManhattanChart data={overs} />
        </ChartFrame>
        <ChartFrame title="Worm · Cumulative score" description="Delivery-by-delivery score progression across the active match cycle">
          <WormChart data={worm} />
        </ChartFrame>
        <ChartFrame title="Run-rate progression" description="Cumulative runs per six legal deliveries, grouped by innings and over">
          <RunRateChart data={data.runRateByOver || []} />
        </ChartFrame>
      </div>
      <ChartFrame title="Scoring distribution" description="Delivery outcomes grouped by total runs, including extras">
        <div className="space-y-2">{distributionRows.map(([label, count]) => (
          <div key={label} className="grid grid-cols-[64px_1fr_32px] items-center gap-2 text-[11px]">
            <span className="text-slate-400">{label}</span>
            <div className="h-2 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-sky-400" style={{ width: `${(count / maxDistribution) * 100}%` }} /></div>
            <strong className="text-right text-slate-200">{count}</strong>
          </div>
        ))}</div>
        <div className="mt-3 grid grid-cols-4 gap-2 border-t border-slate-800 pt-3 text-center">
          {[
            ['Fours', boundary.fours || 0],
            ['Sixes', boundary.sixes || 0],
            ['Wickets', boundary.wickets || 0],
            ['Extras', boundary.extras || 0],
          ].map(([label, value]) => <div key={label}><p className="text-lg font-black text-white">{value}</p><p className="text-[10px] text-slate-500">{label}</p></div>)}
        </div>
      </ChartFrame>
      <PlayerComparison match={match} />
      <ChartFrame title="Partnership analysis" description="Stands calculated from the complete innings delivery stream">
        {partnerships.length ? (
          <div className="space-y-2">{partnerships.map((p) => <div key={p.key} className="flex items-center justify-between gap-3 border-b border-slate-800 pb-2 text-xs"><span className="text-slate-300">Innings {p.innings} · {p.batterNames?.join(' & ') || 'Batting stand'}</span><strong className="text-emerald-300">{p.runs} runs · {p.balls} legal balls</strong></div>)}</div>
        ) : <p className="text-xs text-slate-500">Partnership figures appear as deliveries are recorded.</p>}
      </ChartFrame>
      {!analytics && <p className="text-[10px] text-amber-300" role="status">Loading complete match analytics; recent-feed data is not presented as full-match data.</p>}
    </div>
  );
}
