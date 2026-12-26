import React, { useEffect, useState } from 'react';
import { CalendarPlus, Flag, Plus, RefreshCw, Trophy } from 'lucide-react';
import { api } from '../api.js';

const FORMATS = ['T5', 'T10', 'T20', 'ODI', 'TEST', 'CUSTOM'];

export function TournamentManager({ onOpenMatch }) {
  const [tournaments, setTournaments] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [fixtures, setFixtures] = useState([]);
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tournamentForm, setTournamentForm] = useState({ name: '', format: 'T20', season: '', organizer: '' });
  const [fixtureForm, setFixtureForm] = useState({
    teamA: '', shortA: '', teamB: '', shortB: '', venue: '', scheduledAt: '',
  });

  async function loadTournaments(preferredId = '') {
    setLoading(true);
    setError('');
    try {
      const [result, matchResult] = await Promise.all([api.listTournaments(), api.listMatches()]);
      const items = result.tournaments || [];
      setTournaments(items);
      setMatches(matchResult.matches || []);
      const nextId = preferredId || (items.some((item) => item.id === selectedId) ? selectedId : items[0]?.id || '');
      setSelectedId(nextId);
      if (nextId) {
        const fixtureResult = await api.listFixtures(nextId);
        setFixtures(fixtureResult.fixtures || []);
      } else {
        setFixtures([]);
      }
    } catch (err) {
      setError(err.message || 'Could not load tournaments');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadTournaments(); }, []);

  async function selectTournament(id) {
    setSelectedId(id);
    setFixtures([]);
    if (!id) return;
    try {
      const result = await api.listFixtures(id);
      setFixtures(result.fixtures || []);
    } catch (err) {
      setError(err.message || 'Could not load fixtures');
    }
  }

  async function createTournament(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api.createTournament(tournamentForm);
      setTournamentForm({ name: '', format: 'T20', season: '', organizer: '' });
      setNotice('Tournament created.');
      await loadTournaments(result.tournament.id);
    } catch (err) {
      setError(err.message || 'Could not create tournament');
    } finally {
      setBusy(false);
    }
  }

  async function createFixture(event) {
    event.preventDefault();
    if (!selectedId || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        teamA: { name: fixtureForm.teamA, shortName: fixtureForm.shortA },
        teamB: { name: fixtureForm.teamB, shortName: fixtureForm.shortB },
        venue: fixtureForm.venue,
        scheduledAt: fixtureForm.scheduledAt ? new Date(fixtureForm.scheduledAt).toISOString() : null,
      };
      const result = await api.createFixture(selectedId, payload);
      setFixtures((current) => [...current, result.fixture].sort((a, b) => (a.scheduledAt || '').localeCompare(b.scheduledAt || '')));
      setFixtureForm({ teamA: '', shortA: '', teamB: '', shortB: '', venue: '', scheduledAt: '' });
      setNotice('Fixture added to the schedule.');
    } catch (err) {
      setError(err.message || 'Could not create fixture');
    } finally {
      setBusy(false);
    }
  }

  async function changeTournamentStatus(status) {
    if (!selectedId || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.updateTournamentStatus(selectedId, status);
      setTournaments((items) => items.map((item) => item.id === selectedId ? { ...item, status } : item));
      setNotice(`Tournament marked ${status}.`);
    } catch (err) {
      setError(err.message || 'Could not update tournament');
    } finally {
      setBusy(false);
    }
  }

  async function changeFixtureStatus(id, status) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api.updateFixtureStatus(id, status);
      setFixtures((items) => items.map((item) => item.id === id ? result.fixture : item));
      setNotice('Fixture status updated.');
    } catch (err) {
      setError(err.message || 'Could not update fixture');
    } finally {
      setBusy(false);
    }
  }

  async function linkFixtureMatchForFixture(id, matchId) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api.linkFixtureMatch(id, matchId);
      setFixtures((items) => items.map((item) => item.id === id ? result.fixture : item));
      setNotice(matchId ? 'Fixture linked to its match centre.' : 'Match centre link removed.');
    } catch (err) {
      setError(err.message || 'Could not link match centre');
    } finally {
      setBusy(false);
    }
  }

  const selected = tournaments.find((item) => item.id === selectedId);

  return (
    <section className="mx-auto mt-5 max-w-6xl px-3 sm:px-4" aria-labelledby="tournament-manager-title">
      <div className="rounded-2xl border border-slate-800 bg-pitch-900 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-400"><Trophy className="h-3.5 w-3.5" /> Admin workspace</p>
            <h2 id="tournament-manager-title" className="mt-1 text-lg font-black text-white">Tournament & fixture management</h2>
            <p className="mt-1 text-xs text-slate-400">Create competitions, publish fixtures and maintain their schedule status.</p>
          </div>
          <button type="button" onClick={() => loadTournaments(selectedId)} disabled={loading || busy} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
        </div>

        {error && <p role="alert" className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2 text-xs text-rose-200">{error}</p>}
        {notice && <p role="status" className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2 text-xs text-emerald-200">{notice}</p>}

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <form onSubmit={createTournament} className="rounded-xl border border-slate-800 bg-pitch-950/60 p-3">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white"><Plus className="h-4 w-4 text-emerald-400" /> Create tournament</h3>
            <label className="mb-1 block text-[11px] text-slate-400" htmlFor="tournament-name">Tournament name</label>
            <input id="tournament-name" required minLength={3} maxLength={100} value={tournamentForm.name} onChange={(e) => setTournamentForm({ ...tournamentForm, name: e.target.value })} placeholder="e.g. City Premier League" className="mb-2 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] text-slate-400">Format
                <select value={tournamentForm.format} onChange={(e) => setTournamentForm({ ...tournamentForm, format: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-white">{FORMATS.map((format) => <option key={format}>{format}</option>)}</select>
              </label>
              <label className="text-[11px] text-slate-400">Season
                <input maxLength={40} value={tournamentForm.season} onChange={(e) => setTournamentForm({ ...tournamentForm, season: e.target.value })} placeholder="2027" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
              </label>
            </div>
            <label className="mt-2 block text-[11px] text-slate-400">Organizer
              <input maxLength={100} value={tournamentForm.organizer} onChange={(e) => setTournamentForm({ ...tournamentForm, organizer: e.target.value })} placeholder="Organizer (optional)" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
            </label>
            <button disabled={busy} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"><Plus className="h-3.5 w-3.5" /> Create tournament</button>
          </form>

          <div className="rounded-xl border border-slate-800 bg-pitch-950/60 p-3">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white"><Flag className="h-4 w-4 text-amber-400" /> Competition schedule</h3>
            {loading ? <p className="text-xs text-slate-500">Loading tournaments…</p> : tournaments.length === 0 ? <p className="text-xs text-slate-500">No tournaments yet. Create one to start a schedule.</p> : <>
              <label htmlFor="tournament-select" className="mb-1 block text-[11px] text-slate-400">Select tournament</label>
              <select id="tournament-select" value={selectedId} onChange={(e) => selectTournament(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white">{tournaments.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.season || item.format}</option>)}</select>
              {selected && <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-slate-400">{selected.format} {selected.season && `· ${selected.season}`} {selected.organizer && `· ${selected.organizer}`}</p>
                <select aria-label="Tournament status" value={selected.status} disabled={busy} onChange={(e) => changeTournamentStatus(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] text-white"><option value="upcoming">Upcoming</option><option value="ongoing">Ongoing</option><option value="completed">Completed</option></select>
              </div>}
              <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
                {fixtures.length === 0 ? <p className="rounded-lg border border-dashed border-slate-700 p-3 text-center text-xs text-slate-500">No fixtures published for this tournament.</p> : fixtures.map((fixture) => <article key={fixture.id} className="rounded-lg border border-slate-800 bg-slate-900/70 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-white">{fixture.teamA.shortName} <span className="text-slate-500">vs</span> {fixture.teamB.shortName}</p>
                    <select aria-label={`Status for ${fixture.teamA.shortName} vs ${fixture.teamB.shortName}`} value={fixture.status} disabled={busy} onChange={(e) => changeFixtureStatus(fixture.id, e.target.value)} className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[10px] text-slate-200"><option value="scheduled">Scheduled</option><option value="live">Live</option><option value="completed">Completed</option><option value="abandoned">Abandoned</option></select>
                  </div>
                  <p className="mt-1 text-[10px] text-slate-500">{fixture.venue || 'Venue TBA'}{fixture.scheduledAt ? ` · ${new Date(fixture.scheduledAt).toLocaleString()}` : ' · Date TBA'}</p>
                  <label className="mt-2 block text-[10px] text-slate-400">Linked match centre
                    <select aria-label={`Match centre for ${fixture.teamA.shortName} vs ${fixture.teamB.shortName}`} value={fixture.matchId || ''} disabled={busy} onChange={(event) => linkFixtureMatchForFixture(fixture.id, event.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-[11px] text-slate-200">
                      <option value="">Not linked</option>
                      {matches.filter((match) => [match.teamA?.shortName, match.teamB?.shortName].sort().join('|') === [fixture.teamA.shortName, fixture.teamB.shortName].sort().join('|')).map((match) => <option key={match.id} value={match.id}>{match.title} · {match.status}</option>)}
                    </select>
                  </label>
                  {fixture.matchId && onOpenMatch && <button type="button" onClick={() => onOpenMatch(fixture.matchId)} className="mt-2 text-[10px] font-bold text-emerald-300 hover:text-emerald-200">Open match centre →</button>}
                </article>)}
              </div>
            </>}
          </div>
        </div>

        {selectedId && <form onSubmit={createFixture} className="mt-4 rounded-xl border border-slate-800 bg-pitch-950/60 p-3">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white"><CalendarPlus className="h-4 w-4 text-sky-400" /> Add fixture</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-[11px] text-slate-400">Team A name<input required minLength={2} maxLength={80} value={fixtureForm.teamA} onChange={(e) => setFixtureForm({ ...fixtureForm, teamA: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" /></label>
            <label className="text-[11px] text-slate-400">Team A short name<input required minLength={2} maxLength={8} value={fixtureForm.shortA} onChange={(e) => setFixtureForm({ ...fixtureForm, shortA: e.target.value })} placeholder="IND" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm uppercase text-white" /></label>
            <label className="text-[11px] text-slate-400">Team B name<input required minLength={2} maxLength={80} value={fixtureForm.teamB} onChange={(e) => setFixtureForm({ ...fixtureForm, teamB: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" /></label>
            <label className="text-[11px] text-slate-400">Team B short name<input required minLength={2} maxLength={8} value={fixtureForm.shortB} onChange={(e) => setFixtureForm({ ...fixtureForm, shortB: e.target.value })} placeholder="AUS" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm uppercase text-white" /></label>
            <label className="text-[11px] text-slate-400">Venue<input maxLength={160} value={fixtureForm.venue} onChange={(e) => setFixtureForm({ ...fixtureForm, venue: e.target.value })} placeholder="Venue (optional)" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" /></label>
            <label className="text-[11px] text-slate-400">Scheduled date & time<input type="datetime-local" value={fixtureForm.scheduledAt} onChange={(e) => setFixtureForm({ ...fixtureForm, scheduledAt: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" /></label>
          </div>
          <button disabled={busy} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-sky-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"><Plus className="h-3.5 w-3.5" /> Publish fixture</button>
        </form>}
      </div>
    </section>
  );
}
