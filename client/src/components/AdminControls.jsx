import React, { useEffect, useMemo, useState } from 'react';
import { Pause, Play, Shield, Zap } from 'lucide-react';
import { CorrectionHistoryPanel } from './CorrectionHistoryPanel.jsx';

const controlClass = 'w-full rounded-lg border border-slate-700 bg-pitch-950 px-2.5 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none';
const buttonClass = 'rounded-lg border border-slate-700 bg-pitch-950 px-2.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/60 hover:text-white disabled:cursor-not-allowed disabled:opacity-50';

function activeBatters(match) {
  const scorecard = match.innings === 2 ? match.innings2 : match.innings1;
  return scorecard?.currentBatters || [];
}

export function AdminControls({ match, balls = [], onSimulate, onCorrectDelivery }) {
  const [busy, setBusy] = useState(false);
  const battingPlayers = match.battingTeam?.players || [];
  const bowlingPlayers = match.bowlingTeam?.players || [];
  const scorecard = match.innings === 2 ? match.innings2 : match.innings1;
  const batters = useMemo(() => activeBatters(match), [match]);
  const dismissedPlayers = (scorecard?.batting || []).filter((player) => player.out).map((player) => player.name);
  const eligibleBatters = battingPlayers.filter((player) => !dismissedPlayers.includes(player));
  const defaultStriker = batters.find((player) => player.onStrike)?.name || batters[0]?.name || eligibleBatters[0] || '';
  const defaultNonStriker = batters.find((player) => !player.onStrike)?.name || eligibleBatters.find((name) => name !== defaultStriker) || '';
  const defaultBowler = match.innings === 2 ? match.innings2?.currentBowler?.name : match.innings1?.currentBowler?.name;

  const [batter, setBatter] = useState(defaultStriker);
  const [nonStriker, setNonStriker] = useState(defaultNonStriker);
  const [bowler, setBowler] = useState(defaultBowler || bowlingPlayers[0] || '');
  const [runs, setRuns] = useState('0');
  const [extraType, setExtraType] = useState('');
  const [isWicket, setIsWicket] = useState(false);
  const [wicketType, setWicketType] = useState('caught');
  const [dismissedBatter, setDismissedBatter] = useState(defaultStriker);
  const [shotAngle, setShotAngle] = useState('');
  const [shotDistance, setShotDistance] = useState('');
  const [pitchX, setPitchX] = useState('');
  const [pitchY, setPitchY] = useState('');
  const [correctionRuns, setCorrectionRuns] = useState('0');
  const [correctionExtra, setCorrectionExtra] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionWicket, setCorrectionWicket] = useState(false);
  const [correctionWicketType, setCorrectionWicketType] = useState('caught');
  const [correctionDismissed, setCorrectionDismissed] = useState('');
  const [correctionError, setCorrectionError] = useState('');
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const latestDelivery = useMemo(() => [...balls].sort((a, b) => Number(b.seq) - Number(a.seq))[0] || null, [balls]);
  const selectedBowlerFigures = (scorecard?.bowling || []).find((entry) => entry.name === bowler);
  const bowlerLegalBalls = Number(selectedBowlerFigures?.legalBalls || 0);
  const bowlerQuotaBalls = Math.ceil(Number(match.maxOvers || 0) / 5) * 6;
  const bowlerQuotaRemaining = Math.max(0, bowlerQuotaBalls - bowlerLegalBalls);
  const formatQuotaOvers = (legalBalls) => `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;

  useEffect(() => {
    setBatter(defaultStriker);
    setNonStriker(defaultNonStriker);
    setBowler(defaultBowler || bowlingPlayers[0] || '');
    setDismissedBatter(defaultStriker);
  }, [defaultStriker, defaultNonStriker, defaultBowler, bowlingPlayers]);

  async function trigger(payload) {
    if (busy) return;
    setBusy(true);
    try {
      await onSimulate(payload);
    } finally {
      setBusy(false);
    }
  }

  async function submitDelivery(event) {
    event.preventDefault();
    await trigger({
      runs: Number(runs),
      extraType: extraType || undefined,
      isWicket,
      wicketType: isWicket ? wicketType : undefined,
      batter,
      nonStriker,
      bowler,
      dismissedBatter: isWicket ? dismissedBatter : undefined,
      shotAngle: shotAngle === '' ? undefined : Number(shotAngle),
      shotDistance: shotDistance === '' ? undefined : Number(shotDistance),
      pitchX: pitchX === '' ? undefined : Number(pitchX),
      pitchY: pitchY === '' ? undefined : Number(pitchY),
    });
    setRuns('0');
    setExtraType('');
    setIsWicket(false);
    setShotAngle(''); setShotDistance(''); setPitchX(''); setPitchY('');
  }

  async function submitCorrection(event) {
    event.preventDefault();
    if (!latestDelivery || busy || !onCorrectDelivery) return;
    setBusy(true);
    setCorrectionError('');
    try {
      await onCorrectDelivery(latestDelivery.id, {
        runs: Number(correctionRuns),
        extraType: correctionExtra || undefined,
        isWicket: correctionWicket,
        wicketType: correctionWicket ? correctionWicketType : undefined,
        dismissedBatter: correctionWicket ? (correctionDismissed || latestDelivery.batter) : undefined,
        reason: correctionReason,
      });
      setCorrectionReason('');
      setHistoryRefresh((value) => value + 1);
    } catch (error) {
      setCorrectionError(error.message || 'Unable to correct this delivery');
    } finally {
      setBusy(false);
    }
  }

  const matchCycleComplete = Boolean(match.innings2?.isComplete);
  const activePlayers = [batter, nonStriker].filter(Boolean);

  return (
    <section className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-3" aria-label="Professional scoring console">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300">
          <Shield className="h-3.5 w-3.5" aria-hidden="true" />
          Scorer console · Innings {match.innings || 1}
        </span>
        <button
          type="button"
          disabled={busy}
          onClick={() => trigger({ action: matchCycleComplete ? 'new_cycle' : match.status === 'live' ? 'pause' : 'resume' })}
          className={buttonClass}
        >
          {matchCycleComplete ? 'Start new cycle' : match.status === 'live' ? <><Pause className="mr-1 inline h-3 w-3" />Pause match</> : <><Play className="mr-1 inline h-3 w-3" />Resume match</>}
        </button>
      </div>

      <form onSubmit={submitDelivery} className="space-y-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="space-y-1 text-[10px] font-semibold text-slate-400">
            Striker
            <select className={controlClass} value={batter} onChange={(event) => { setBatter(event.target.value); if (dismissedBatter === batter) setDismissedBatter(event.target.value); }} required>
              {eligibleBatters.map((player) => <option key={player} value={player}>{player}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-[10px] font-semibold text-slate-400">
            Non-striker
            <select className={controlClass} value={nonStriker} onChange={(event) => setNonStriker(event.target.value)} required>
              {eligibleBatters.filter((player) => player !== batter).map((player) => <option key={player} value={player}>{player}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-[10px] font-semibold text-slate-400">
            Bowler
            <select className={controlClass} value={bowler} onChange={(event) => setBowler(event.target.value)} required>
              {bowlingPlayers.map((player) => <option key={player} value={player}>{player}</option>)}
            </select>
            <span className="block pt-1 font-normal text-slate-500">
              Quota: {formatQuotaOvers(bowlerLegalBalls)} / {formatQuotaOvers(bowlerQuotaBalls)} overs · {bowlerQuotaRemaining} legal ball{bowlerQuotaRemaining === 1 ? '' : 's'} remaining
            </span>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Runs off delivery</p>
            <div className="grid grid-cols-4 gap-1.5">
              {[0, 1, 2, 3, 4, 5, 6].map((value) => (
                <button key={value} type="button" disabled={busy || (isWicket && !extraType) || (Boolean(extraType) && extraType !== 'noball' && value === 0)} aria-pressed={Number(runs) === value} onClick={() => setRuns(String(value))} className={`${buttonClass} ${Number(runs) === value ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300' : ''}`}>
                  {value === 0 ? 'Dot' : value}
                </button>
              ))}
            </div>
          </div>
          <label className="space-y-1 text-[10px] font-semibold text-slate-400">
            Extras
            <select className={controlClass} value={extraType} onChange={(event) => { setExtraType(event.target.value); if (event.target.value && Number(runs) === 0 && event.target.value !== 'noball') setRuns('1'); if (event.target.value && isWicket) setWicketType('run out'); }}>
              <option value="">No extra</option>
              <option value="wide">Wide</option>
              <option value="noball">No-ball</option>
              <option value="bye">Bye</option>
              <option value="legbye">Leg-bye</option>
            </select>
            <span className="block font-normal text-slate-500">For wides/byes/leg-byes, choose total extra runs. For no-balls, choose batter runs; one penalty run is added.</span>
          </label>
        </div>

        <details className="rounded-lg border border-slate-800 bg-pitch-950/60 p-2.5">
          <summary className="cursor-pointer text-xs font-semibold text-sky-300">Optional shot / pitch coordinates</summary>
          <p className="mt-1 text-[10px] text-slate-500">Enter only if observed by the scorer. Blank fields are never inferred.</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="text-[10px] text-slate-400">Shot angle (0–359.9°)<input aria-label="Shot angle" type="number" min="0" max="359.9" step="0.1" value={shotAngle} onChange={(event) => setShotAngle(event.target.value)} className={controlClass} /></label>
            <label className="text-[10px] text-slate-400">Shot distance (0–120 m)<input aria-label="Shot distance" type="number" min="0" max="120" step="0.1" value={shotDistance} onChange={(event) => setShotDistance(event.target.value)} className={controlClass} /></label>
            <label className="text-[10px] text-slate-400">Pitch X (0–100)<input aria-label="Pitch X coordinate" type="number" min="0" max="100" step="0.1" value={pitchX} onChange={(event) => setPitchX(event.target.value)} className={controlClass} /></label>
            <label className="text-[10px] text-slate-400">Pitch Y (0–100)<input aria-label="Pitch Y coordinate" type="number" min="0" max="100" step="0.1" value={pitchY} onChange={(event) => setPitchY(event.target.value)} className={controlClass} /></label>
          </div>
        </details>
        <div className="rounded-lg border border-slate-800 bg-pitch-950/60 p-2.5 space-y-2">
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <input type="checkbox" checked={isWicket} onChange={(event) => { setIsWicket(event.target.checked); if (event.target.checked) { if (extraType) setWicketType('run out'); else setRuns('0'); } }} />
            Wicket on this delivery
          </label>
          {isWicket && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="space-y-1 text-[10px] font-semibold text-slate-400">
                Dismissal
                <select className={controlClass} value={wicketType} onChange={(event) => { setWicketType(event.target.value); if (event.target.value !== 'run out' && dismissedBatter === nonStriker) setDismissedBatter(batter); }}>
                  {(extraType === 'wide' ? ['run out', 'stumped', 'hit wicket'] : extraType ? ['run out'] : ['bowled', 'caught', 'lbw', 'stumped', 'run out', 'hit wicket']).map((type) => <option key={type} value={type}>{type.replace(/\b\w/g, (letter) => letter.toUpperCase())}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-[10px] font-semibold text-slate-400">
                Batter dismissed
                <select className={controlClass} value={dismissedBatter} onChange={(event) => setDismissedBatter(event.target.value)}>
                  {activePlayers.map((player) => <option key={player} value={player}>{player}</option>)}
                </select>
              </label>
            </div>
          )}
        </div>

        <button type="submit" disabled={busy || matchCycleComplete || !batter || !nonStriker || !bowler || batter === nonStriker || (isWicket && !dismissedBatter) || bowlerQuotaRemaining === 0} className="w-full rounded-lg bg-emerald-500 px-3 py-2.5 text-xs font-extrabold text-pitch-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50">
          {busy ? 'Saving delivery…' : 'Record delivery'}
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-1.5 border-t border-amber-500/20 pt-2">
        <span className="mr-1 text-[10px] font-semibold text-slate-400">Quick scoring</span>
        {[0, 1, 2, 3, 4, 6].map((value) => (
          <button key={value} type="button" disabled={busy || matchCycleComplete || bowlerQuotaRemaining === 0} onClick={() => trigger({ runs: value, batter, nonStriker, bowler })} className={buttonClass}>{value === 0 ? 'Dot' : value}</button>
        ))}
        <button type="button" disabled={busy || matchCycleComplete} onClick={() => trigger({ action: 'ball' })} className={buttonClass}>
          <Zap className="mr-1 inline h-3 w-3 text-emerald-400" />Random
        </button>
      </div>
      <div className="border-t border-amber-500/20 pt-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wide text-amber-300">Correct latest delivery</span>
          <span className="text-[10px] text-slate-500">{latestDelivery ? `#${latestDelivery.seq} · ${latestDelivery.over}.${latestDelivery.ballInOver}` : 'No delivery yet'}</span>
        </div>
        <form onSubmit={submitCorrection} className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-[10px] font-semibold text-slate-400">
              Runs
              <select className={controlClass} value={correctionRuns} onChange={(event) => setCorrectionRuns(event.target.value)} disabled={correctionWicket && !correctionExtra}>
                {[0, 1, 2, 3, 4, 5, 6].map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
            <label className="space-y-1 text-[10px] font-semibold text-slate-400">
              Extras
              <select className={controlClass} value={correctionExtra} onChange={(event) => { setCorrectionExtra(event.target.value); if (event.target.value && correctionWicket) setCorrectionWicketType('run out'); }}>
                <option value="">No extra</option><option value="wide">Wide</option><option value="noball">No-ball</option><option value="bye">Bye</option><option value="legbye">Leg-bye</option>
              </select>
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={correctionWicket} onChange={(event) => { setCorrectionWicket(event.target.checked); if (event.target.checked) { if (correctionExtra) setCorrectionWicketType('run out'); else setCorrectionRuns('0'); } }} />
            Correct this delivery to a wicket
          </label>
          {correctionWicket && (
            <div className="grid grid-cols-2 gap-2">
              <select className={controlClass} value={correctionWicketType} onChange={(event) => setCorrectionWicketType(event.target.value)}>
                {(correctionExtra === 'wide' ? ['run out', 'stumped', 'hit wicket'] : correctionExtra ? ['run out'] : ['bowled', 'caught', 'lbw', 'stumped', 'run out', 'hit wicket']).map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
              <select className={controlClass} value={correctionDismissed || latestDelivery?.batter || ''} onChange={(event) => setCorrectionDismissed(event.target.value)}>
                {[latestDelivery?.batter, latestDelivery?.nonStriker].filter(Boolean).map((player) => <option key={player} value={player}>{player}</option>)}
              </select>
            </div>
          )}
          <input className={controlClass} value={correctionReason} onChange={(event) => setCorrectionReason(event.target.value)} minLength={5} maxLength={300} placeholder="Reason for correction (5–300 characters)" required />
          {correctionError && <p role="alert" className="text-xs text-rose-300">{correctionError}</p>}
          <button type="submit" disabled={busy || !latestDelivery || correctionReason.trim().length < 5 || (correctionExtra && correctionExtra !== 'noball' && Number(correctionRuns) === 0) || (correctionWicket && correctionDismissed === latestDelivery?.nonStriker && correctionWicketType !== 'run out')} className={buttonClass}>
            {busy ? 'Saving correction…' : 'Save correction with audit trail'}
          </button>
        </form>
        <p className="text-[10px] leading-relaxed text-slate-500">Only the latest delivery in the active cycle can be corrected. Settled prediction overs and completed innings are protected. Original values and the correction reason remain in the admin audit history.</p>
      </div>
      <CorrectionHistoryPanel matchId={match.id} cycle={match.cycle} refreshToken={historyRefresh} />
    </section>
  );
}
