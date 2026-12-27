import React, { useEffect, useState } from 'react';
import { api } from '../api.js';

function formatTimestamp(value) {
  if (!value) return 'Time unavailable';
  const parsed = typeof value === 'number' ? new Date(value < 1e12 ? value * 1000 : value) : new Date(value);
  return Number.isNaN(parsed.getTime()) ? 'Time unavailable' : parsed.toLocaleString();
}

function DeliverySummary({ delivery }) {
  if (!delivery) return <span className="text-slate-500">Unavailable</span>;
  const runs = delivery.totalRuns ?? delivery.total_runs ?? 0;
  const batterRuns = delivery.batterRuns ?? delivery.batter_runs ?? 0;
  const extraType = delivery.extraType ?? delivery.extra_type;
  const wicket = delivery.isWicket ?? delivery.is_wicket;
  const wicketType = delivery.wicketType ?? delivery.wicket_type;
  return (
    <div className="space-y-1 text-xs text-slate-300">
      <p className="font-semibold text-white">{runs} run{runs === 1 ? '' : 's'}{wicket ? ' · WICKET' : ''}</p>
      <p>Batter: {batterRuns} · Extra: {extraType || 'none'}</p>
      {wicket && <p>Dismissal: {wicketType || 'not specified'} · Batter: {delivery.dismissedBatter || delivery.dismissed_batter || 'not specified'}</p>}
      <p className="text-slate-500">{delivery.batter || 'Unknown striker'} vs {delivery.bowler || 'Unknown bowler'}</p>
    </div>
  );
}

export function CorrectionHistoryPanel({ matchId, cycle, refreshToken = 0 }) {
  const [corrections, setCorrections] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([api.getDeliveryCorrections(matchId, cycle), api.getCorrectionAnalytics(matchId)])
      .then(([history, report]) => {
        if (!active) return;
        setCorrections(Array.isArray(history.corrections) ? history.corrections : []);
        setAnalytics(report);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Could not load correction history');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [matchId, cycle, refreshToken]);

  return (
    <section className="rounded-xl border border-amber-500/20 bg-pitch-900/70 p-3 space-y-3" aria-labelledby="correction-history-heading">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 id="correction-history-heading" className="text-xs font-bold uppercase tracking-wide text-amber-300">Correction history</h3>
          <p className="mt-1 text-[10px] text-slate-500">Immutable audit records · newest first</p>
        </div>
        <span className="rounded-full border border-slate-700 px-2 py-1 text-[10px] tabular-nums text-slate-300">{corrections.length} record{corrections.length === 1 ? '' : 's'}</span>
      </div>
      {!loading && !error && analytics && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Correction analytics">
          <div className="rounded-lg border border-slate-700 bg-pitch-950/70 p-2">
            <p className="text-[10px] text-slate-500">Corrections</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-white">{analytics.totalCorrections}</p>
          </div>
          <div className="rounded-lg border border-slate-700 bg-pitch-950/70 p-2">
            <p className="text-[10px] text-slate-500">Deliveries corrected</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-white">{analytics.correctedDeliveries}</p>
          </div>
          <div className="rounded-lg border border-slate-700 bg-pitch-950/70 p-2">
            <p className="text-[10px] text-slate-500">Deliveries recorded</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-white">{analytics.deliveryCount}</p>
          </div>
          <div className="rounded-lg border border-slate-700 bg-pitch-950/70 p-2">
            <p className="text-[10px] text-slate-500">Corrections / 100 balls</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-white">{analytics.correctionsPer100Deliveries}</p>
          </div>
        </div>
      )}
      {!loading && !error && analytics && (
        <div className="flex flex-wrap gap-2 text-[10px] text-slate-400">
          {Object.entries(analytics.categories || {}).map(([category, count]) => (
            <span key={category} className="rounded-full border border-slate-700 px-2 py-1 capitalize">{category}: {count}</span>
          ))}
        </div>
      )}
      {loading ? (
        <p className="text-xs text-slate-400" role="status">Loading correction history…</p>
      ) : error ? (
        <p className="text-xs text-rose-300" role="alert">{error}</p>
      ) : corrections.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-700 p-3 text-xs text-slate-500">No delivery corrections have been recorded for this cycle.</p>
      ) : (
        <div className="space-y-2">
          {corrections.map((item) => (
            <details key={item.id} className="group rounded-lg border border-slate-700/80 bg-pitch-950/70 p-3">
              <summary className="flex cursor-pointer list-none items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-slate-100">Delivery #{item.seq} corrected</span>
                  <span className="mt-1 block text-[10px] text-slate-500">{formatTimestamp(item.createdAt)} · Admin {item.actorId}</span>
                </span>
                <span className="shrink-0 text-[10px] text-amber-300 group-open:hidden">View change +</span>
                <span className="hidden shrink-0 text-[10px] text-amber-300 group-open:inline">Hide change −</span>
              </summary>
              <div className="mt-3 space-y-3 border-t border-slate-800 pt-3">
                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-rose-300">Before</p>
                  <DeliverySummary delivery={item.before} />
                </div>
                <div>
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-emerald-300">After</p>
                  <DeliverySummary delivery={item.after} />
                </div>
                <div className="rounded-md bg-slate-900/80 p-2">
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Reason recorded</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-xs text-slate-200">{item.reason}</p>
                </div>
                <p className="break-all text-[10px] text-slate-600">Audit ID: {item.id} · Delivery ID: {item.ballId}</p>
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
