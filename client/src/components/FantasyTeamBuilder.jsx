import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';

const MAX_XI = 11;

function pointsFor(player, batting, bowling) {
  const runs = batting?.runs || 0;
  const fours = batting?.fours || 0;
  const sixes = batting?.sixes || 0;
  const wickets = bowling?.wickets || 0;
  const dots = bowling?.dotBalls || 0;
  const economy = bowling?.economy ?? null;
  const economyBonus = bowling && bowling.legalBalls >= 6
    ? economy < 6 ? 6 : economy < 8 ? 3 : economy > 10 ? -3 : 0
    : 0;
  const milestoneBonus = runs >= 100 ? 16 : runs >= 50 ? 8 : 0;
  return runs + fours + (sixes * 2) + (wickets * 25) + dots + economyBonus + milestoneBonus;
}

export function FantasyTeamBuilder({ match, analytics, user, onOpenAuth }) {
  const [selected, setSelected] = useState([]);
  const [captain, setCaptain] = useState('');
  const [viceCaptain, setViceCaptain] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    let active = true;
    setSaved(false);
    setSaveError('');
    setSelected([]);
    setCaptain('');
    setViceCaptain('');
    if (!match?.id || !user) return () => { active = false; };
    api.getFantasyTeam(match.id).then(({ team }) => {
      if (!active || !team) return;
      setSelected(team.players);
      setCaptain(team.captain);
      setViceCaptain(team.viceCaptain);
      setSaved(true);
    }).catch((error) => { if (active && error.status !== 401) setSaveError(error.message); });
    return () => { active = false; };
  }, [match?.id, match?.cycle, user?.id]);

  async function saveTeam() {
    if (!user) { onOpenAuth?.(); return; }
    setSaving(true); setSaveError('');
    try {
      await api.saveFantasyTeam(match.id, { teamName: 'My Fantasy XI', players: selected, captain, viceCaptain });
      setSaved(true);
    } catch (error) { setSaveError(error.message || 'Could not save your fantasy XI'); }
    finally { setSaving(false); }
  }

  const players = useMemo(() => {
    const names = [...new Set([...(match?.teamA?.players || []), ...(match?.teamB?.players || [])])];
    const batting = new Map((analytics?.playerProfiles || []).map((row) => [row.name, row]));
    const bowling = new Map((analytics?.bowlingAnalysis || []).map((row) => [row.name, row]));
    return names.map((name) => ({
      name,
      batting: batting.get(name),
      bowling: bowling.get(name),
      basePoints: pointsFor(name, batting.get(name), bowling.get(name)),
    })).sort((a, b) => b.basePoints - a.basePoints || a.name.localeCompare(b.name));
  }, [match, analytics]);

  const selectedPlayers = players.filter((player) => selected.includes(player.name));
  const totalPoints = selectedPlayers.reduce((sum, player) => {
    const multiplier = player.name === captain ? 2 : player.name === viceCaptain ? 1.5 : 1;
    return sum + player.basePoints * multiplier;
  }, 0);

  function toggle(name) {
    setSaved(false);
    setSelected((current) => {
      if (current.includes(name)) {
        if (captain === name) setCaptain('');
        if (viceCaptain === name) setViceCaptain('');
        return current.filter((item) => item !== name);
      }
      if (current.length >= MAX_XI) return current;
      return [...current, name];
    });
  }

  function selectCaptain(name, type) {
    setSaved(false);
    if (type === 'captain') {
      setCaptain(name);
      if (viceCaptain === name) setViceCaptain('');
    } else {
      setViceCaptain(name);
      if (captain === name) setCaptain('');
    }
  }

  if (!players.length) return null;
  return (
    <section className="space-y-3 rounded-2xl border border-slate-800 bg-pitch-900 p-4" aria-label="Fantasy team builder">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="text-sm font-bold text-white">Fantasy XI builder</h2><p className="text-[11px] text-slate-500">Pick 11 players and assign captain/vice-captain. No money, prizes or wagering.</p></div>
        <span className="rounded-full bg-slate-800 px-2 py-1 text-[10px] text-slate-300">{selected.length}/11 selected</span>
      </div>
      <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
        {players.map((player) => {
          const checked = selected.includes(player.name);
          return <label key={player.name} className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-800 bg-pitch-950/70 px-3 py-2 text-xs">
            <input type="checkbox" checked={checked} disabled={!checked && selected.length >= MAX_XI} onChange={() => toggle(player.name)} className="h-4 w-4 accent-emerald-400" />
            <span className="min-w-0 flex-1 truncate text-slate-200">{player.name}</span>
            <span className="font-mono text-emerald-300">{player.basePoints} pts</span>
          </label>;
        })}
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="text-[11px] text-slate-400">Captain (2×)
          <select aria-label="Fantasy captain" className="mt-1 min-h-11 w-full rounded-lg border border-slate-700 bg-pitch-950 px-2 text-xs text-white" value={captain} onChange={(event) => selectCaptain(event.target.value, 'captain')}><option value="">Choose captain</option>{selectedPlayers.filter((p) => p.name !== viceCaptain).map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}</select>
        </label>
        <label className="text-[11px] text-slate-400">Vice-captain (1.5×)
          <select aria-label="Fantasy vice-captain" className="mt-1 min-h-11 w-full rounded-lg border border-slate-700 bg-pitch-950 px-2 text-xs text-white" value={viceCaptain} onChange={(event) => selectCaptain(event.target.value, 'vice')}><option value="">Choose vice-captain</option>{selectedPlayers.filter((p) => p.name !== captain).map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}</select>
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
        <div><p className="text-[10px] text-slate-400">Current XI points</p><p className="font-mono text-xl font-black text-emerald-300">{totalPoints.toFixed(1)}</p></div>
        <button type="button" disabled={saving || selected.length !== MAX_XI || !captain || !viceCaptain} onClick={saveTeam} className="min-h-11 rounded-lg bg-emerald-500 px-4 text-xs font-bold text-slate-950 disabled:cursor-not-allowed disabled:opacity-40">{saving ? 'Saving…' : saved ? 'Update saved XI' : 'Save XI'}</button>
      </div>
      {saved && <p role="status" className="text-[11px] text-emerald-300">Your XI is saved to your account for this match cycle.</p>}
      {saveError && <p role="alert" className="text-[11px] text-rose-400">{saveError}</p>}
      {!user && <p className="text-[10px] text-slate-500">Sign in to save your XI across visits and devices.</p>}
      <p className="text-[10px] leading-relaxed text-slate-500">Scoring: 1 per run, +1 per four, +2 per six, +25 per wicket, +1 per dot ball; milestone and economy bonuses apply. Captain and vice-captain multipliers are applied. Figures update only from deliveries recorded in this match cycle. This is an illustrative Krikbuzz scoring system, not an official fantasy-sports scoring rule.</p>
    </section>
  );
}
