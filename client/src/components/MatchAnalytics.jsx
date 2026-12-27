import React, { useState } from 'react';
import { api } from '../api.js';
import { PlayerComparison } from './PlayerComparison.jsx';
import { FantasyTeamBuilder } from './FantasyTeamBuilder.jsx';


function PlayerCareerRow({ player }) {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  async function loadCareer() {
    if (profile || loading) return;
    setLoading(true); setError('');
    try {
      const result = await api.getPlayerStats(player.name);
      setProfile(result.profile);
    } catch (err) {
      setError(err.message || 'Career figures unavailable');
    } finally { setLoading(false); }
  }
  return (
    <>
      <tr className="border-t border-slate-800 text-slate-200">
        <th scope="row" className="py-2 font-semibold">{player.name}</th>
        <td>{player.runs}</td><td>{player.ballsFaced}</td><td>{player.fours}</td><td>{player.sixes}</td><td>{player.strikeRate.toFixed(2)}</td>
        <td><button type="button" className="rounded-md border border-slate-700 px-2 py-1 text-[10px] text-sky-300 hover:border-sky-500" onClick={loadCareer} aria-expanded={Boolean(profile)}>{loading ? 'Loading…' : profile ? 'Loaded' : 'View'}</button></td>
      </tr>
      {error && <tr><td colSpan="7" className="py-1 text-rose-300" role="alert">{error}</td></tr>}
      {profile && <tr><td colSpan="7" className="bg-pitch-950 px-3 py-2 text-[10px] text-slate-300">
        <div className="mb-1 font-bold text-sky-300">Recorded career totals · {profile.matches} match cycles</div>
        <div>Batting: {profile.batting.runs} runs · {profile.batting.innings} innings · Avg {profile.batting.average ?? '—'} · SR {profile.batting.strikeRate} · {profile.batting.fours} fours · {profile.batting.sixes} sixes</div>
        <div>Bowling: {profile.bowling.wickets} wickets · {profile.bowling.runsConceded} runs · Econ {profile.bowling.economy} · {profile.bowling.balls} legal balls</div>
        <div className="mt-1 text-slate-500">Only deliveries stored in Krikbuzz are included; this is not an external or complete professional career record.</div>
      </td></tr>}
    </>
  );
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
      {data.playerProfiles?.length > 0 && (
        <ChartFrame title="Player performance profiles" description="Current-match figures plus expandable career totals from every delivery recorded in this application.">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-xs">
              <thead><tr className="text-[10px] uppercase tracking-wide text-slate-500"><th className="py-2">Batter</th><th>Runs</th><th>Balls</th><th>4s</th><th>6s</th><th>SR</th><th>Career</th></tr></thead>
              <tbody>{data.playerProfiles.map((player) => <PlayerCareerRow key={player.name} player={player} />)}</tbody>
            </table>
          </div>
        </ChartFrame>
      )}
      {data.bowlingAnalysis?.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-xs">
              <thead><tr className="text-[10px] uppercase tracking-wide text-slate-500"><th className="py-2">Batter</th><th>Runs</th><th>Balls</th><th>4s</th><th>6s</th><th>SR</th></tr></thead>
              <tbody>{data.playerProfiles.map((player) => <tr key={player.name} className="border-t border-slate-800 text-slate-200"><th scope="row" className="py-2 font-semibold">{player.name}</th><td>{player.runs}</td><td>{player.ballsFaced}</td><td>{player.fours}</td><td>{player.sixes}</td><td>{player.strikeRate.toFixed(2)}</td></tr>)}</tbody>
            </table>
          </div>
        </ChartFrame>
      )}
      {data.bowlingAnalysis?.length > 0 && (
        <ChartFrame title="Bowling analysis" description="Runs conceded, wickets, economy and dot-ball share from this match's recorded deliveries.">
          <div className="space-y-2">{data.bowlingAnalysis.map((bowler) => <div key={bowler.name} className="grid grid-cols-[1fr_repeat(4,auto)] items-center gap-3 border-b border-slate-800 pb-2 text-xs"><strong className="text-slate-200">{bowler.name}</strong><span className="text-slate-300">{bowler.wickets} W</span><span className="text-slate-300">{bowler.runsConceded} R</span><span className="text-slate-300">{bowler.economy.toFixed(2)} Econ</span><span className="text-slate-400">{bowler.dotBallPercentage}% dots</span></div>)}</div>
        </ChartFrame>
      )}
      <ChartFrame title="Wagon wheel" description="Only scorer-entered shot direction and distance are plotted.">
        {data.wagonWheel?.available ? (
          <svg viewBox="0 0 240 220" role="img" aria-label="Wagon wheel from recorded shot coordinates" className="mx-auto w-full max-w-[300px]">
            <circle cx="120" cy="108" r="88" fill="#14532d" fillOpacity=".18" stroke="#64748b" strokeDasharray="3 4" />
            <circle cx="120" cy="108" r="58" fill="none" stroke="#475569" strokeDasharray="3 4" />
            <circle cx="120" cy="108" r="28" fill="none" stroke="#475569" strokeDasharray="3 4" />
            <circle cx="120" cy="108" r="3" fill="#f8fafc" />
            {data.wagonWheel.deliveries.map((shot) => {
              const radians = shot.angle * Math.PI / 180;
              const radius = Math.min(88, shot.distance / 120 * 88);
              const x = 120 + Math.sin(radians) * radius;
              const y = 108 - Math.cos(radians) * radius;
              return <g key={shot.seq}><line x1="120" y1="108" x2={x} y2={y} stroke={shot.isWicket ? "#fb7185" : shot.runs >= 4 ? "#fbbf24" : "#38bdf8"} strokeWidth="2" opacity=".8" /><circle cx={x} cy={y} r="3" fill={shot.isWicket ? "#fb7185" : "#f8fafc"}><title>{'Ball ' + shot.seq + ': ' + shot.runs + ' runs, ' + shot.distance + 'm'}</title></circle></g>;
            })}
          </svg>
        ) : <p className="text-xs text-amber-300" role="status">{data.wagonWheel?.reason || 'No scorer-entered shot coordinates are available yet.'}</p>}
      </ChartFrame>
      <ChartFrame title="Pitch map" description="Recorded landing points on a normalized 0–100 pitch coordinate grid.">
        {data.pitchMap?.available ? (
          <svg viewBox="0 0 160 240" role="img" aria-label="Pitch landing map from recorded coordinates" className="mx-auto w-full max-w-[180px]">
            <rect x="18" y="8" width="124" height="224" rx="4" fill="#166534" fillOpacity=".2" stroke="#64748b" />
            <rect x="48" y="8" width="64" height="224" fill="#a16207" fillOpacity=".18" stroke="#a8a29e" strokeDasharray="3 3" />
            {data.pitchMap.deliveries.map((delivery) => <circle key={delivery.seq} cx={18 + delivery.x * 1.24} cy={8 + delivery.y * 2.24} r="3.5" fill={delivery.isWicket ? "#fb7185" : "#38bdf8"}><title>{'Ball ' + delivery.seq + ', ' + delivery.batter}</title></circle>)}
          </svg>
        ) : <p className="text-xs text-amber-300" role="status">{data.pitchMap?.reason || 'No scorer-entered pitch landing coordinates are available yet.'}</p>}
      </ChartFrame>
      <FantasyTeamBuilder match={match} analytics={data} />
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
