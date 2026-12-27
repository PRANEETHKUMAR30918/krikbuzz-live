import React, { useMemo, useState } from 'react';
import { ExternalLiveScores } from './ExternalLiveScores.jsx';
import { CalendarDays, Heart, Radio, Search, Trophy } from 'lucide-react';

const FILTERS = [
  { id: 'all', label: 'All matches' },
  { id: 'live', label: 'Live now' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'completed', label: 'Results' },
  { id: 'favorites', label: 'Following' },
];

function readSavedIds(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function readFavorites() {
  return readSavedIds('krikbuzz_favorite_matches');
}

function MatchCard({ match, favorite, onFavorite, onOpen }) {
  const score = match.scorecard || match.innings1 || null;
  const teamA = match.teamA || {};
  const teamB = match.teamB || {};
  const status = match.status === 'live' ? 'LIVE' : match.status === 'completed' ? 'RESULT' : 'UPCOMING';
  const statusStyle = match.status === 'live'
    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
    : match.status === 'completed'
      ? 'border-slate-700 bg-slate-800 text-slate-300'
      : 'border-amber-500/30 bg-amber-500/10 text-amber-300';

  return (
    <article className="rounded-2xl border border-slate-800 bg-pitch-900 p-4 transition hover:border-emerald-500/40 hover:bg-slate-900/70">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
            {match.format || 'Cricket'} · {match.venue || 'Venue to be announced'}
          </p>
          <h3 className="mt-1 truncate text-sm font-bold text-white">{match.title || `${teamA.name || 'Team A'} vs ${teamB.name || 'Team B'}`}</h3>
        </div>
        <span className={`shrink-0 rounded-full border px-2 py-1 text-[9px] font-black tracking-wider ${statusStyle}`}>
          {match.status === 'live' && <span className="mr-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />}
          {status}
        </span>
      </div>

      <div className="my-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-slate-200"><span className="mr-1.5">{teamA.flag || '🏏'}</span>{teamA.shortName || teamA.name || 'Team A'}</p>
          <p className="mt-1 font-mono text-xl font-black text-white">
            {score ? `${score.runs ?? 0}/${score.wickets ?? 0}` : '—'}
          </p>
          {score && <p className="text-[10px] text-slate-500">{score.overs || '0.0'} overs</p>}
        </div>
        <span className="text-[10px] font-bold text-slate-600">VS</span>
        <div className="min-w-0 text-right">
          <p className="truncate text-xs font-semibold text-slate-200">{teamB.shortName || teamB.name || 'Team B'}<span className="ml-1.5">{teamB.flag || '🏏'}</span></p>
          <p className="mt-1 truncate text-sm font-bold text-slate-400">{match.resultText || (match.status === 'live' ? 'In progress' : match.status === 'completed' ? 'Match completed' : 'Scheduled')}</p>
          <p className="text-[10px] text-slate-500">{match.status === 'live' ? `Cycle ${match.cycle || 1}` : 'Match centre'}</p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-slate-800 pt-3">
        <button type="button" onClick={onOpen} className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-pitch-950 transition hover:bg-emerald-400">
          Open match centre
        </button>
        <button type="button" onClick={onFavorite} aria-pressed={favorite} aria-label={favorite ? 'Remove match from following' : 'Follow match'} className={`rounded-lg border p-2 transition ${favorite ? 'border-rose-500/30 bg-rose-500/10 text-rose-300' : 'border-slate-700 text-slate-400 hover:text-rose-300'}`}>
          <Heart className="h-4 w-4" fill={favorite ? 'currentColor' : 'none'} />
        </button>
      </div>
    </article>
  );
}

export function CricketHome({ matches = [], onOpenMatch }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [view, setView] = useState('matches');
  const [favorites, setFavorites] = useState(readFavorites);
  const [favoriteTeams, setFavoriteTeams] = useState(() => readSavedIds('krikbuzz_favorite_teams'));
  const [favoritePlayers, setFavoritePlayers] = useState(() => readSavedIds('krikbuzz_favorite_players'));
  const [directoryFilter, setDirectoryFilter] = useState('all');

  function toggleFavorite(id) {
    setFavorites((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
      try { localStorage.setItem('krikbuzz_favorite_matches', JSON.stringify(next)); } catch { /* storage is optional */ }
      return next;
    });
  }

  function toggleSavedId(storageKey, setter, id) {
    setter((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
      try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* storage is optional */ }
      return next;
    });
  }

  const visibleMatches = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return matches.filter((match) => {
      const status = match.status === 'live' ? 'live' : match.status === 'completed' ? 'completed' : 'upcoming';
      const matchesFilter = filter === 'all' || (filter === 'favorites' ? favorites.includes(match.id) : filter === status);
      const haystack = [match.title, match.format, match.venue, match.teamA?.name, match.teamA?.shortName, ...(match.teamA?.players || []), match.teamB?.name, match.teamB?.shortName, ...(match.teamB?.players || [])].filter(Boolean).join(' ').toLowerCase();
      return matchesFilter && (!normalized || haystack.includes(normalized));
    }).sort((a, b) => {
      const rank = { live: 0, paused: 1, completed: 2 };
      return (rank[a.status] ?? 3) - (rank[b.status] ?? 3);
    });
  }, [matches, query, filter, favorites]);

  const teams = useMemo(() => {
    const index = new Map();
    matches.forEach((match) => {
      [match.teamA, match.teamB].filter(Boolean).forEach((team) => {
        const key = team.id || team.shortName || team.name;
        if (!key) return;
        const current = index.get(key) || { ...team, matchIds: [], liveCount: 0 };
        current.matchIds = [...new Set([...current.matchIds, match.id])];
        if (match.status === 'live') current.liveCount += 1;
        index.set(key, current);
      });
    });
    return [...index.values()].filter((team) => !query.trim() || `${team.name} ${team.shortName}`.toLowerCase().includes(query.trim().toLowerCase()));
  }, [matches, query]);

  const players = useMemo(() => {
    const index = new Map();
    matches.forEach((match) => {
      [match.teamA, match.teamB].filter(Boolean).forEach((team) => {
        (team.players || []).forEach((name) => {
          const key = `${team.shortName || team.name}:${name}`;
          const current = index.get(key) || { name, team, matchIds: [], runs: 0, balls: 0, fours: 0, sixes: 0, wickets: 0, conceded: 0, legalBalls: 0 };
          current.matchIds = [...new Set([...current.matchIds, match.id])];
          for (const innings of [match.innings1, match.innings2].filter(Boolean)) {
            const batting = (innings.batting || []).find((row) => row.name === name);
            if (batting) {
              current.runs += Number(batting.runs || 0);
              current.balls += Number(batting.balls || 0);
              current.fours += Number(batting.fours || 0);
              current.sixes += Number(batting.sixes || 0);
            }
            const bowling = (innings.bowling || []).find((row) => row.name === name);
            if (bowling) {
              current.wickets += Number(bowling.wickets || 0);
              current.conceded += Number(bowling.runs || 0);
              const [overs = '0', balls = '0'] = String(bowling.overs || '0.0').split('.');
              current.legalBalls += Number(overs) * 6 + Number(balls);
            }
          }
          index.set(key, current);
        });
      });
    });
    return [...index.values()].filter((player) => !query.trim() || `${player.name} ${player.team.name} ${player.team.shortName}`.toLowerCase().includes(query.trim().toLowerCase()));
  }, [matches, query]);

  const liveCount = matches.filter((match) => match.status === 'live').length;
  const upcomingCount = matches.filter((match) => match.status !== 'live' && match.status !== 'completed').length;
  const completedCount = matches.filter((match) => match.status === 'completed').length;

  return (
    <main className="mx-auto max-w-6xl px-3 pb-24 pt-6 sm:px-4 lg:pb-10">
      <section className="relative overflow-hidden rounded-3xl border border-slate-800 bg-gradient-to-br from-emerald-950 via-pitch-900 to-slate-950 p-5 sm:p-8">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="relative max-w-2xl">
          <p className="text-[10px] font-black uppercase tracking-[0.22em] text-emerald-300">The game, in real time</p>
          <h2 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl">Every ball. Every moment.</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-300">Follow live match centres, explore scorecards and keep your favourite fixtures close.</p>
          <div className="mt-5 flex flex-wrap gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 font-semibold text-emerald-200"><Radio className="h-3 w-3" /> {liveCount} live</span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900/60 px-3 py-1.5 font-semibold text-slate-300"><CalendarDays className="h-3 w-3" /> {upcomingCount} upcoming</span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900/60 px-3 py-1.5 font-semibold text-slate-300"><Trophy className="h-3 w-3" /> {completedCount} results</span>
          </div>
        </div>
      </section>

      <ExternalLiveScores />

      <section className="mt-7">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-400">Match centre</p>
            <h2 className="mt-1 text-xl font-black text-white">Discover cricket</h2>
          </div>
          <label className="relative block w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search teams, matches, venues…" aria-label="Search matches, teams and venues" className="w-full rounded-xl border border-slate-700 bg-pitch-900 py-2.5 pl-9 pr-3 text-xs text-white outline-none placeholder:text-slate-500 focus:border-emerald-500" />
          </label>
        </div>

        <div className="mt-4 flex gap-2 border-b border-slate-800" role="tablist" aria-label="Cricket directory">
          {[
            { id: 'matches', label: 'Matches' },
            { id: 'teams', label: 'Teams' },
            { id: 'players', label: 'Players' },
          ].map((item) => (
            <button key={item.id} type="button" role="tab" aria-selected={view === item.id} onClick={() => setView(item.id)} className={`border-b-2 px-3 py-2.5 text-xs font-bold transition ${view === item.id ? 'border-emerald-400 text-emerald-300' : 'border-transparent text-slate-500 hover:text-white'}`}>
              {item.label}
            </button>
          ))}
        </div>

        {view !== 'matches' && (
          <div className="mt-4 flex gap-2" role="group" aria-label="Filter directory">
            <button type="button" onClick={() => setDirectoryFilter('all')} aria-pressed={directoryFilter === 'all'} className={`rounded-full border px-3 py-2 text-[11px] font-bold ${directoryFilter === 'all' ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200' : 'border-slate-800 bg-pitch-900 text-slate-400'}`}>All</button>
            <button type="button" onClick={() => setDirectoryFilter('following')} aria-pressed={directoryFilter === 'following'} className={`rounded-full border px-3 py-2 text-[11px] font-bold ${directoryFilter === 'following' ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200' : 'border-slate-800 bg-pitch-900 text-slate-400'}`}>Following</button>
          </div>
        )}
        <div className="mt-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter matches">
          {FILTERS.map((item) => (
            <button key={item.id} type="button" onClick={() => setFilter(item.id)} aria-pressed={filter === item.id} className={`shrink-0 rounded-full border px-3 py-2 text-[11px] font-bold transition ${filter === item.id ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200' : 'border-slate-800 bg-pitch-900 text-slate-400 hover:text-white'}`}>
              {item.label}
            </button>
          ))}
        </div>

        {view === 'matches' && (
          <>
            <div className="mt-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter matches">
              {FILTERS.map((item) => (
                <button key={item.id} type="button" onClick={() => setFilter(item.id)} aria-pressed={filter === item.id} className={`shrink-0 rounded-full border px-3 py-2 text-[11px] font-bold transition ${filter === item.id ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200' : 'border-slate-800 bg-pitch-900 text-slate-400 hover:text-white'}`}>
                  {item.label}
                </button>
              ))}
            </div>
            {visibleMatches.length ? (
              <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                {visibleMatches.map((match) => (
                  <MatchCard key={match.id} match={match} favorite={favorites.includes(match.id)} onFavorite={() => toggleFavorite(match.id)} onOpen={() => onOpenMatch(match.id)} />
                ))}
              </div>
            ) : (
              <div className="mt-4 rounded-2xl border border-dashed border-slate-800 p-10 text-center">
                <Search className="mx-auto h-6 w-6 text-slate-600" />
                <p className="mt-3 text-sm font-semibold text-slate-300">No matches found</p>
                <p className="mt-1 text-xs text-slate-500">Try another search or switch the match filter.</p>
                <button type="button" onClick={() => { setQuery(''); setFilter('all'); }} className="mt-3 text-xs font-bold text-emerald-300 hover:text-emerald-200">Clear filters</button>
              </div>
            )}
          </>
        )}

        {view === 'teams' && (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {teams.filter((team) => directoryFilter !== 'following' || favoriteTeams.includes(team.shortName || team.name)).map((team) => (
              <article key={team.id || team.shortName || team.name} className="rounded-2xl border border-slate-800 bg-pitch-900 p-4">
                <div className="flex items-center gap-3">
                  <span className="text-3xl" aria-hidden="true">{team.flag || '🏏'}</span>
                  <div className="min-w-0"><h3 className="truncate text-sm font-bold text-white">{team.name}</h3><p className="text-[10px] text-slate-500">{team.shortName || 'Team'}</p></div>
                </div>
                <div className="mt-4 flex justify-between text-xs text-slate-400"><span>{team.matchIds.length} fixture(s)</span><span>{team.liveCount} live</span></div>
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => onOpenMatch(team.matchIds[0])} className="flex-1 rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-slate-200 hover:border-emerald-500/40 hover:text-emerald-300">Open team fixture</button>
                  <button type="button" onClick={() => toggleSavedId('krikbuzz_favorite_teams', setFavoriteTeams, team.shortName || team.name)} aria-pressed={favoriteTeams.includes(team.shortName || team.name)} aria-label={favoriteTeams.includes(team.shortName || team.name) ? 'Unfollow team' : 'Follow team'} className="rounded-lg border border-slate-700 p-2 text-rose-300"><Heart className="h-4 w-4" fill={favoriteTeams.includes(team.shortName || team.name) ? 'currentColor' : 'none'} /></button>
                </div>
              </article>
            ))}
            {!teams.some((team) => directoryFilter !== 'following' || favoriteTeams.includes(team.shortName || team.name)) && <p className="col-span-full py-10 text-center text-xs text-slate-500">No followed teams match this search.</p>}
          </div>
        )}

        {view === 'players' && (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {players.filter((player) => directoryFilter !== 'following' || favoritePlayers.includes(`${player.team.shortName || player.team.name}:${player.name}`)).map((player) => (
              <article key={`${player.team.shortName || player.team.name}:${player.name}`} className="rounded-2xl border border-slate-800 bg-pitch-900 p-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-800 text-lg font-black text-emerald-300">{player.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</div>
                  <div className="min-w-0"><h3 className="truncate text-sm font-bold text-white">{player.name}</h3><p className="text-[10px] text-slate-500">{player.team.name}</p></div>
                </div>
                <div className="mt-3 grid grid-cols-4 gap-2 rounded-xl bg-slate-950/60 p-2 text-center">
                  <div><p className="font-mono text-sm font-bold text-white">{player.runs}</p><p className="text-[9px] uppercase text-slate-500">Runs</p></div>
                  <div><p className="font-mono text-sm font-bold text-white">{player.wickets}</p><p className="text-[9px] uppercase text-slate-500">Wkts</p></div>
                  <div><p className="font-mono text-sm font-bold text-white">{player.balls ? ((player.runs / player.balls) * 100).toFixed(0) : '—'}</p><p className="text-[9px] uppercase text-slate-500">SR</p></div>
                  <div><p className="font-mono text-sm font-bold text-white">{player.legalBalls ? (player.conceded / (player.legalBalls / 6)).toFixed(1) : '—'}</p><p className="text-[9px] uppercase text-slate-500">Econ</p></div>
                </div>
                <p className="mt-2 text-[10px] text-slate-500">Aggregated from available match scorecards · {player.matchIds.length} listed match(es)</p>
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => onOpenMatch(player.matchIds[0])} className="flex-1 rounded-lg border border-slate-700 px-3 py-2 text-xs font-bold text-slate-200 hover:border-emerald-500/40 hover:text-emerald-300">View match context</button>
                  <button type="button" onClick={() => toggleSavedId('krikbuzz_favorite_players', setFavoritePlayers, `${player.team.shortName || player.team.name}:${player.name}`)} aria-pressed={favoritePlayers.includes(`${player.team.shortName || player.team.name}:${player.name}`)} aria-label={favoritePlayers.includes(`${player.team.shortName || player.team.name}:${player.name}`) ? 'Unfollow player' : 'Follow player'} className="rounded-lg border border-slate-700 p-2 text-rose-300"><Heart className="h-4 w-4" fill={favoritePlayers.includes(`${player.team.shortName || player.team.name}:${player.name}`) ? 'currentColor' : 'none'} /></button>
                </div>
              </article>
            ))}
            {!players.some((player) => directoryFilter !== 'following' || favoritePlayers.includes(`${player.team.shortName || player.team.name}:${player.name}`)) && <p className="col-span-full py-10 text-center text-xs text-slate-500">No followed players match this search.</p>}
          </div>
        )}
      </section>
    </main>
  );
}
