import React, { useCallback, useEffect, useState } from 'react';
import { Activity, RefreshCw, ShieldCheck } from 'lucide-react';
import { api } from '../api.js';

function formatBytes(value = 0) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function OperationsPanel({ matchId }) {
  const [report, setReport] = useState(null);
  const [integrity, setIntegrity] = useState(null);
  const [scoreAudit, setScoreAudit] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [operations, sequence, audit] = await Promise.all([
        api.getOperations(),
        api.getMatchIntegrity(matchId),
        api.getMatchScoreAudit(matchId),
      ]);
      setReport(operations);
      setIntegrity(sequence);
      setScoreAudit(audit);
    } catch (err) {
      setError(err.message || 'Unable to load operations telemetry.');
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => { void refresh(); }, [refresh]);

  return (
    <section className="rounded-2xl border border-amber-500/25 bg-pitch-900 p-4 space-y-3" aria-label="Operations dashboard">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-bold text-white">
          <Activity className="h-4 w-4 text-amber-300" aria-hidden="true" />
          Operations & Reliability
        </h2>
        <button type="button" onClick={refresh} disabled={loading} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1.5 text-[10px] font-semibold text-slate-300 disabled:opacity-50">
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>
      {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
      {report && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ['Connected fans', report.realtime.connectedClients],
              ['Ball events', report.realtime.ballBroadcasts],
              ['Live deliveries', report.realtime.liveBallDeliveries],
              ['Replay deliveries', report.realtime.replayedBallDeliveries],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-slate-800 bg-pitch-950/70 p-2.5">
                <p className="text-[10px] text-slate-500">{label}</p>
                <p className="mt-1 font-mono text-lg font-bold text-white">{Number(value || 0).toLocaleString()}</p>
              </div>
            ))}
          </div>
          {report.ai?.metrics && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="AI quality metrics">
              {[
                ['Remote calls', report.ai.metrics.remoteRequests],
                ['Remote failures', report.ai.metrics.remoteFailures],
                ['Validated commentary', report.ai.metrics.commentaryValidated],
                ['Commentary fallbacks', report.ai.metrics.commentaryFallbacks],
                ['AI questions', report.ai.metrics.askRequests],
                ['Grounded refusals', report.ai.metrics.askRefusals],
                ['Normalized questions', report.ai.metrics.askNormalized],
                ['Avg AI latency', `${report.ai.metrics.averageRemoteLatencyMs || 0} ms`],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-slate-800 bg-pitch-950/70 p-2.5">
                  <p className="text-[10px] text-slate-500">{label}</p>
                  <p className="mt-1 font-mono text-sm font-bold text-white">{Number.isFinite(Number(value)) ? Number(value).toLocaleString() : value}</p>
                </div>
              ))}
            </div>
          )}
          {report.push?.metrics && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Web Push delivery metrics">
              {[
                ['Push attempts', report.push.metrics.attempts],
                ['Delivered', report.push.metrics.delivered],
                ['Failed', report.push.metrics.failed],
                ['Expired endpoints', report.push.metrics.expired],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-slate-800 bg-pitch-950/70 p-2.5">
                  <p className="text-[10px] text-slate-500">{label}</p>
                  <p className="mt-1 font-mono text-sm font-bold text-white">{Number(value || 0).toLocaleString()}</p>
                </div>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-400">
            <span>Runtime {report.runtime.uptimeSeconds}s</span>
            <span>RSS {formatBytes(report.runtime.memory.rssBytes)}</span>
            <span>Pub/Sub {report.pubsub.mode}</span>
            <span>AI {report.ai?.provider || 'unknown'} {report.ai?.remoteEnabled ? '· remote' : '· local'}</span>
            <span>Send errors {report.realtime.sendErrors}</span>
            <span>Replay errors {report.realtime.replayErrors}</span>
          </div>
        </>
      )}
      {integrity && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-pitch-950/70 p-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className={`h-4 w-4 ${integrity.healthy ? 'text-emerald-400' : 'text-rose-400'}`} aria-hidden="true" />
            <div>
              <p className="text-xs font-bold text-slate-200">Ball stream integrity</p>
              <p className="text-[10px] text-slate-500">{integrity.storedBallCount} stored · last seq {integrity.lastSequence}</p>
            </div>
          </div>
          <span className={`text-[10px] font-bold ${integrity.healthy ? 'text-emerald-400' : 'text-rose-400'}`}>
            {integrity.healthy ? 'HEALTHY' : 'CHECK REQUIRED'}
          </span>
        </div>
      )}
      {scoreAudit && (
        <div className="rounded-xl border border-slate-800 bg-pitch-950/70 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-slate-200">Independent scorecard audit</p>
              <p className="text-[10px] text-slate-500">{scoreAudit.deliveryCount} stored deliveries · {scoreAudit.passedChecks}/{scoreAudit.totalChecks} checks passed</p>
            </div>
            <span className={`text-[10px] font-bold uppercase ${scoreAudit.status === 'consistent' ? 'text-emerald-400' : 'text-rose-400'}`}>
              {scoreAudit.status}
            </span>
          </div>
          {scoreAudit.failedChecks?.length > 0 && (
            <ul className="space-y-1 text-[10px] text-rose-300" aria-label="Score audit discrepancies">
              {scoreAudit.failedChecks.map((item) => (
                <li key={`${item.innings}-${item.field}`}>Innings {item.innings} · {item.field}: expected {item.expected}, got {item.actual}</li>
              ))}
            </ul>
          )}
          <p className="text-[10px] leading-relaxed text-slate-500">{scoreAudit.disclaimer}</p>
        </div>
      )}
      {report && <p className="text-[10px] leading-relaxed text-amber-200/80">Horizontal scaling: {report.scaling?.multiInstanceReady ? 'ready' : 'not enabled'} — {report.scaling?.reason || 'single-instance configuration'}.</p>}
      <p className="text-[10px] leading-relaxed text-slate-500">Counters are process-local and reset on restart. AI latency is an in-process aggregate, not a percentile. Use load tests and external monitoring for deployment-level latency and availability claims.</p>
    </section>
  );
}
