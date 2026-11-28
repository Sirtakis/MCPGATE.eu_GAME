import React, { useMemo, useState } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  DailyChallengeDefinition,
  DailyChallengeEvaluation,
  createInitialChallengeSelections,
  evaluateDailyChallenge,
  getDailyChallengeForDate,
} from '../engine/dailyChallenge';
import { PlayerProgress, toLocalDateKey } from '../engine/storage';
import { Language } from '../engine/types';
import { playBlock, playClick, playVictory } from './sound';

interface DailyChallengeCardProps {
  progress: PlayerProgress;
  lang: Language;
  onCompleteDailyChallenge: (
    dateKey: string,
    challenge: DailyChallengeDefinition,
  ) => void;
}

export const DailyChallengeCard: React.FC<DailyChallengeCardProps> = ({
  progress,
  lang,
  onCompleteDailyChallenge,
}) => {
  const todayKey = useMemo(() => toLocalDateKey(), []);
  const challenge = useMemo(() => getDailyChallengeForDate(todayKey), [todayKey]);
  const completedRecord = progress.completedDailyChallenges?.[todayKey];
  const isCompletedToday = Boolean(completedRecord);

  const [selections, setSelections] = useState<Record<string, string>>(() =>
    createInitialChallengeSelections(challenge),
  );
  const [evaluation, setEvaluation] = useState<DailyChallengeEvaluation | null>(null);

  const handleOptionChange = (controlId: string, value: string) => {
    playClick();
    setSelections((prev) => ({ ...prev, [controlId]: value }));
    if (evaluation && !evaluation.passed) {
      setEvaluation(null);
    }
  };

  const handleVerify = (e: React.FormEvent) => {
    e.preventDefault();
    if (isCompletedToday) return;

    const result = evaluateDailyChallenge(challenge, selections);
    setEvaluation(result);
    if (result.passed) {
      playVictory();
      onCompleteDailyChallenge(todayKey, challenge);
    } else {
      playBlock();
    }
  };

  return (
    <section
      data-testid="daily-challenge-section"
      className={`rounded-xl border p-4 sm:p-5 space-y-4 ${
        isCompletedToday
          ? 'border-emerald-500/45 bg-emerald-500/5 dark:bg-[#0F2322]'
          : 'border-sky-500/45 bg-sky-500/5 dark:bg-[#101F38]'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <span className="inline-flex items-center gap-1.5 text-sky-700 dark:text-sky-400 font-semibold">
              <CalendarCheck className="w-3.5 h-3.5" aria-hidden="true" />
              {lang === 'de' ? 'Tägliche Sicherheits-Challenge' : 'Daily Security Challenge'}
            </span>
            <span className="text-slate-400" aria-hidden="true">·</span>
            <span className="text-slate-600 dark:text-slate-400 tabular-nums">
              {todayKey} · {challenge.code}
            </span>
          </div>
          <h3 className="text-base font-display font-bold text-slate-900 dark:text-slate-100">
            {challenge.title[lang]}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
            {challenge.scenario[lang]}
          </p>
        </div>

        <div className="shrink-0">
          {isCompletedToday ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-mono font-semibold">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              {lang === 'de'
                ? `Abgeschlossen (+${completedRecord.bonusAwarded} Trust)`
                : `Completed (+${completedRecord.bonusAwarded} Trust)`}
            </div>
          ) : (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-800 dark:text-amber-300 text-xs font-mono font-semibold">
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              +{challenge.bonusTrustPoints}{' '}
              {lang === 'de' ? 'Bonus Trust-Punkte' : 'Bonus Trust pts'}
            </div>
          )}
        </div>
      </div>

      {isCompletedToday ? (
        <div
          data-testid="daily-challenge-completed"
          className="rounded-lg border border-emerald-500/30 bg-white/70 dark:bg-[#0D1526]/80 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-medium">
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {lang === 'de'
                ? `Heutige Sicherheitskonfiguration verifiziert! +${completedRecord.bonusAwarded} Trust-Punkte gutgeschrieben und Tages-Serie aktualisiert.`
                : `Today's security configuration verified! +${completedRecord.bonusAwarded} Trust points awarded and your daily mission streak is updated.`}
            </span>
          </div>
          <span className="font-mono text-slate-500 dark:text-slate-400">
            {lang === 'de' ? 'Nächste Challenge morgen' : 'Next task rotates tomorrow'}
          </span>
        </div>
      ) : (
        <form onSubmit={handleVerify} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {challenge.controls.map((control) => {
              const ctrlResult = evaluation?.controlResults.find(
                (r) => r.controlId === control.id,
              );
              return (
                <div
                  key={control.id}
                  className={`p-3 rounded-lg border bg-white dark:bg-[#0D1526] space-y-2 ${
                    ctrlResult
                      ? ctrlResult.correct
                        ? 'border-emerald-500/50'
                        : 'border-rose-500/60'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <label
                    htmlFor={`daily-ctrl-${control.id}`}
                    className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
                  >
                    {control.label[lang]}
                  </label>
                  <select
                    id={`daily-ctrl-${control.id}`}
                    value={selections[control.id] ?? control.defaultValue}
                    onChange={(e) => handleOptionChange(control.id, e.target.value)}
                    className="w-full h-9 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-500"
                  >
                    {control.options.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label[lang]}
                      </option>
                    ))}
                  </select>

                  {ctrlResult && !ctrlResult.correct && (
                    <p className="text-[11px] text-rose-700 dark:text-rose-400 flex items-start gap-1.5 leading-snug">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>{ctrlResult.rationale[lang]}</span>
                    </p>
                  )}
                  {ctrlResult && ctrlResult.correct && (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{lang === 'de' ? 'Sicher konfiguriert' : 'Securely configured'}</span>
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-slate-400">
              {evaluation && !evaluation.passed ? (
                <span className="text-rose-700 dark:text-rose-400 font-medium">
                  {lang === 'de'
                    ? `${evaluation.correctCount}/${evaluation.totalCount} Einstellungen sicher — korrigiere die markierten Felder.`
                    : `${evaluation.correctCount}/${evaluation.totalCount} settings secure — harden the flagged controls above.`}
                </span>
              ) : (
                <span>
                  {lang === 'de'
                    ? 'Härte alle 3 Gateway-Einstellungen, um Bonus-Trust-Punkte zu erhalten.'
                    : 'Harden all 3 gateway controls to earn today’s bonus Trust points.'}
                </span>
              )}
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-xs transition-colors whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              {lang === 'de'
                ? 'Konfiguration prüfen & Bonus sichern'
                : 'Verify Config & Claim Bonus'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
};
