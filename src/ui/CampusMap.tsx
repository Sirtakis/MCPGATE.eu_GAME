import React, { useState } from 'react';
import {
  Shield,
  Terminal,
  Moon,
  Sun,
  Volume2,
  VolumeX,
  BookOpen,
  Star,
  Award,
  Lock,
  CheckCircle2,
  Download,
  Upload,
  FlaskConical,
  AlertOctagon,
  Compass,
  Box,
  Bot,
  Mic,
  Film,
  Users,
  Flame,
  CalendarCheck,
} from 'lucide-react';
import { BADGES, UI_TEXT, t } from '../content/i18n';
import {
  ADMIN_MISSIONS,
  DEV_MISSIONS,
  INTRO_MISSION,
  MissionDefinition,
  NIGHT_SHIFT_MISSION,
} from '../content/missions';
import { getDailyChallengeForDate } from '../engine/dailyChallenge';
import {
  PlayerProgress,
  exportProgressJson,
  getActiveMissionStreak,
  importProgressJson,
  toLocalDateKey,
} from '../engine/storage';
import { Language, ThemeMode } from '../engine/types';
import { playClick } from './sound';

interface CampusMapProps {
  progress: PlayerProgress;
  lang: Language;
  theme: ThemeMode;
  muted: boolean;
  onSelectMission: (mission: MissionDefinition) => void;
  onOpenSandbox: () => void;
  onOpenGlossary: () => void;
  onOpenDashboard: () => void;
  onOpen3DScene: () => void;
  onOpenArena: () => void;
  onOpenMentorChat: () => void;
  onOpenVoiceBriefing: () => void;
  onOpenVideoStudio: () => void;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onToggleMute: () => void;
  onImportProgress: (next: PlayerProgress) => void;
  onResetProgress: () => void;
  onReturnToTitle: () => void;
}

export const CampusMap: React.FC<CampusMapProps> = ({
  progress,
  lang,
  theme,
  muted,
  onSelectMission,
  onOpenSandbox,
  onOpenGlossary,
  onOpenDashboard,
  onOpen3DScene,
  onOpenArena,
  onOpenMentorChat,
  onOpenVoiceBriefing,
  onOpenVideoStudio,
  onToggleLang,
  onToggleTheme,
  onToggleMute,
  onImportProgress,
  onResetProgress,
  onReturnToTitle,
}) => {
  const [selectedBuilding, setSelectedBuilding] = useState<'all' | 'admin' | 'dev'>('all');
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importMsg, setImportMsg] = useState<string | null>(null);

  const introDone = Boolean(progress.missions[INTRO_MISSION.id]?.completed);
  const adminCompleted = ADMIN_MISSIONS.filter((m) => progress.missions[m.id]?.completed).length;
  const devCompleted = DEV_MISSIONS.filter((m) => progress.missions[m.id]?.completed).length;
  const sandboxUnlocked = adminCompleted >= 2 && devCompleted >= 2;
  const totalStars = Object.values(progress.missions).reduce((sum, m) => sum + (m.stars ?? 0), 0);
  const maxStars = (1 + ADMIN_MISSIONS.length + DEV_MISSIONS.length + 1) * 3;
  const todayKey = toLocalDateKey();
  const todaysChallenge = getDailyChallengeForDate(todayKey);
  const dailyDone = Boolean(progress.completedDailyChallenges?.[todayKey]);
  const missionStreakStatus = getActiveMissionStreak(progress);

  const handleDownloadJson = () => {
    const blob = new Blob([exportProgressJson(progress)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gateway-academy-progress.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportSubmit = () => {
    const res = importProgressJson(importText);
    if (!res.ok || !res.progress) {
      setImportMsg(res.error ?? 'Invalid JSON');
      return;
    }
    onImportProgress(res.progress);
    setImportMsg(lang === 'de' ? 'Fortschritt importiert.' : 'Progress imported.');
    setImportText('');
  };

  const renderMissionCard = (m: MissionDefinition, locked: boolean) => {
    const rec = progress.missions[m.id];
    const done = Boolean(rec?.completed);
    return (
      <button
        key={m.id}
        type="button"
        disabled={locked}
        onClick={() => {
          playClick();
          onSelectMission(m);
        }}
        className={`w-full text-left p-4 rounded-xl border transition-colors flex items-start justify-between gap-3 ${
          locked
            ? 'border-slate-200 dark:border-slate-800/80 bg-slate-100 dark:bg-[#0D1526] cursor-not-allowed'
            : done
            ? 'border-emerald-500/40 bg-white dark:bg-[#111B2E] hover:border-sky-500'
            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] hover:border-sky-500'
        }`}
      >
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs font-mono text-slate-500 dark:text-slate-400">
            <span className={locked ? 'text-slate-500 dark:text-slate-500 font-semibold' : 'text-sky-700 dark:text-sky-400 font-semibold'}>
              {m.numberLabel}
            </span>
            {done && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                  {lang === 'de' ? 'Gelöst' : 'Done'}
                </span>
              </>
            )}
          </div>
          <div className={`text-sm font-display font-bold ${locked ? 'text-slate-500 dark:text-slate-400' : 'text-slate-900 dark:text-slate-100'}`}>
            {m.title[lang]}
          </div>
          <p className={`text-xs line-clamp-2 ${locked ? 'text-slate-500 dark:text-slate-500' : 'text-slate-600 dark:text-slate-400'}`}>
            {m.subtitle[lang]}
          </p>
        </div>

        <div className="shrink-0 flex flex-col items-end gap-1 pt-0.5">
          {locked ? (
            <Lock className="w-4 h-4 text-slate-400" aria-hidden="true" />
          ) : (
            <div className="flex items-center gap-0.5" aria-label={done ? `${rec?.stars} stars` : '0 stars'}>
              {[1, 2, 3].map((n) => (
                <Star
                  key={n}
                  className={`w-3.5 h-3.5 ${
                    done && n <= (rec?.stars ?? 0)
                      ? 'text-amber-400 fill-amber-400'
                      : 'text-slate-300 dark:text-slate-700'
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="min-h-screen bg-[#F3F6FA] dark:bg-[#0B1220] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Compact Game Shell HUD Strip */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => {
                playClick();
                onReturnToTitle();
              }}
              className="flex items-center gap-2.5 text-left group"
            >
              <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-sky-600 dark:text-sky-400">
                <Shield className="w-4 h-4" aria-hidden="true" />
              </div>
              <span className="font-display font-bold text-base tracking-tight group-hover:text-sky-600 dark:group-hover:text-sky-400 transition-colors whitespace-nowrap">
                Gateway Academy
              </span>
            </button>

            <div className="hidden md:flex items-center gap-3 text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
              <span>
                {t(UI_TEXT.trustScore, lang)}:{' '}
                <strong className="text-sky-700 dark:text-sky-400">
                  {Math.round(progress.trustScore)}/100
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {t(UI_TEXT.stars, lang)}:{' '}
                <strong className="text-amber-600 dark:text-amber-400">
                  {totalStars}/{maxStars}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {t(UI_TEXT.badges, lang)}: <strong>{progress.badges.length}/{BADGES.length}</strong>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenArena();
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-500/25 transition-colors whitespace-nowrap"
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              {lang === 'de' ? 'Live-Arena' : 'Live Arena'}
            </button>
            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenDashboard();
              }}
              aria-label={lang === 'de' ? 'Spieler-Dashboard öffnen' : 'Open Player Dashboard'}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:border-sky-500 transition-colors whitespace-nowrap"
            >
              <Award className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
              {t(UI_TEXT.playerDashboard, lang)} ({progress.badges.length}/{BADGES.length})
            </button>
            <button
              type="button"
              onClick={() => {
                playClick();
                onOpenGlossary();
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:border-sky-500 transition-colors whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5 text-sky-500" aria-hidden="true" />
              {t(UI_TEXT.fieldGuide, lang)}
            </button>
            <button
              type="button"
              onClick={() => {
                playClick();
                setSaveModalOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:border-sky-500 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {lang === 'de' ? 'Speicherstand' : 'Save Data'}
            </button>
            <button
              type="button"
              onClick={() => {
                playClick();
                onToggleLang();
              }}
              aria-label="Toggle language"
              className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-mono hover:border-sky-500 transition-colors"
            >
              {lang.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={() => {
                playClick();
                onToggleTheme();
              }}
              aria-label="Toggle theme"
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 hover:border-sky-500 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label="Toggle audio mute"
              className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-300 dark:border-slate-700 hover:border-sky-500 transition-colors"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Save Export / Import drawer */}
      {saveModalOpen && (
        <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1525]">
          <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="text-xs font-semibold">
                {lang === 'de' ? 'Fortschritt als JSON exportieren' : 'Export Progress as JSON'}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  {t(UI_TEXT.exportSave, lang)}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onResetProgress();
                    setImportMsg(lang === 'de' ? 'Fortschritt zurückgesetzt.' : 'Progress reset.');
                  }}
                  className="px-3 py-2 rounded-lg border border-rose-500/40 text-rose-700 dark:text-rose-400 text-xs font-medium hover:bg-rose-500/10"
                >
                  {t(UI_TEXT.resetSave, lang)}
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <label htmlFor="import-json-input" className="block text-xs font-semibold">
                {t(UI_TEXT.importSave, lang)}
              </label>
              <div className="flex gap-2">
                <input
                  id="import-json-input"
                  type="text"
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder='{"version":1,"trustScore":...}'
                  className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={handleImportSubmit}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:border-sky-500 whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  Import
                </button>
              </div>
              {importMsg && <p className="text-xs text-sky-700 dark:text-sky-400">{importMsg}</p>}
            </div>
          </div>
        </div>
      )}

      {/* Main Campus Content */}
      <main className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6 flex-1">
        {/* Interactive Acme GmbH Campus Blueprint Map */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl sm:text-2xl font-display font-bold">
                {lang === 'de' ? 'Acme GmbH Campus-Karte' : 'Acme GmbH Campus Map'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                {introDone
                  ? lang === 'de'
                    ? 'Beide Gebäude sind offen: konfiguriere das Gateway im Control Room und schreibe MCP-Clients im Dev Lab.'
                    : 'Both buildings are unlocked: configure the gateway in the Control Room and build MCP clients in the Dev Lab.'
                  : t(UI_TEXT.lockedIntro, lang)}
              </p>
            </div>

            {/* Filter segmented control */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              {(
                [
                  { id: 'all', label: lang === 'de' ? 'Gesamter Campus' : 'Full Campus' },
                  { id: 'admin', label: 'Control Room' },
                  { id: 'dev', label: 'Dev Lab' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    playClick();
                    setSelectedBuilding(tab.id);
                  }}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    selectedBuilding === tab.id
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Architectural Campus Schematic + Quick Launch Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Intro & Final Spine */}
            <div className="lg:col-span-4 flex flex-col gap-3">
              {/* Intro Hub */}
              <button
                type="button"
                onClick={() => {
                  playClick();
                  onSelectMission(INTRO_MISSION);
                }}
                className={`text-left p-4 rounded-xl border transition-all flex-1 ${
                  introDone
                    ? 'border-emerald-500/40 bg-emerald-500/5 hover:border-sky-500'
                    : 'border-sky-500 bg-sky-500/10 hover:bg-sky-500/15'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-mono text-sky-700 dark:text-sky-400 mb-1">
                  <span className="inline-flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                    INTRO · {lang === 'de' ? '< 2 Min' : '< 2 min'}
                  </span>
                  {introDone && (
                    <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                      {lang === 'de' ? 'Abgeschlossen' : 'Completed'}
                    </span>
                  )}
                </div>
                <div className="font-display font-bold text-base">
                  {INTRO_MISSION.title[lang]}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  {INTRO_MISSION.subtitle[lang]}
                </p>
              </button>

              {/* Final Night Shift */}
              <button
                type="button"
                disabled={!introDone}
                onClick={() => {
                  playClick();
                  onSelectMission(NIGHT_SHIFT_MISSION);
                }}
                className={`text-left p-4 rounded-xl border transition-all flex-1 ${
                  !introDone
                    ? 'border-slate-200 dark:border-slate-800 opacity-55 cursor-not-allowed'
                    : 'border-amber-500/50 bg-amber-500/5 hover:border-amber-400'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-mono text-amber-700 dark:text-amber-400 mb-1">
                  <span className="inline-flex items-center gap-1.5">
                    <AlertOctagon className="w-3.5 h-3.5" aria-hidden="true" />
                    FINAL · 10:00
                  </span>
                  {!introDone && <Lock className="w-3.5 h-3.5" aria-hidden="true" />}
                </div>
                <div className="font-display font-bold text-base">
                  {NIGHT_SHIFT_MISSION.title[lang]}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  {NIGHT_SHIFT_MISSION.subtitle[lang]}
                </p>
              </button>

              {/* Sandbox */}
              <button
                type="button"
                disabled={!sandboxUnlocked}
                onClick={() => {
                  playClick();
                  onOpenSandbox();
                }}
                className={`text-left p-4 rounded-xl border transition-all ${
                  sandboxUnlocked
                    ? 'border-sky-500/50 bg-sky-500/10 hover:border-sky-400'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40 opacity-75 cursor-not-allowed'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-mono mb-1">
                  <span className="inline-flex items-center gap-1.5 text-sky-700 dark:text-sky-400">
                    <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
                    SANDBOX
                  </span>
                  <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                    CR {Math.min(adminCompleted, 2)}/2 · DL {Math.min(devCompleted, 2)}/2
                  </span>
                </div>
                <div className="font-display font-bold text-sm">
                  {sandboxUnlocked
                    ? lang === 'de'
                      ? 'Freie Gateway-Sandbox öffnen'
                      : 'Open Free Gateway Sandbox'
                    : lang === 'de'
                    ? 'Sandbox (ab 2 Admin + 2 Dev Missionen)'
                    : 'Sandbox (unlocks after 2 Admin + 2 Dev missions)'}
                </div>
              </button>
            </div>

            {/* Interactive SVG Architectural Campus Schematic */}
            <div className="lg:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 text-slate-100 p-4 flex flex-col justify-between overflow-hidden">
              <svg
                viewBox="0 0 760 280"
                className="w-full h-auto"
                role="img"
                aria-label={
                  lang === 'de'
                    ? 'Architektur-Karte des Acme GmbH Campus mit Control Room und Dev Lab'
                    : 'Architectural map of Acme GmbH campus showing Control Room and Dev Lab'
                }
              >
                {/* Subtle blueprint grid */}
                <defs>
                  <pattern id="campusGrid" width="28" height="28" patternUnits="userSpaceOnUse">
                    <path d="M 28 0 L 0 0 0 28" fill="none" stroke="#1E293B" strokeWidth="1" />
                  </pattern>
                </defs>
                <rect width="760" height="280" fill="#0B1324" rx="8" />
                <rect width="760" height="280" fill="url(#campusGrid)" rx="8" />

                {/* Connecting fiber conduit paths */}
                <path
                  d="M 165 140 L 260 88 M 165 140 L 260 192 M 530 88 L 615 140 M 530 192 L 615 140"
                  stroke={introDone ? '#38BDF8' : '#334155'}
                  strokeWidth="2.5"
                  strokeDasharray={introDone ? 'none' : '6 6'}
                  fill="none"
                />

                {/* Intro Reception Node */}
                <g
                  className="cursor-pointer"
                  onClick={() => {
                    playClick();
                    onSelectMission(INTRO_MISSION);
                  }}
                >
                  <rect
                    x="28"
                    y="102"
                    width="136"
                    height="76"
                    rx="10"
                    fill="#111D35"
                    stroke={introDone ? '#10B981' : '#38BDF8'}
                    strokeWidth="2"
                  />
                  <text x="44" y="130" fill="#7DD3FC" fontFamily="JetBrains Mono" fontSize="11">
                    00 · INTRO
                  </text>
                  <text x="44" y="152" fill="#F8FAFC" fontFamily="Plus Jakarta Sans" fontWeight="700" fontSize="14">
                    MCP Atrium
                  </text>
                </g>

                {/* Building 1: Control Room */}
                <g
                  className="cursor-pointer"
                  onClick={() => {
                    playClick();
                    setSelectedBuilding('admin');
                  }}
                >
                  <rect
                    x="260"
                    y="32"
                    width="270"
                    height="104"
                    rx="10"
                    fill="#13223D"
                    stroke={selectedBuilding === 'admin' ? '#38BDF8' : introDone ? '#475569' : '#1E293B'}
                    strokeWidth="2"
                  />
                  <text x="280" y="60" fill="#38BDF8" fontFamily="JetBrains Mono" fontSize="11">
                    BUILDING A · ADMIN TRACK
                  </text>
                  <text x="280" y="84" fill="#F8FAFC" fontFamily="Plus Jakarta Sans" fontWeight="700" fontSize="18">
                    Control Room
                  </text>
                  <text x="280" y="108" fill="#94A3B8" fontFamily="JetBrains Mono" fontSize="12">
                    {adminCompleted}/{ADMIN_MISSIONS.length}{' '}
                    {lang === 'de' ? 'Schichten abgeschlossen' : 'shifts completed'}
                  </text>
                </g>

                {/* Building 2: Dev Lab */}
                <g
                  className="cursor-pointer"
                  onClick={() => {
                    playClick();
                    setSelectedBuilding('dev');
                  }}
                >
                  <rect
                    x="260"
                    y="152"
                    width="270"
                    height="104"
                    rx="10"
                    fill="#13223D"
                    stroke={selectedBuilding === 'dev' ? '#38BDF8' : introDone ? '#475569' : '#1E293B'}
                    strokeWidth="2"
                  />
                  <text x="280" y="180" fill="#38BDF8" fontFamily="JetBrains Mono" fontSize="11">
                    BUILDING B · DEVELOPER TRACK
                  </text>
                  <text x="280" y="204" fill="#F8FAFC" fontFamily="Plus Jakarta Sans" fontWeight="700" fontSize="18">
                    Dev Lab
                  </text>
                  <text x="280" y="228" fill="#94A3B8" fontFamily="JetBrains Mono" fontSize="12">
                    {devCompleted}/{DEV_MISSIONS.length}{' '}
                    {lang === 'de' ? 'Module abgeschlossen' : 'labs completed'}
                  </text>
                </g>

                {/* Final Operations Tower */}
                <g
                  className={introDone ? 'cursor-pointer' : 'opacity-60'}
                  onClick={() => {
                    if (!introDone) return;
                    playClick();
                    onSelectMission(NIGHT_SHIFT_MISSION);
                  }}
                >
                  <rect
                    x="616"
                    y="98"
                    width="120"
                    height="84"
                    rx="10"
                    fill="#182238"
                    stroke={introDone ? '#F59E0B' : '#334155'}
                    strokeWidth="2"
                  />
                  <text x="630" y="126" fill="#FBBF24" fontFamily="JetBrains Mono" fontSize="11">
                    FINAL
                  </text>
                  <text x="630" y="148" fill="#F8FAFC" fontFamily="Plus Jakarta Sans" fontWeight="700" fontSize="14">
                    Night Shift
                  </text>
                  <text x="630" y="168" fill="#94A3B8" fontFamily="JetBrains Mono" fontSize="10">
                    10:00 LIVE
                  </text>
                </g>
              </svg>

              {/* Badges strip inside campus panel (opens Player Dashboard) */}
              <div className="pt-3 mt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <span className="font-mono text-slate-400 inline-flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                    {t(UI_TEXT.badges, lang)}:
                  </span>
                  {BADGES.map((b) => {
                    const earned = progress.badges.includes(b.id);
                    return (
                      <span
                        key={b.id}
                        title={b.description[lang]}
                        className={
                          earned
                            ? 'text-sky-300 font-medium'
                            : 'text-slate-500'
                        }
                      >
                        {earned ? '★ ' : '○ '}
                        {b.title[lang]}
                      </span>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    onOpenDashboard();
                  }}
                  className="text-sky-400 hover:text-sky-300 hover:underline font-medium whitespace-nowrap"
                >
                  {lang === 'de' ? 'Alle Details →' : 'View Dashboard →'}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Daily Security Challenge & Mission Streak Banner */}
        <section
          aria-label={lang === 'de' ? 'Tägliche Sicherheits-Challenge' : 'Daily Security Challenge'}
          className={`rounded-xl border px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 ${
            dailyDone
              ? 'border-emerald-500/40 bg-emerald-500/5 dark:bg-[#0F2322]'
              : 'border-sky-500/45 bg-white dark:bg-[#111B2E]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                dailyDone
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400'
                  : 'bg-sky-500/15 border-sky-500/40 text-sky-600 dark:text-sky-400'
              }`}
            >
              <CalendarCheck className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                <span className="text-sky-700 dark:text-sky-400 font-semibold">
                  {lang === 'de' ? 'TAGES-CHALLENGE' : 'DAILY CHALLENGE'} · {todaysChallenge.code}
                </span>
                <span className="text-slate-400" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-orange-600 dark:text-orange-400 font-semibold tabular-nums">
                  <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                  {missionStreakStatus.activeStreak}d {lang === 'de' ? 'Serie' : 'streak'}
                </span>
              </div>
              <div className="text-sm font-display font-bold truncate">
                {todaysChallenge.title[lang]}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              playClick();
              onOpenDashboard();
            }}
            className={`inline-flex items-center gap-2 h-9 px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              dailyDone
                ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                : 'bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold'
            }`}
          >
            {dailyDone
              ? lang === 'de'
                ? 'Heute gelöst · Rangliste ansehen'
                : 'Completed Today · View Leaderboard'
              : lang === 'de'
              ? `Challenge lösen (+${todaysChallenge.bonusTrustPoints} Trust)`
              : `Solve Daily Task (+${todaysChallenge.bonusTrustPoints} Trust)`}
          </button>
        </section>

        {/* Interactive Studio & 3D Operations Strip */}
        <section
          aria-label={lang === 'de' ? 'Interaktive Acme-Studios & 3D-Ansicht' : 'Interactive Acme Studios & 3D View'}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3"
        >
          <button
            type="button"
            onClick={() => {
              playClick();
              onOpenArena();
            }}
            className="text-left p-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 dark:bg-emerald-500/10 hover:border-emerald-400 transition-colors flex items-start gap-3"
          >
            <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-700 dark:text-emerald-300 shrink-0">
              <Users className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">FREE & GMAIL</div>
              <div className="font-display font-bold text-sm">
                {lang === 'de' ? 'Multiplayer-Arena' : 'Multiplayer Arena'}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">
                {lang === 'de'
                  ? 'Echtzeit-Räume für Gastspieler & Gmail-Konten mit Cloud-Rangliste.'
                  : 'Real-time rooms for Free guests & Gmail accounts with Cloud ELO.'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              onOpen3DScene();
            }}
            className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] hover:border-sky-500 transition-colors flex items-start gap-3"
          >
            <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-sky-600 dark:text-sky-400 shrink-0">
              <Box className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-mono text-sky-700 dark:text-sky-400">THREE.JS · 3D</div>
              <div className="font-display font-bold text-sm">
                {lang === 'de' ? '3D Gateway-Vault' : '3D Gateway Vault'}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">
                {lang === 'de'
                  ? 'Interaktive 3D-Kammer mit 8 Pipeline-Portalen & Explosionsansicht.'
                  : 'Interactive 3D vault with 8 pipeline portals & exploded core.'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              onOpenMentorChat();
            }}
            className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] hover:border-sky-500 transition-colors flex items-start gap-3"
          >
            <div className="w-9 h-9 rounded-lg bg-indigo-500/15 border border-indigo-500/40 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
              <Bot className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-mono text-indigo-700 dark:text-indigo-400">GEMINI 4 CHAT</div>
              <div className="font-display font-bold text-sm">
                {lang === 'de' ? 'Sicherheits-Mentor' : 'Security Mentor Chat'}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">
                {lang === 'de'
                  ? 'Multi-Turn-Chat mit Mara, Ben & Kit (Carbon, Neon, Hydrogen, Flash Lite).'
                  : 'Multi-turn chat with Mara, Ben & Kit (Carbon, Neon, Hydrogen, Flash Lite).'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              onOpenVoiceBriefing();
            }}
            className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] hover:border-emerald-500 transition-colors flex items-start gap-3"
          >
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <Mic className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">GEMINI 3.8 LIVE</div>
              <div className="font-display font-bold text-sm">
                {lang === 'de' ? 'Live-Voice-Briefing' : 'Live Voice Briefing'}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">
                {lang === 'de'
                  ? 'Echtzeit-Sprachgespräch mit Mara über die Live API.'
                  : 'Real-time voice conversation with Mara over the Live API.'}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              playClick();
              onOpenVideoStudio();
            }}
            className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111B2E] hover:border-amber-500 transition-colors flex items-start gap-3"
          >
            <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
              <Film className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-mono text-amber-700 dark:text-amber-400">OMNI FLASH VIDEO</div>
              <div className="font-display font-bold text-sm">
                {lang === 'de' ? 'Briefing-Videostudio' : 'Briefing Video Studio'}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2">
                {lang === 'de'
                  ? 'Text-zu-Video & Fotos zu 16:9 / 9:16 Videos animieren.'
                  : 'Generate video from text or animate uploaded photos (16:9 & 9:16).'}
              </p>
            </div>
          </button>
        </section>

        {/* Two Tracks Side by Side */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {(selectedBuilding === 'all' || selectedBuilding === 'admin') && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Shield className="w-5 h-5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                  <div>
                    <h2 className="text-lg font-display font-bold">
                      {t(UI_TEXT.controlRoom, lang)}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t(UI_TEXT.controlRoomSub, lang)}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  {adminCompleted} / {ADMIN_MISSIONS.length}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ADMIN_MISSIONS.map((m) => renderMissionCard(m, !introDone))}
              </div>
            </section>
          )}

          {(selectedBuilding === 'all' || selectedBuilding === 'dev') && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Terminal className="w-5 h-5 text-sky-600 dark:text-sky-400" aria-hidden="true" />
                  <div>
                    <h2 className="text-lg font-display font-bold">
                      {t(UI_TEXT.devLab, lang)}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t(UI_TEXT.devLabSub, lang)}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  {devCompleted} / {DEV_MISSIONS.length}
                </span>
              </div>
              <div className="sm:hidden p-3 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-900 dark:text-amber-200">
                {t(UI_TEXT.desktopNote, lang)}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {DEV_MISSIONS.map((m) => renderMissionCard(m, !introDone))}
              </div>
            </section>
          )}
        </div>
      </main>
    </div>
  );
};
