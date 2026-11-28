import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  MinusCircle,
  ArrowRight,
  ShieldAlert,
} from 'lucide-react';
import { PIPELINE_STAGES } from '../engine/gateway-sim';
import { GatewayHttpResponse, Language, PipelineStageResult } from '../engine/types';
import { playBlock, playPacketHop, playPass } from './sound';

interface PipelineViewProps {
  response: GatewayHttpResponse | null;
  callTitle?: string;
  lang: Language;
  animate?: boolean;
}

export const PipelineView: React.FC<PipelineViewProps> = ({
  response,
  callTitle,
  lang,
  animate = true,
}) => {
  const [revealedCount, setRevealedCount] = useState<number>(10);
  const [selectedStageIdx, setSelectedStageIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!response) {
      setRevealedCount(0);
      setSelectedStageIdx(null);
      return;
    }
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const traceLen = Math.max(response.trace.length, 1);
    if (!animate || reducedMotion) {
      setRevealedCount(10);
      const blockedIdx = response.trace.findIndex((s) => s.status === 'blocked');
      setSelectedStageIdx(blockedIdx >= 0 ? blockedIdx : traceLen - 1);
      return;
    }

    setRevealedCount(0);
    setSelectedStageIdx(null);
    let step = 0;
    const interval = window.setInterval(() => {
      step += 1;
      setRevealedCount(step);
      if (step <= traceLen) {
        const st = response.trace[step - 1];
        if (st?.status === 'blocked') {
          playBlock();
          setSelectedStageIdx(step - 1);
          window.clearInterval(interval);
        } else {
          playPacketHop(step);
          if (step === traceLen) {
            playPass();
            setSelectedStageIdx(traceLen - 1);
            window.clearInterval(interval);
          }
        }
      } else {
        window.clearInterval(interval);
      }
    }, 90);

    return () => window.clearInterval(interval);
  }, [response, animate]);

  const stageMap = new Map<string, PipelineStageResult>();
  if (response) {
    for (const s of response.trace) {
      stageMap.set(s.stage, s);
    }
  }

  const blockedStage = response?.trace.find((s) => s.status === 'blocked');
  const activeDetailStage =
    selectedStageIdx !== null && response
      ? response.trace[selectedStageIdx] ?? blockedStage ?? response.trace[response.trace.length - 1]
      : blockedStage ?? (response ? response.trace[response.trace.length - 1] : undefined);

  const jsonRpcErr =
    response &&
    response.body &&
    typeof response.body === 'object' &&
    'error' in (response.body as Record<string, unknown>)
      ? ((response.body as { error: { code: number; message: string } }).error)
      : null;

  return (
    <section
      aria-label={lang === 'de' ? 'Gateway-Pipeline' : 'Gateway Pipeline'}
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
            {lang === 'de'
              ? '10-Stationen-Pipeline (Fail-Closed)'
              : '10-Station Request Pipeline (Fail-Closed)'}
          </h3>
          {callTitle && (
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400">{callTitle}</p>
          )}
        </div>

        {response && (
          <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
            <span
              className={
                response.status >= 200 && response.status < 300
                  ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                  : 'text-rose-700 dark:text-rose-400 font-semibold'
              }
            >
              HTTP {response.status}
            </span>
            {jsonRpcErr && (
              <>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="text-rose-700 dark:text-rose-400 font-semibold">
                  JSON-RPC {jsonRpcErr.code}
                </span>
              </>
            )}
            {response.headers['Retry-After'] && (
              <>
                <span aria-hidden="true" className="text-slate-400">·</span>
                <span className="text-amber-700 dark:text-amber-400">
                  Retry-After: {response.headers['Retry-After']}s
                </span>
              </>
            )}
          </div>
        )}
      </div>

      {/* 10 Stations Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2">
        {PIPELINE_STAGES.map((station, idx) => {
          const traceEntry = stageMap.get(station.id);
          const traceIdx = response
            ? response.trace.findIndex((s) => s.stage === station.id)
            : -1;
          const visible = traceIdx >= 0 && traceIdx < revealedCount;
          const status = visible ? traceEntry?.status ?? 'pending' : 'pending';
          const isCurrentPacket = visible && traceIdx === Math.min(revealedCount - 1, (response?.trace.length ?? 1) - 1);

          let cardClass =
            'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400';
          let statusLabel = lang === 'de' ? 'Wartet' : 'Idle';
          let Icon = MinusCircle;

          if (status === 'passed') {
            cardClass =
              'border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200';
            statusLabel = lang === 'de' ? 'OK' : 'Pass';
            Icon = CheckCircle2;
          } else if (status === 'blocked') {
            cardClass =
              'border-rose-500 bg-rose-500/15 text-rose-900 dark:text-rose-200 ring-1 ring-rose-500/40';
            statusLabel = lang === 'de' ? 'Block' : 'Stop';
            Icon = XCircle;
          } else if (status === 'warned') {
            cardClass =
              'border-amber-500/50 bg-amber-500/15 text-amber-900 dark:text-amber-200';
            statusLabel = lang === 'de' ? 'Aktion' : 'Note';
            Icon = AlertTriangle;
          } else if (status === 'waiting') {
            cardClass =
              'border-sky-500/60 bg-sky-500/15 text-sky-900 dark:text-sky-200';
            statusLabel = lang === 'de' ? '60s' : 'Wait';
            Icon = Clock;
          } else if (status === 'skipped') {
            cardClass =
              'border-slate-300 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-800/40 text-slate-600 dark:text-slate-400';
            statusLabel = lang === 'de' ? 'Überspr.' : 'Skip';
            Icon = MinusCircle;
          }

          return (
            <button
              key={station.id}
              type="button"
              disabled={!visible}
              onClick={() => visible && setSelectedStageIdx(traceIdx)}
              className={`relative text-left p-2.5 rounded-lg border transition-all ${cardClass} ${
                isCurrentPacket ? 'animate-packet' : ''
              } ${
                selectedStageIdx === traceIdx && visible
                  ? 'ring-2 ring-sky-500 dark:ring-sky-400'
                  : ''
              }`}
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className="text-[11px] font-mono tabular-nums opacity-75">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              </div>
              <div className="text-xs font-medium truncate">
                {lang === 'de' ? station.labelDe : station.labelEn}
              </div>
              <div className="text-[11px] font-mono mt-0.5 opacity-85">{statusLabel}</div>
            </button>
          );
        })}
      </div>

      {/* Exact German Gateway Error + English Translation underneath */}
      {Boolean(jsonRpcErr) && jsonRpcErr && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3.5 flex items-start gap-3"
        >
          <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1 min-w-0">
            <div className="text-xs font-mono font-semibold text-rose-800 dark:text-rose-300 tabular-nums">
              HTTP {response?.status} · JSON-RPC {jsonRpcErr.code}
            </div>
            <p className="text-sm font-mono text-rose-950 dark:text-rose-100 break-words">
              {jsonRpcErr.message}
            </p>
            {response?.errorEn && (
              <p className="text-xs text-rose-800/90 dark:text-rose-200/80">
                EN: {response.errorEn}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Active Stage Detail + Upstream Args Diff */}
      {activeDetailStage && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1525] p-3 text-xs space-y-2">
          <div className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
            <span className="font-mono font-semibold">
              {PIPELINE_STAGES.find((s) => s.id === activeDetailStage.stage)?.num}.{' '}
              {lang === 'de'
                ? PIPELINE_STAGES.find((s) => s.id === activeDetailStage.stage)?.labelDe
                : PIPELINE_STAGES.find((s) => s.id === activeDetailStage.stage)?.labelEn}
            </span>
            <span className="font-mono uppercase text-[11px] text-slate-500 dark:text-slate-400">
              {activeDetailStage.status}
            </span>
          </div>
          <p className="text-slate-800 dark:text-slate-200">
            {lang === 'de' ? activeDetailStage.detailDe : activeDetailStage.detailEn}
          </p>
        </div>
      )}

      {/* Upstream Arguments & Protected Response Inspector */}
      {response && Boolean(response.originalArgs || response.protectedResult) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          {Boolean(response.originalArgs) && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1525] p-3">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
                <span>{lang === 'de' ? 'Eingehende Argumente' : 'Incoming Args'}</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="text-sky-700 dark:text-sky-400">
                  {lang === 'de' ? 'Bereinigte Upstream-Argumente' : 'Sanitized Upstream Args'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px]">
                <pre className="p-2 rounded bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 overflow-x-auto text-slate-700 dark:text-slate-300">
                  {JSON.stringify(response.originalArgs, null, 2)}
                </pre>
                <pre className="p-2 rounded bg-white dark:bg-slate-900/90 border border-sky-500/30 overflow-x-auto text-sky-900 dark:text-sky-200">
                  {JSON.stringify(response.upstreamArgs ?? response.originalArgs, null, 2)}
                </pre>
              </div>
            </div>
          )}

          {Boolean(response.protectedResult) && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1525] p-3">
              <div className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mb-2">
                {lang === 'de'
                  ? 'Geschützte Gateway-Antwort (an Agent)'
                  : 'Protected Gateway Response (to Agent)'}
              </div>
              <pre className="p-2 rounded bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 overflow-x-auto max-h-40 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                {JSON.stringify(response.protectedResult, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
