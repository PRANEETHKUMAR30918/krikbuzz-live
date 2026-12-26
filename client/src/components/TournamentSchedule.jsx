import React, { useEffect, useState } from 'react';
import { CalendarDays, ChevronDown, ExternalLink, Trophy } from 'lucide-react';
import { api } from '../api.js';

function formatScheduleDate(value) {
  if (!value) return 'Date to be announced';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Date to be announced';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function TournamentSchedule({ onOpenMatch }) {
  const [tournaments, setTournaments] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [fixtures, setFixtures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const result = await api.listTournaments();
        if (cancelled) return;
        const items = result.tournaments || [];
        setTournaments(items);
        const active = items.find((item) => item.status !== 'completed') || items[0];
        setSelectedId(active?.id || '');
        if (active) {
          const fixtureResult = await api.listFixtures(active.id);
          if (!cancelled) setFixtures(fixtureResult.fixtures || []);
        } else {
          setFixtures([]);
        }
      } catch (err) {
        if (!cancelled) setError(err.message || 'Tournament schedules are temporarily unavailable.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  async function selectTournament(id) {
    setSelectedId(id);
    setFixtures([]);
    setError('');
    if (!id) return;
    try {
      const result = await api.listFixtures(id);
      setFixtures(result.fixtures || []);
    } catch (err) {
      setError(err.message || 'Could not load this schedule.');
    }
  }

  const selected = tournaments.find((item) => item.id === selectedId);

  return (
    <section className="mx-auto mt-5 max-w-6xl px-3 sm:px-4" aria-labelledby="public-tournament-schedule">
      <div className="rounded-2xl border border-slate-800 bg-pitch-900 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-300"><Trophy className="h-3.5 w-3.5" /> Competition hub</p>
            <h2 id="public-tournament-schedule" className="mt-1 text-lg font-black text-white">Tournament schedules</h2>
            <p className="mt-1 text-xs text-slate-400">Published fixtures and their linked match centres.</p>
          </div>
          {selected && <span className="rounded-full border border-slate-700 px-2.5 py-1 text-[10px] text-slate-300">{selected.format}{selected.season ? ` · ${selected.season}` : ''} · {selected.status}</span>}
        </div>

        {loading ? <p className="mt-4 text-xs text-slate-500" role="status">Loading published schedules…</p> : error ? <p className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200" role="alert">{error}</p> : tournaments.length === 0 ? <p className="mt-4 rounded-lg border border-dashed border-slate-700 p-4 text-center text-xs text-slate-500">No tournament schedules have been published yet.</p> : (
          <>
            <label className="mt-4 block max-w-xl text-[11px] text-slate-400" htmlFor="public-tournament-select">Choose a tournament
              <span className="relative mt-1 block">
                <select id="public-tournament-select" value={selectedId} onChange={(event) => selectTournament(event.target.value)} className="w-full appearance-none rounded-lg border border-slate-700 bg-pitch-950 px-3 py-2.5 pr-9 text-sm text-white">
                  {tournaments.map((item) => <option key={item.id} value={item.id}>{item.name}{item.season ? ` · ${item.season}` : ''}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-slate-500" />
              </span>
            </label>
            {fixtures.length === 0 ? <p className="mt-3 rounded-lg border border-dashed border-slate-700 p-4 text-center text-xs text-slate-500">No fixtures are available for this tournament yet.</p> : (
              <div className="mt-3 grid gap-2 md:grid-cols-2">
                {fixtures.map((fixture) => (
                  <article key={fixture.id} className="rounded-xl border border-slate-800 bg-pitch-950/60 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-slate-800 px-2 py-1 text-[9px] font-bold uppercase tracking-wide text-slate-300">{fixture.status}</span>
                      <span className="text-[10px] text-slate-500">{formatScheduleDate(fixture.scheduledAt)}</span>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-white">{fixture.teamA.shortName}</p><p className="truncate text-[10px] text-slate-500">{fixture.teamA.name}</p></div>
                      <span className="text-[10px] font-bold text-slate-600">VS</span>
                      <div className="min-w-0 flex-1 text-right"><p className="truncate text-sm font-bold text-white">{fixture.teamB.shortName}</p><p className="truncate text-[10px] text-slate-500">{fixture.teamB.name}</p></div>
                    </div>
                    <p className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-500"><CalendarDays className="h-3 w-3" /> {fixture.venue || 'Venue to be announced'}</p>
                    {fixture.matchId && onOpenMatch && <button type="button" onClick={() => onOpenMatch(fixture.matchId)} className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300 hover:text-emerald-200">Open match centre <ExternalLink className="h-3 w-3" /></button>}
                    {!fixture.matchId && <p className="mt-3 text-[10px] text-slate-600">Match centre not linked yet.</p>}
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
