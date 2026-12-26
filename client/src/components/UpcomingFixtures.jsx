import React, { useEffect, useState } from 'react';
import { CalendarDays, MapPin } from 'lucide-react';
import { api } from '../api.js';

export function UpcomingFixtures({ onOpenMatch }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const { tournaments } = await api.listTournaments();
        const schedules = await Promise.all((tournaments || []).map(async (tournament) => {
          const result = await api.listFixtures(tournament.id);
          return (result.fixtures || []).map((fixture) => ({ ...fixture, tournament }));
        }));
        const fixtures = schedules.flat().filter((fixture) => fixture.status === 'scheduled' || fixture.status === 'live');
        fixtures.sort((a, b) => {
          if (a.status !== b.status) return a.status === 'live' ? -1 : 1;
          if (!a.scheduledAt) return 1;
          if (!b.scheduledAt) return -1;
          return new Date(a.scheduledAt) - new Date(b.scheduledAt);
        });
        if (!cancelled) setItems(fixtures);
      } catch (err) {
        if (!cancelled) setError(err.message || 'Could not load fixture schedule');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, []);

  if (loading) return <section className="mx-auto mt-5 max-w-6xl px-3 sm:px-4"><p className="text-xs text-slate-500">Loading upcoming fixtures…</p></section>;
  if (error) return <section className="mx-auto mt-5 max-w-6xl px-3 sm:px-4"><p role="status" className="text-xs text-slate-500">{error}</p></section>;
  if (!items.length) return null;

  return (
    <section className="mx-auto mt-5 max-w-6xl px-3 sm:px-4" aria-labelledby="upcoming-fixtures-title">
      <div className="mb-3 flex items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-sky-400">Competition calendar</p>
          <h2 id="upcoming-fixtures-title" className="mt-1 text-lg font-black text-white">Upcoming fixtures</h2>
        </div>
        <span className="text-[11px] text-slate-500">{items.length} scheduled / live</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((fixture) => (
          <article key={fixture.id} className="rounded-xl border border-slate-800 bg-pitch-900 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-slate-500">{fixture.tournament.name}</span>
              <span className={`rounded-full px-2 py-1 text-[9px] font-black ${fixture.status === 'live' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-sky-500/15 text-sky-300'}`}>{fixture.status === 'live' ? 'LIVE' : 'SCHEDULED'}</span>
            </div>
            <p className="mt-3 text-sm font-black text-white">{fixture.teamA.shortName} <span className="text-slate-500">vs</span> {fixture.teamB.shortName}</p>
            <p className="mt-1 text-[11px] text-slate-400">{fixture.teamA.name} · {fixture.teamB.name}</p>
            <div className="mt-3 space-y-1 text-[10px] text-slate-500">
              <p className="flex items-center gap-1.5"><CalendarDays className="h-3 w-3" />{fixture.scheduledAt ? new Date(fixture.scheduledAt).toLocaleString() : 'Date to be announced'}</p>
              <p className="flex items-center gap-1.5"><MapPin className="h-3 w-3" />{fixture.venue || 'Venue to be announced'}</p>
            </div>
            {fixture.matchId && <button type="button" onClick={() => onOpenMatch?.(fixture.matchId)} className="mt-3 text-[11px] font-bold text-emerald-300 hover:text-emerald-200">Open live match centre →</button>}
          </article>
        ))}
      </div>
      <p className="mt-2 text-[10px] text-slate-600">Schedules are created by tournament administrators. Unlinked fixtures do not display invented scores.</p>
    </section>
  );
}
