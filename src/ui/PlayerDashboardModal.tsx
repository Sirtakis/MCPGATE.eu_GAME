import React, { useMemo, useState } from 'react';
import {
  X,
  Award,
  CheckCircle2,
  Lock,
  Star,
  Shield,
  Terminal,
  Compass,
  AlertOctagon,
  ArrowRight,
  Flame,
} from 'lucide-react';
import { ALL_MISSIONS, INTRO_MISSION, MissionDefinition } from '../content/missions';
import { DailyChallengeDefinition } from '../engine/dailyChallenge';
import { BadgeDashboardItem, computePlayerStats } from '../engine/progression';
import { BadgeId, PlayerProgress } from '../engine/storage';
import { Language } from '../engine/types';
import { DailyChallengeCard } from './DailyChallengeCard';
import { FirebaseErrorBoundary } from './FirebaseErrorBoundary';
import { MissionLeaderboard } from './MissionLeaderboard';
import { playClick } from './sound';

interface PlayerDashboardModalProps {
  open: boolean;
  progress: PlayerProgress;
  lang: Language;
  onClose: () => void;
  onSelectMission: (mission: MissionDefinition) => void;
  onCompleteDailyChallenge: (dateKey: string, challenge: DailyChallengeDefinition) => void;
}

type BadgeFilter = 'all' | 'earned' | 'locked';

const BadgeEmblemSvg: React.FC<{ id: BadgeId; earned: boolean }> = ({ id, earned }) => {
  const strokeMain = earned ? '#38BDF8' : '#64748B';
  const strokeAccent = earned ? '#FBBF24' : '#475569';
  const fillBg = earned ? '#0F223D' : '#1E293B';
  const fillInner = earned ? '#17345A' : '#0F172A';

  return (
    <svg
      viewBox="0 0 56 56"
      className="w-12 h-12 shrink-0"
      aria-hidden="true"
    >
      {/* Hexagonal security seal outer silhouette */}
      <polygon
        points="28,3 50,15.5 50,40.5 28,53 6,40.5 6,15.5"
        fill={fillBg}
        stroke={earned ? strokeMain : '#475569'}
        strokeWidth="2"
        strokeDasharray={earned ? undefined : '4 3'}
      />
      <polygon
        points="28,8 45,18 45,38 28,48 11,38 11,18"
        fill={fillInner}
        stroke={earned ? '#0284C7' : '#334155'}
        strokeWidth="1"
      />

      {id === 'default_deny' && (
        <g stroke={strokeMain} strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M28 16 L38 20 V29 C38 35 33.5 39 28 41 C22.5 39 18 35 18 29 V20 Z" />
          <path d="M23 23 L33 33" stroke={strokeAccent} />
          <circle cx="28" cy="28" r="7" stroke={strokeAccent} strokeWidth="1.8" />
        </g>
      )}

      {id === 'four_eyes' && (
        <g stroke={strokeMain} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="22" cy="24" r="4.5" stroke={strokeAccent} />
          <path d="M25.5 27.5 L34 36 M31 33 L33.5 30.5" stroke={strokeAccent} />
          <circle cx="34" cy="22" r="3.5" />
          <path d="M31 25 L23 33 M25 31 L27 33" />
        </g>
      )}

      {id === 'canary_keeper' && (
        <g stroke={strokeMain} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 33 C18 25 23 19 31 19 C34 19 37 21 38 24 L41 25 L38 27 C37 33 32 37 25 37 L20 39 Z" />
          <circle cx="32" cy="24" r="1.5" fill={strokeAccent} stroke="none" />
          <path d="M23 30 C26 28 29 28 32 30" stroke={strokeAccent} />
        </g>
      )}

      {id === 'chain_of_custody' && (
        <g stroke={strokeMain} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect x="16" y="18" width="10" height="10" rx="2" />
          <rect x="30" y="28" width="10" height="10" rx="2" stroke={strokeAccent} />
          <path d="M26 23 H31 C33.5 23 35 24.5 35 27 V28" />
          <path d="M30 33 H25 C22.5 33 21 31.5 21 29 V28" stroke={strokeAccent} />
        </g>
      )}

      {id === 'clean_client' && (
        <g stroke={strokeMain} strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 22 L16 28 L22 34" />
          <path d="M34 22 L40 28 L34 34" />
          <path d="M30 19 L26 37" stroke={strokeAccent} />
        </g>
      )}

      {id === 'least_privilege' && (
        <g stroke={strokeMain} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="28,16 39,28 28,40 17,28" />
          <polygon points="28,22 33,28 28,34 23,28" fill={earned ? strokeAccent : 'none'} stroke={strokeAccent} />
        </g>
      )}
    </svg>
  );
};

export const PlayerDashboardModal: React.FC<PlayerDashboardModalProps> = ({
  open,
  progress,
  lang,
  onClose,
  onSelectMission,
  onCompleteDailyChallenge,
}) => {
  const [filter, setFilter] = useState<BadgeFilter>('all');

  const stats = useMemo(() => computePlayerStats(progress, ALL_MISSIONS), [progress]);
  const introDone = Boolean(progress.missions[INTRO_MISSION.id]?.completed);

  const visibleBadges = useMemo(() => {
    if (filter === 'earned') return stats.badges.filter((b) => b.earned);
    if (filter === 'locked') return stats.badges.filter((b) => !b.earned);
    return stats.badges;
  }, [stats.badges, filter]);

  if (!open) return null;

  const handleJumpToMission = (item: BadgeDashboardItem) => {
    if (!item.missionId) return;
    const target = ALL_MISSIONS.find((m) => m.id === item.missionId);
    if (!target) return;
    playClick();
    onClose();
    onSelectMission(target);
  };

  const trackRows = [
    {
      id: 'intro',
      label: lang === 'de' ? 'Intro · MCP Atrium' : 'Intro · MCP Atrium',
      icon: Compass,
      data: stats.tracks.intro,
    },
    {
      id: 'admin',
      label: lang === 'de' ? 'Control Room (Admin)' : 'Control Room (Admin)',
      icon: Shield,
      data: stats.tracks.admin,
    },
    {
      id: 'dev',
      label: lang === 'de' ? 'Dev Lab (Entwickler)' : 'Dev Lab (Developer)',
      icon: Terminal,
      data: stats.tracks.dev,
    },
    {
      id: 'final',
      label: lang === 'de' ? 'Finale · Nachtschicht' : 'Final · Night Shift',
      icon: AlertOctagon,
      data: stats.tracks.final,
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'de' ? 'Spieler-Dashboard & Abzeichen' : 'Player Dashboard & Badges'}
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          playClick();
          onClose();
        }
      }}
    >
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111B2E] text-slate-900 dark:text-slate-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
              <Award className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
                <span>{lang === 'de' ? 'Spieler-Dashboard' : 'Player Dashboard'}</span>
                <span aria-hidden="true">·</span>
                <span className="text-sky-700 dark:text-sky-400 font-semibold">
                  {stats.rank.title[lang]}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-display font-bold truncate">
                {lang === 'de'
                  ? 'Karrierefortschritt & Abzeichen'
                  : 'Career Progression & Earned Badges'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              playClick();
              onClose();
            }}
            aria-label={lang === 'de' ? 'Dashboard schließen' : 'Close dashboard'}
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 hover:border-sky-500 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {/* Top 5 KPI Readouts */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <div
              data-testid="daily-streak-card"
              className="p-4 rounded-xl border border-orange-500/40 bg-orange-500/5 dark:bg-[#1A1614]"
            >
              <div className="flex items-center justify-between gap-1 text-xs font-mono text-orange-700 dark:text-orange-400">
                <span>{lang === 'de' ? 'Tages-Serie' : 'Daily Streak'}</span>
                {stats.completedMissionToday && (
                  <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                    {lang === 'de' ? 'Heute ✓' : 'Today ✓'}
                  </span>
                )}
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-2xl font-display font-bold tabular-nums text-orange-600 dark:text-orange-400">
                <Flame
                  className={`w-5 h-5 shrink-0 ${
                    stats.missionStreak > 0
                      ? 'fill-orange-500 text-orange-500'
                      : 'text-orange-400/70'
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {stats.missionStreak}{' '}
                  <span className="text-sm font-mono font-semibold">
                    {stats.missionStreak === 1
                      ? lang === 'de'
                        ? 'Tag'
                        : 'day'
                      : lang === 'de'
                      ? 'Tage'
                      : 'days'}
                  </span>
                </span>
              </div>
              <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums leading-snug">
                {stats.completedMissionToday
                  ? lang === 'de'
                    ? `Mission heute gelöst · Bestwert: ${stats.longestMissionStreak} T.`
                    : `Mission done today · Best: ${stats.longestMissionStreak}d`
                  : stats.missionStreakAtRisk
                  ? lang === 'de'
                    ? `Löse heute eine Mission · Bestwert: ${stats.longestMissionStreak} T.`
                    : `Complete a mission today · Best: ${stats.longestMissionStreak}d`
                  : lang === 'de'
                  ? `Missionen in Folge · Login: ${stats.dailyStreak} T.`
                  : `Mission streak · Login: ${stats.dailyStreak}d`}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1526]">
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {lang === 'de' ? 'Abzeichen' : 'Badges Earned'}
              </div>
              <div className="mt-1 text-2xl font-display font-bold tabular-nums text-sky-700 dark:text-sky-400">
                {stats.earnedBadgeCount} / {stats.totalBadgeCount}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {stats.nextRank
                  ? lang === 'de'
                    ? `Nächster Rang: ${stats.nextRank.title.de}`
                    : `Next rank: ${stats.nextRank.title.en}`
                  : lang === 'de'
                  ? 'Höchster Rang erreicht'
                  : 'Top rank achieved'}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1526]">
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {lang === 'de' ? 'Sterne gesamt' : 'Total Stars'}
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-2xl font-display font-bold tabular-nums text-amber-600 dark:text-amber-400">
                <Star className="w-5 h-5 fill-amber-400 text-amber-400" aria-hidden="true" />
                {stats.totalStars} / {stats.maxStars}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {lang === 'de'
                  ? `${stats.threeStarCount}× mit 3 Sternen (Least Privilege)`
                  : `${stats.threeStarCount}× 3-star least privilege`}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1526]">
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {lang === 'de' ? 'Abgeschlossene Schichten' : 'Missions Cleared'}
              </div>
              <div className="mt-1 text-2xl font-display font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {stats.completedMissions} / {stats.totalMissions}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {Math.round((stats.completedMissions / Math.max(stats.totalMissions, 1)) * 100)}%{' '}
                {lang === 'de' ? 'Kampagne' : 'campaign'}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1526]">
              <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                Acme Trust Score
              </div>
              <div className="mt-1 text-2xl font-display font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {stats.trustScore} / 100
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {lang === 'de'
                  ? `${stats.glossaryUnlockedCount} Konzepte freigeschaltet`
                  : `${stats.glossaryUnlockedCount} concepts unlocked`}
              </div>
            </div>
          </div>

          {/* Daily Security Configuration Challenge */}
          <DailyChallengeCard
            progress={progress}
            lang={lang}
            onCompleteDailyChallenge={onCompleteDailyChallenge}
          />

          {/* Firestore Mission Leaderboard */}
          <FirebaseErrorBoundary>
            <MissionLeaderboard progress={progress} lang={lang} />
          </FirebaseErrorBoundary>

          {/* Badge Showcase Section */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-display font-bold">
                  {lang === 'de' ? 'Sicherheits-Abzeichen' : 'Security Mastery Badges'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {lang === 'de'
                    ? 'Verdiene alle sechs Konzept-Abzeichen über den Control Room und das Dev Lab.'
                    : 'Earn all six mastery badges across the Control Room and Dev Lab.'}
                </p>
              </div>

              <div
                role="tablist"
                aria-label={lang === 'de' ? 'Abzeichen filtern' : 'Filter badges'}
                className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
              >
                {(
                  [
                    {
                      id: 'all',
                      label:
                        lang === 'de'
                          ? `Alle (${stats.totalBadgeCount})`
                          : `All (${stats.totalBadgeCount})`,
                    },
                    {
                      id: 'earned',
                      label:
                        lang === 'de'
                          ? `Verdient (${stats.earnedBadgeCount})`
                          : `Earned (${stats.earnedBadgeCount})`,
                    },
                    {
                      id: 'locked',
                      label:
                        lang === 'de'
                          ? `Offen (${stats.totalBadgeCount - stats.earnedBadgeCount})`
                          : `Locked (${stats.totalBadgeCount - stats.earnedBadgeCount})`,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={filter === tab.id}
                    onClick={() => {
                      playClick();
                      setFilter(tab.id);
                    }}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      filter === tab.id
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {visibleBadges.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-2">
                <p className="text-sm font-display font-semibold text-slate-800 dark:text-slate-200">
                  {filter === 'earned'
                    ? lang === 'de'
                      ? 'Noch keine Abzeichen verdient'
                      : 'No badges earned yet'
                    : lang === 'de'
                    ? 'Alle Abzeichen bereits verdient!'
                    : 'All badges earned!'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {filter === 'earned'
                    ? lang === 'de'
                      ? 'Schließe Schlüssel-Missionen wie CR-01, CR-04 oder DL-04 ab, um deine ersten Abzeichen freizuschalten.'
                      : 'Complete milestone missions like CR-01, CR-04, or DL-04 to unlock your first badges.'
                    : lang === 'de'
                    ? 'Hervorragende Arbeit — du hast alle sechs Gateway-Meisterschaftsabzeichen gesammelt.'
                    : 'Outstanding work — you have collected all six Gateway Academy mastery badges.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {visibleBadges.map((item) => {
                  const canLaunch = Boolean(item.missionId && introDone);
                  return (
                    <article
                      key={item.badge.id}
                      className={`p-4 rounded-xl border flex items-start gap-4 transition-colors ${
                        item.earned
                          ? 'border-sky-500/50 bg-sky-500/5 dark:bg-[#13223D]'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1526]'
                      }`}
                    >
                      <BadgeEmblemSvg id={item.badge.id} earned={item.earned} />

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4
                            className={`text-sm font-display font-bold ${
                              item.earned
                                ? 'text-slate-900 dark:text-slate-100'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {item.badge.title[lang]}
                          </h4>
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-mono font-semibold ${
                              item.earned
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-slate-500 dark:text-slate-500'
                            }`}
                          >
                            {item.earned ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                {lang === 'de' ? 'Verdient' : 'Earned'}
                              </>
                            ) : (
                              <>
                                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                                {lang === 'de' ? 'Gesperrt' : 'Locked'}
                              </>
                            )}
                          </span>
                        </div>

                        <p
                          className={`text-xs leading-relaxed ${
                            item.earned
                              ? 'text-slate-700 dark:text-slate-200'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {item.badge.description[lang]}
                        </p>

                        <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          <span>{item.unlockRequirement[lang]}</span>
                          {!item.earned && canLaunch && (
                            <button
                              type="button"
                              onClick={() => handleJumpToMission(item)}
                              className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-400 hover:underline font-sans font-semibold text-xs whitespace-nowrap"
                            >
                              {lang === 'de' ? 'Zur Mission' : 'Start Mission'}
                              <ArrowRight className="w-3 h-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Track Breakdown */}
          <section className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-display font-bold text-slate-900 dark:text-slate-100">
              {lang === 'de' ? 'Fortschritt nach Bereich' : 'Track Progress'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {trackRows.map((row) => {
                const Icon = row.icon;
                const pct =
                  row.data.total > 0
                    ? Math.round((row.data.completed / row.data.total) * 100)
                    : 0;
                return (
                  <div
                    key={row.id}
                    className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1526] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                        <Icon className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                        {row.label}
                      </span>
                      <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                        {row.data.completed}/{row.data.total} · ★ {row.data.stars}/{row.data.maxStars}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-sky-500 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
