import React, { useState } from 'react';
import {
  ArrowLeft,
  Star,
  Lightbulb,
  CheckCircle2,
  XCircle,
  BookOpen,
  RotateCcw,
  Award,
  Sun,
  Moon,
  Volume2,
  VolumeX,
  Bot,
} from 'lucide-react';
import { BADGES, CHARACTERS, UI_TEXT, t } from '../content/i18n';
import { MissionDefinition, MissionEvaluation } from '../content/missions';
import { Language, ThemeMode } from '../engine/types';
import { playClick } from './sound';

interface MissionHeaderProps {
  mission: MissionDefinition;
  lang: Language;
  theme: ThemeMode;
  muted: boolean;
  trustScore: number;
  hintsUsed: number;
  onRevealHint: () => void;
  onBackToMap: () => void;
  onOpenGlossary: (termId?: string) => void;
  onOpenDashboard?: () => void;
  onOpenMentorChat?: () => void;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onToggleMute: () => void;
}

export const MissionHeader: React.FC<MissionHeaderProps> = ({
  mission,
  lang,
  theme,
  muted,
  trustScore,
  hintsUsed,
  onRevealHint,
  onBackToMap,
  onOpenGlossary,
  onOpenDashboard,
  onOpenMentorChat,
  onToggleLang,
  onToggleTheme,
  onToggleMute,
}) => {
  const [hintsOpen, setHintsOpen] = useState(false);

  return (
    <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              playClick();
              onBackToMap();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-sky-500 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            {t(UI_TEXT.campusMap, lang)}
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-mono text-sky-700 dark:text-sky-400">
              <span>{mission.numberLabel}</span>
              <span aria-hidden="true">·</span>
              <span>
                {mission.track === 'admin'
                  ? 'Control Room'
                  : mission.track === 'dev'
                  ? 'Dev Lab'
                  : mission.track === 'final'
                  ? t(UI_TEXT.nightShift, lang)
                  : 'Intro'}
              </span>
            </div>
            <h1 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-slate-100 truncate">
              {mission.title[lang]}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums mr-1">
            Trust {Math.round(trustScore)}/100
          </span>
          <button
            type="button"
            onClick={() => {
              playClick();
              setHintsOpen((v) => !v);
            }}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-amber-500 transition-colors whitespace-nowrap"
          >
            <Lightbulb className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
            {t(UI_TEXT.hints, lang)} ({hintsUsed}/3)
          </button>
          {onOpenDashboard && (
            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenDashboard();
              }}
              aria-label={lang === 'de' ? 'Spieler-Dashboard öffnen' : 'Open Player Dashboard'}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-sky-500 transition-colors whitespace-nowrap"
            >
              <Award className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
              {t(UI_TEXT.playerDashboard, lang)}
            </button>
          )}
          {onOpenMentorChat && (
            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenMentorChat();
              }}
              aria-label={lang === 'de' ? 'KI-Mentor-Chat öffnen' : 'Open AI Mentor Chat'}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-sky-500 transition-colors whitespace-nowrap"
            >
              <Bot className="w-3.5 h-3.5 text-indigo-500" aria-hidden="true" />
              {t(UI_TEXT.mentorChat, lang)}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              playClick();
              onOpenGlossary(mission.concepts[0]);
            }}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-sky-500 transition-colors whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5 text-sky-500" aria-hidden="true" />
            {t(UI_TEXT.fieldGuide, lang)}
          </button>
          <button
            type="button"
            onClick={onToggleLang}
            aria-label="Toggle language"
            className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono text-slate-700 dark:text-slate-200 hover:border-sky-500 transition-colors"
          >
            {lang.toUpperCase()}
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-500 transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label="Toggle mute"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-sky-500 transition-colors"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Expandable 3-tier Hint Drawer */}
      {hintsOpen && (
        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B1220]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-slate-600 dark:text-slate-400">
                {lang === 'de'
                  ? '3 Hinweisstufen (Anstoß · Konzept · Lösungsskizze). Der 1. Hinweis kostet keinen Stern.'
                  : '3 hint tiers (Nudge · Concept · Near-solution). The first hint has zero star penalty.'}
              </div>
              {hintsUsed < 3 && (
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    onRevealHint();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  {lang === 'de'
                    ? `Hinweis ${hintsUsed + 1} anzeigen`
                    : `Reveal Hint ${hintsUsed + 1}`}
                </button>
              )}
            </div>
            {hintsUsed > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {mission.hints[lang].slice(0, hintsUsed).map((h, i) => (
                  <div
                    key={i}
                    className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/5 text-xs text-slate-800 dark:text-slate-200 space-y-1"
                  >
                    <div className="font-mono text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                      {i === 0
                        ? lang === 'de'
                          ? 'Stufe 1 · Anstoß (kostenlos)'
                          : 'Tier 1 · Nudge (free)'
                        : i === 1
                        ? lang === 'de'
                          ? 'Stufe 2 · Konzept'
                          : 'Tier 2 · Concept'
                        : lang === 'de'
                        ? 'Stufe 3 · Lösungsskizze'
                        : 'Tier 3 · Near-solution'}
                    </div>
                    <p className="leading-relaxed">{h}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface BriefingBannerProps {
  mission: MissionDefinition;
  lang: Language;
}

export const BriefingBanner: React.FC<BriefingBannerProps> = ({ mission, lang }) => {
  const char = CHARACTERS[mission.character];
  const [imgErr, setImgErr] = useState(false);

  return (
    <section
      aria-label={t(UI_TEXT.briefing, lang)}
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5"
    >
      <div className="lg:col-span-7 flex items-start gap-4">
        <div className="w-16 h-16 rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 bg-slate-800 shrink-0">
          {!imgErr ? (
            <img
              src={char.avatarUrl}
              alt={char.name[lang]}
              referrerPolicy="no-referrer"
              onError={() => setImgErr(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center font-display font-bold text-lg text-sky-400">
              {char.name[lang].slice(0, 2)}
            </div>
          )}
        </div>
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-display font-semibold text-slate-900 dark:text-slate-100 text-sm">
              {char.name[lang]}
            </span>
            <span aria-hidden="true">·</span>
            <span>{char.role[lang]}</span>
          </div>
          <div className="space-y-1 text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
            {mission.briefing[lang].map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
        </div>
      </div>

      <div className="lg:col-span-5 lg:border-l border-slate-200 dark:border-slate-800 lg:pl-5 space-y-2">
        <h2 className="text-xs font-mono font-semibold text-slate-500 dark:text-slate-400">
          {lang === 'de' ? 'Missionsziele' : 'Mission Objectives'}
        </h2>
        <ul className="space-y-1.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300">
          {mission.objectives[lang].map((obj, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="font-mono text-sky-600 dark:text-sky-400 font-semibold shrink-0">
                {idx + 1}.
              </span>
              <span>{obj}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};

interface VerdictDebriefModalProps {
  mission: MissionDefinition;
  evaluation: MissionEvaluation;
  lang: Language;
  onReplay: () => void;
  onBackToMap: () => void;
  onOpenGlossary: (termId: string) => void;
}

export const VerdictDebriefModal: React.FC<VerdictDebriefModalProps> = ({
  mission,
  evaluation,
  lang,
  onReplay,
  onBackToMap,
  onOpenGlossary,
}) => {
  const badgeDef =
    evaluation.passed && mission.awardBadge
      ? BADGES.find((b) => b.id === mission.awardBadge)
      : undefined;

  return (
    <section
      aria-label={t(UI_TEXT.debrief, lang)}
      className={`rounded-xl border p-5 sm:p-6 space-y-5 ${
        evaluation.passed
          ? 'border-emerald-500/50 bg-emerald-500/5 dark:bg-emerald-950/20'
          : 'border-rose-500/50 bg-rose-500/5 dark:bg-rose-950/20'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            {evaluation.passed ? (
              <CheckCircle2 className="w-6 h-6 text-emerald-500" aria-hidden="true" />
            ) : (
              <XCircle className="w-6 h-6 text-rose-500" aria-hidden="true" />
            )}
            <h2 className="text-xl font-display font-bold text-slate-900 dark:text-slate-100">
              {evaluation.passed
                ? lang === 'de'
                  ? 'Mission bestanden'
                  : 'Mission Passed'
                : lang === 'de'
                ? 'Noch nicht bestanden'
                : 'Not Yet Passed'}
            </h2>
          </div>
          <p className="text-sm text-slate-700 dark:text-slate-300">
            {evaluation.summary[lang]}
          </p>
        </div>

        {evaluation.passed && (
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1" aria-label={`${evaluation.stars} of 3 stars`}>
              {[1, 2, 3].map((n) => (
                <Star
                  key={n}
                  className={`w-6 h-6 ${
                    n <= evaluation.stars
                      ? 'text-amber-400 fill-amber-400'
                      : 'text-slate-300 dark:text-slate-700'
                  }`}
                />
              ))}
            </div>
            <div className="text-right text-xs font-mono tabular-nums">
              <div className={evaluation.trustDelta >= 0 ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-rose-600 dark:text-rose-400 font-semibold'}>
                Trust {evaluation.trustDelta >= 0 ? `+${evaluation.trustDelta}` : evaluation.trustDelta}
              </div>
              <div className="text-slate-500 dark:text-slate-400">
                {evaluation.leastPrivilege
                  ? 'Least Privilege'
                  : lang === 'de'
                  ? 'Rechte zu breit'
                  : 'Over-privileged'}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Checkpoints */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {evaluation.checks.map((chk, idx) => (
          <div
            key={idx}
            className="flex items-center gap-2 text-xs sm:text-sm p-2.5 rounded-lg bg-white/80 dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800"
          >
            {chk.passed ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
            ) : (
              <XCircle className="w-4 h-4 text-rose-500 shrink-0" aria-hidden="true" />
            )}
            <span className="text-slate-800 dark:text-slate-200">{chk.label[lang]}</span>
          </div>
        ))}
      </div>

      {/* Badge Unlocked */}
      {badgeDef && (
        <div className="flex items-center gap-3 p-3.5 rounded-lg border border-sky-500/40 bg-sky-500/10">
          <Award className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
          <div className="text-xs sm:text-sm">
            <span className="font-display font-semibold text-sky-900 dark:text-sky-200">
              {lang === 'de' ? 'Abzeichen freigeschaltet: ' : 'Badge Unlocked: '}
              {badgeDef.title[lang]}
            </span>
            <span className="text-slate-600 dark:text-slate-300 ml-2">
              {badgeDef.description[lang]}
            </span>
          </div>
        </div>
      )}

      {/* 3-Bullet Debrief (shown on pass) */}
      {evaluation.passed && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
              {t(UI_TEXT.debrief, lang)}
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {mission.concepts.map((cid) => (
                <button
                  key={cid}
                  type="button"
                  onClick={() => onOpenGlossary(cid)}
                  className="inline-flex items-center gap-1 text-xs font-mono text-sky-700 dark:text-sky-400 hover:underline"
                >
                  <BookOpen className="w-3 h-3" aria-hidden="true" />
                  {t(UI_TEXT.learnMore, lang)}: {cid}
                </button>
              ))}
            </div>
          </div>
          <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300 list-disc pl-5">
            {mission.debrief[lang].map((bullet, i) => (
              <li key={i}>{bullet}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        {evaluation.passed && (
          <button
            type="button"
            onClick={() => {
              playClick();
              onBackToMap();
            }}
            className="px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-sm transition-colors whitespace-nowrap"
          >
            {t(UI_TEXT.nextMission, lang)}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            playClick();
            onReplay();
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-200 hover:border-sky-500 transition-colors whitespace-nowrap"
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
          {t(UI_TEXT.retryMission, lang)}
        </button>
      </div>
    </section>
  );
};
