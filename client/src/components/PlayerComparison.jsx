import React, { useMemo, useState } from 'react';

function uniqueRows(rows, key = 'name') {
  const index = new Map();
  for (const row of rows || []) {
    const name = String(row?.[key] || '').trim();
    if (!name) continue;
    const current = index.get(name) || { name, runs: 0, balls: 0, fours: 0, sixes: 0, wickets: 0, maidens: 0, legalBalls: 0 };
    current.runs += Number(row.runs || 0);
    current.balls += Number(row.balls || 0);
    current.fours += Number(row.fours || 0);
    current.sixes += Number(row.sixes || 0);
    current.wickets += Number(row.wickets || 0);
    current.maidens += Number(row.maidens || 0);
    const [overs = '0', balls = '0'] = String(row.overs || '0.0').split('.');
    current.legalBalls += Number(overs) * 6 + Number(balls);
    index.set(name, current);
  }
  return [...index.values()].map((player) => ({
    ...player,
    strikeRate: player.balls ? Number(((player.runs * 100) / player.balls).toFixed(2)) : 0,
    economy: player.legalBalls ? Number(((player.runs * 6) / player.legalBalls).toFixed(2)) : 0,
  })).sort((a, b) => a.name.localeCompare(b.name));
}

function PlayerSelect({ label, value, onChange, players }) {
  return (
    <label className="block min-w-0 text-[11px] text-slate-400">
      <span className="mb-1 block">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} className="w-full rounded-lg border border-slate-700 bg-pitch-950 px-2.5 py-2 text-xs text-slate-100 focus:border-emerald-400 focus:outline-none">
        {players.map((player) => <option key={player.name} value={player.name}>{player.name}</option>)}
      </select>
    </label>
  );
}

function Metric({ label, left, right, suffix = '', decimals = 0 }) {
  const a = Number(left || 0);
  const b = Number(right || 0);
  const max = Math.max(a, b, 1);
  const format = (value) => decimals ? value.toFixed(decimals) : String(value);
  return (
    <div className="grid grid-cols-[1fr_48px_1fr] items-center gap-2 border-b border-slate-800/70 py-2 last:border-0">
      <div className="text-right">
        <strong className="font-mono text-sm text-white">{format(a)}{suffix}</strong>
        <div className="ml-auto mt-1 h-1 max-w-28 overflow-hidden rounded-full bg-slate-800"><div className="ml-auto h-full rounded-full bg-sky-400" style={{ width: `${(a / max) * 100}%` }} /></div>
      </div>
      <span className="text-center text-[10px] text-slate-500">{label}</span>
      <div>
        <strong className="font-mono text-sm text-white">{format(b)}{suffix}</strong>
        <div className="mt-1 h-1 max-w-28 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${(b / max) * 100}%` }} /></div>
      </div>
    </div>
  );
}

function ComparisonGroup({ title, rows, emptyText }) {
  const players = useMemo(() => uniqueRows(rows), [rows]);
  const [leftName, setLeftName] = useState('');
  const [rightName, setRightName] = useState('');
  const first = players.find((player) => player.name === leftName) || players[0];
  const second = players.find((player) => player.name === rightName) || players[1] || players[0];

  if (!players.length) {
    return <section className="rounded-xl border border-slate-800 bg-pitch-900 p-3"><h4 className="text-xs font-bold text-white">{title}</h4><p className="mt-2 text-[11px] text-slate-500">{emptyText}</p></section>;
  }

  const metrics = title === 'Batting comparison'
    ? [['Runs', 'runs'], ['Balls faced', 'balls'], ['Fours', 'fours'], ['Sixes', 'sixes'], ['Strike rate', 'strikeRate', '', 2]]
    : [['Wickets', 'wickets'], ['Runs conceded', 'runs'], ['Overs (legal balls)', 'legalBalls'], ['Maidens', 'maidens'], ['Economy', 'economy', '', 2]];
  const getValue = (player, key) => {
    if (key === 'legalBalls') {
      const [overs = '0', balls = '0'] = String(player?.overs || '0.0').split('.');
      return Number(overs) * 6 + Number(balls);
    }
    return Number(player?.[key] || 0);
  };

  return (
    <section className="rounded-xl border border-slate-800 bg-pitch-900 p-3">
      <h4 className="text-xs font-bold text-white">{title}</h4>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <PlayerSelect label="Player A" value={first?.name || ''} onChange={setLeftName} players={players} />
        <PlayerSelect label="Player B" value={second?.name || ''} onChange={setRightName} players={players} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-center text-[10px] font-semibold text-sky-300">
        <span className="truncate">{first?.name}</span><span className="truncate text-emerald-300">{second?.name}</span>
      </div>
      <div className="mt-1">
        {metrics.map(([label, key, suffix = '', decimals = 0]) => (
          <Metric key={key} label={label} left={getValue(first, key)} right={getValue(second, key)} suffix={suffix} decimals={decimals} />
        ))}
      </div>
      <p className="mt-2 text-[10px] text-slate-500">Figures are aggregated from this match's available scorecards only.</p>
    </section>
  );
}

export function PlayerComparison({ match }) {
  if (!match) return null;
  const batting = [...(match.innings1?.batting || []), ...(match.innings2?.batting || [])];
  const bowling = [...(match.innings1?.bowling || []), ...(match.innings2?.bowling || [])];
  return (
    <div className="space-y-3" aria-label="Player comparison">
      <div><h3 className="text-sm font-bold text-white">Player comparison</h3><p className="text-[11px] text-slate-500">Compare batting and bowling contributions from this match.</p></div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <ComparisonGroup title="Batting comparison" rows={batting} emptyText="Batting figures will appear when an innings scorecard is available." />
        <ComparisonGroup title="Bowling comparison" rows={bowling} emptyText="Bowling figures will appear when an innings scorecard is available." />
      </div>
    </div>
  );
}
