/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ALL_MISSIONS,
  MissionDefinition,
  MissionEvaluation,
  MissionSetupResult,
} from './content/missions';
import { DailyChallengeDefinition } from './engine/dailyChallenge';
import { GatewaySimulator } from './engine/gateway-sim';
import { HelpContextPayload } from './engine/helpAssistant';
import {
  BadgeId,
  PlayerProgress,
  createDefaultProgress,
  loadProgress,
  recordMissionCompletionDay,
  saveProgress,
} from './engine/storage';
import {
  auth,
  computeMissionScorePoints,
  submitMissionScore,
} from './firebase/firebaseClient';
import { CampusMap } from './ui/CampusMap';
import { ControlRoomWorkspace } from './ui/ControlRoomWorkspace';
import { DevLabWorkspace } from './ui/DevLabWorkspace';
import { GlossaryModal } from './ui/GlossaryModal';
import { IntroMission } from './ui/IntroMission';
import {
  BriefingBanner,
  MissionHeader,
  VerdictDebriefModal,
} from './ui/MissionChrome';
import { Gateway3DScene } from './ui/Gateway3DScene';
import { FirebaseErrorBoundary } from './ui/FirebaseErrorBoundary';
import { FloatingHelpChatbot } from './ui/FloatingHelpChatbot';
import { MentorChatModal } from './ui/MentorChatModal';
import { MultiplayerArenaView } from './ui/MultiplayerArenaView';
import { NightShiftMission } from './ui/NightShiftMission';
import { PlayerDashboardModal } from './ui/PlayerDashboardModal';
import { SandboxView } from './ui/SandboxView';
import { TitleScreen } from './ui/TitleScreen';
import { VideoStudioModal } from './ui/VideoStudioModal';
import { VoiceBriefingModal } from './ui/VoiceBriefingModal';
import { setAudioMuted } from './ui/sound';

type AppScreen = 'title' | 'map' | 'mission' | 'sandbox' | 'scene3d' | 'arena';

export default function App() {
  const [progress, setProgress] = useState<PlayerProgress>(() => loadProgress());
  const [screen, setScreen] = useState<AppScreen>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('arena') === '1') return 'arena';
      if (params.get('autostart') === '1') return 'map';
    }
    return 'title';
  });

  const [activeMission, setActiveMission] = useState<MissionDefinition | null>(null);
  const [missionInstanceKey, setMissionInstanceKey] = useState(0);
  const [simulator, setSimulator] = useState<GatewaySimulator | null>(null);
  const [tokensByAlias, setTokensByAlias] = useState<Record<string, string>>({});
  const [missionExtra, setMissionExtra] = useState<Record<string, unknown> | undefined>(undefined);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [evaluation, setEvaluation] = useState<MissionEvaluation | null>(null);

  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [glossaryTerm, setGlossaryTerm] = useState<string | null>(null);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [helpChatOpen, setHelpChatOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);

  // Persist progress & sync theme/mute/body state
  useEffect(() => {
    saveProgress(progress);
    document.documentElement.classList.toggle('dark', progress.theme === 'dark');
    setAudioMuted(progress.muted);
  }, [progress]);

  useEffect(() => {
    document.body.dataset.state = screen === 'title' ? 'title' : 'playing';
  }, [screen]);

  const toggleLang = useCallback(() => {
    setProgress((p) => ({ ...p, language: p.language === 'de' ? 'en' : 'de' }));
  }, []);

  const toggleTheme = useCallback(() => {
    setProgress((p) => ({ ...p, theme: p.theme === 'dark' ? 'light' : 'dark' }));
  }, []);

  const toggleMute = useCallback(() => {
    setProgress((p) => ({ ...p, muted: !p.muted }));
  }, []);

  // Global keyboard shortcuts: M = mute, Esc = close glossary or exit mission
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if (e.key === 'Escape') {
        if (chatOpen) {
          setChatOpen(false);
        } else if (helpChatOpen) {
          setHelpChatOpen(false);
        } else if (voiceOpen) {
          setVoiceOpen(false);
        } else if (videoOpen) {
          setVideoOpen(false);
        } else if (dashboardOpen) {
          setDashboardOpen(false);
        } else if (glossaryOpen) {
          setGlossaryOpen(false);
        } else if (screen === 'mission' || screen === 'sandbox' || screen === 'scene3d' || screen === 'arena') {
          if (inEditable) return;
          setScreen('map');
          setActiveMission(null);
          setEvaluation(null);
        }
        return;
      }

      if (!inEditable && (e.key === 'm' || e.key === 'M')) {
        toggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [chatOpen, helpChatOpen, voiceOpen, videoOpen, dashboardOpen, glossaryOpen, screen, toggleMute]);

  const launchMission = useCallback(async (mission: MissionDefinition) => {
    setActiveMission(mission);
    setEvaluation(null);
    setHintsUsed(0);
    setSimulator(null);
    setScreen('mission');

    const setupResult: MissionSetupResult = await mission.setup();
    setSimulator(new GatewaySimulator(setupResult.state));
    setTokensByAlias(setupResult.tokensByAlias);
    setMissionExtra(setupResult.extra);
    setMissionInstanceKey((k) => k + 1);
  }, []);

  const handleMissionComplete = useCallback(
    (result: MissionEvaluation) => {
      setEvaluation(result);
      if (!activeMission) return;

      const existingNow = progress.missions[activeMission.id];
      const nextTrustNow = Math.max(0, Math.min(100, progress.trustScore + result.trustDelta));
      const bestStarsNow = existingNow?.completed
        ? (Math.max(existingNow.stars, result.stars) as 1 | 2 | 3)
        : result.stars;
      const bestHintsNow = Math.min(existingNow?.hintsUsed ?? hintsUsed, hintsUsed);
      const completedCountNow =
        Object.values(progress.missions).filter((m) => m.completed).length +
        (result.passed && !existingNow?.completed ? 1 : 0);

      setProgress((prev) => {
        const existing = prev.missions[activeMission.id];
        const nextTrust = Math.max(0, Math.min(100, prev.trustScore + result.trustDelta));
        const nextMissions = { ...prev.missions };

        if (result.passed) {
          const bestStars = existing?.completed
            ? (Math.max(existing.stars, result.stars) as 1 | 2 | 3)
            : result.stars;
          nextMissions[activeMission.id] = {
            completed: true,
            stars: bestStars,
            hintsUsed: Math.min(existing?.hintsUsed ?? hintsUsed, hintsUsed),
          };
        }

        const nextBadges = new Set<BadgeId>(prev.badges);
        if (result.passed && activeMission.awardBadge) {
          nextBadges.add(activeMission.awardBadge);
        }
        // Award "Least Privilege" badge once player has >= 3 missions at 3 stars
        const threeStarCount = Object.values(nextMissions).filter((m) => m.completed && m.stars === 3).length;
        if (threeStarCount >= 3) {
          nextBadges.add('least_privilege');
        }

        const nextGlossary = new Set<string>(prev.unlockedGlossary);
        if (result.passed) {
          for (const cid of activeMission.concepts) {
            nextGlossary.add(cid);
          }
        }

        const baseNext: PlayerProgress = {
          ...prev,
          trustScore: nextTrust,
          missions: nextMissions,
          badges: Array.from(nextBadges),
          unlockedGlossary: Array.from(nextGlossary),
        };

        return result.passed ? recordMissionCompletionDay(baseNext) : baseNext;
      });

      // Automatically publish best score to Firestore leaderboard if signed in with verified Gmail
      const currentUser = auth?.currentUser ?? null;
      if (result.passed && currentUser?.emailVerified) {
        const score = computeMissionScorePoints(bestStarsNow, bestHintsNow, nextTrustNow);
        void submitMissionScore(currentUser, {
          missionId: activeMission.id,
          missionTitle: `${activeMission.numberLabel} · ${activeMission.title.en}`,
          stars: bestStarsNow,
          score,
          trustScore: nextTrustNow,
          completedCount: Math.max(1, completedCountNow),
        }).catch(() => {
          // Detailed Firestore context is already logged by handleFirestoreError
        });
      }
    },
    [activeMission, hintsUsed, progress.missions, progress.trustScore]
  );

  const handleCompleteDailyChallenge = useCallback(
    (dateKey: string, challenge: DailyChallengeDefinition) => {
      setProgress((prev) => {
        if (prev.completedDailyChallenges?.[dateKey]) {
          return prev;
        }
        const nextTrust = Math.max(
          0,
          Math.min(100, prev.trustScore + challenge.bonusTrustPoints),
        );
        const withChallenge: PlayerProgress = {
          ...prev,
          trustScore: nextTrust,
          completedDailyChallenges: {
            ...(prev.completedDailyChallenges ?? {}),
            [dateKey]: {
              challengeId: challenge.id,
              completedAt: new Date().toISOString(),
              bonusAwarded: challenge.bonusTrustPoints,
            },
          },
        };
        return recordMissionCompletionDay(withChallenge);
      });
    },
    [],
  );

  const openGlossary = useCallback((termId?: string) => {
    setGlossaryTerm(termId ?? null);
    setGlossaryOpen(true);
  }, []);

  const hasProgress = Object.keys(progress.missions).length > 0;
  const completedMissionsCount = useMemo(
    () => Object.values(progress.missions).filter((m) => m.completed).length,
    [progress.missions],
  );

  const helpContext = useMemo<HelpContextPayload>(() => {
    const lang = progress.language;
    return {
      screen,
      trustScore: Math.round(progress.trustScore),
      completedMissions: completedMissionsCount,
      totalMissions: ALL_MISSIONS.length,
      mission:
        screen === 'mission' && activeMission
          ? {
              id: activeMission.id,
              numberLabel: activeMission.numberLabel,
              title: activeMission.title[lang],
              subtitle: activeMission.subtitle[lang],
              objectives: activeMission.objectives[lang],
            }
          : undefined,
    };
  }, [screen, activeMission, progress.language, progress.trustScore, completedMissionsCount]);

  return (
    <>
      {screen === 'title' && (
        <TitleScreen
          lang={progress.language}
          theme={progress.theme}
          muted={progress.muted}
          hasProgress={hasProgress}
          onStart={() => setScreen('map')}
          onOpenArena={() => setScreen('arena')}
          onOpenGlossary={() => openGlossary()}
          onToggleLang={toggleLang}
          onToggleTheme={toggleTheme}
          onToggleMute={toggleMute}
        />
      )}

      {screen === 'map' && (
        <CampusMap
          progress={progress}
          lang={progress.language}
          theme={progress.theme}
          muted={progress.muted}
          onSelectMission={(m) => {
            void launchMission(m);
          }}
          onOpenSandbox={() => setScreen('sandbox')}
          onOpenGlossary={() => openGlossary()}
          onOpenDashboard={() => setDashboardOpen(true)}
          onOpen3DScene={() => setScreen('scene3d')}
          onOpenArena={() => setScreen('arena')}
          onOpenMentorChat={() => setChatOpen(true)}
          onOpenVoiceBriefing={() => setVoiceOpen(true)}
          onOpenVideoStudio={() => setVideoOpen(true)}
          onToggleLang={toggleLang}
          onToggleTheme={toggleTheme}
          onToggleMute={toggleMute}
          onImportProgress={(next) => setProgress(next)}
          onResetProgress={() => setProgress(createDefaultProgress())}
          onReturnToTitle={() => setScreen('title')}
        />
      )}

      {screen === 'scene3d' && (
        <Gateway3DScene
          lang={progress.language}
          onBackToMap={() => setScreen('map')}
        />
      )}

      {screen === 'arena' && (
        <FirebaseErrorBoundary onReset={() => setScreen('map')}>
          <MultiplayerArenaView
            lang={progress.language}
            onBackToMap={() => setScreen('map')}
          />
        </FirebaseErrorBoundary>
      )}

      {screen === 'sandbox' && (
        <SandboxView
          lang={progress.language}
          theme={progress.theme}
          muted={progress.muted}
          onBackToMap={() => setScreen('map')}
          onOpenGlossary={() => openGlossary()}
          onToggleLang={toggleLang}
          onToggleTheme={toggleTheme}
          onToggleMute={toggleMute}
        />
      )}

      {screen === 'mission' && activeMission && (
        <div className="min-h-screen bg-slate-50 dark:bg-[#0B1220] text-slate-900 dark:text-slate-100">
          <MissionHeader
            mission={activeMission}
            lang={progress.language}
            theme={progress.theme}
            muted={progress.muted}
            trustScore={progress.trustScore}
            hintsUsed={hintsUsed}
            onRevealHint={() => setHintsUsed((h) => Math.min(3, h + 1))}
            onBackToMap={() => {
              setScreen('map');
              setActiveMission(null);
              setEvaluation(null);
            }}
            onOpenGlossary={(cid) => openGlossary(cid)}
            onOpenDashboard={() => setDashboardOpen(true)}
            onOpenMentorChat={() => setChatOpen(true)}
            onToggleLang={toggleLang}
            onToggleTheme={toggleTheme}
            onToggleMute={toggleMute}
          />

          <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-5">
            <BriefingBanner mission={activeMission} lang={progress.language} />

            {evaluation && (
              <VerdictDebriefModal
                mission={activeMission}
                evaluation={evaluation}
                lang={progress.language}
                onReplay={() => {
                  void launchMission(activeMission);
                }}
                onBackToMap={() => {
                  setScreen('map');
                  setActiveMission(null);
                  setEvaluation(null);
                }}
                onOpenGlossary={(cid) => openGlossary(cid)}
              />
            )}

            {activeMission.taskMode === 'intro_drag' && (
              <IntroMission
                key={missionInstanceKey}
                mission={activeMission}
                lang={progress.language}
                hintsUsed={hintsUsed}
                onComplete={handleMissionComplete}
              />
            )}

            {simulator && activeMission.track === 'admin' && (
              <ControlRoomWorkspace
                key={missionInstanceKey}
                mission={activeMission}
                simulator={simulator}
                tokensByAlias={tokensByAlias}
                lang={progress.language}
                hintsUsed={hintsUsed}
                onTokensUpdate={setTokensByAlias}
                onComplete={handleMissionComplete}
              />
            )}

            {simulator && activeMission.track === 'dev' && (
              <DevLabWorkspace
                key={missionInstanceKey}
                mission={activeMission}
                simulator={simulator}
                tokensByAlias={tokensByAlias}
                extra={missionExtra}
                lang={progress.language}
                hintsUsed={hintsUsed}
                onComplete={handleMissionComplete}
              />
            )}

            {simulator && activeMission.taskMode === 'final_night_shift' && (
              <NightShiftMission
                key={missionInstanceKey}
                mission={activeMission}
                simulator={simulator}
                tokensByAlias={tokensByAlias}
                extra={missionExtra}
                lang={progress.language}
                hintsUsed={hintsUsed}
                onComplete={handleMissionComplete}
              />
            )}
          </main>
        </div>
      )}

      <GlossaryModal
        key={glossaryTerm ?? 'all'}
        open={glossaryOpen}
        lang={progress.language}
        unlockedIds={progress.unlockedGlossary}
        initialTermId={glossaryTerm}
        onClose={() => setGlossaryOpen(false)}
      />

      <PlayerDashboardModal
        open={dashboardOpen}
        progress={progress}
        lang={progress.language}
        onClose={() => setDashboardOpen(false)}
        onSelectMission={(m) => {
          void launchMission(m);
        }}
        onCompleteDailyChallenge={handleCompleteDailyChallenge}
      />

      <MentorChatModal
        open={chatOpen}
        lang={progress.language}
        onClose={() => setChatOpen(false)}
      />

      <VoiceBriefingModal
        open={voiceOpen}
        lang={progress.language}
        onClose={() => setVoiceOpen(false)}
      />

      <VideoStudioModal
        open={videoOpen}
        lang={progress.language}
        onClose={() => setVideoOpen(false)}
      />

      <FloatingHelpChatbot
        open={helpChatOpen}
        onToggleOpen={() => setHelpChatOpen((v) => !v)}
        onClose={() => setHelpChatOpen(false)}
        lang={progress.language}
        context={helpContext}
        hidden={chatOpen}
      />
    </>
  );
}
