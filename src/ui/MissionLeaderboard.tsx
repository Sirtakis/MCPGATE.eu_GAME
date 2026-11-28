import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { Trophy, Star, RefreshCw, LogIn, CloudUpload, ShieldCheck } from 'lucide-react';
import { ALL_MISSIONS } from '../content/missions';
import { PlayerProgress } from '../engine/storage';
import { Language } from '../engine/types';
import {
  CloudMissionScore,
  signInWithGmail,
  subscribeAuth,
  subscribeMissionLeaderboard,
  syncCompletedMissionsToLeaderboard,
} from '../firebase/firebaseClient';
import { playClick, playPass } from './sound';

interface MissionLeaderboardProps {
  progress: PlayerProgress;
  lang: Language;
}

export const MissionLeaderboard: React.FC<MissionLeaderboardProps> = ({ progress, lang }) => {
  const [scores, setScores] = useState<CloudMissionScore[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedMissionId, setSelectedMissionId] = useState<string>('all');
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  useEffect(() => {
    const unsubAuth = subscribeAuth((user) => {
      setAuthUser(user);
    });
    const unsubScores = subscribeMissionLeaderboard(
      (rows) => {
        setScores(rows);
        setLoading(false);
        setErrorMsg(null);
      },
      (err) => {
        setLoading(false);
        setErrorMsg(err.message);
      },
    );
    return () => {
      unsubAuth();
      unsubScores();
    };
  }, []);

  const completedLocalMissions = useMemo(() => {
    return ALL_MISSIONS.filter((m) => progress.missions[m.id]?.completed).map((m) => {
      const rec = progress.missions[m.id];
      return {
        missionId: m.id,
        missionTitle: `${m.numberLabel} · ${m.title.en}`,
        stars: rec.stars,
        hintsUsed: rec.hintsUsed ?? 0,
      };
    });
  }, [progress.missions]);

  const filteredScores = useMemo(() => {
    if (selectedMissionId === 'all') {
      return scores.slice(0, 15);
    }
    return scores.filter((s) => s.missionId === selectedMissionId).slice(0, 15);
  }, [scores, selectedMissionId]);

  const handleSignInAndSync = async () => {
    playClick();
    setSyncNotice(null);
    setErrorMsg(null);
    setSyncing(true);
    try {
      const user = authUser ?? (await signInWithGmail());
      if (completedLocalMissions.length > 0) {
        const count = await syncCompletedMissionsToLeaderboard(
          user,
          completedLocalMissions,
          progress.trustScore,
        );
        playPass();
        setSyncNotice(
          lang === 'de'
            ? `${count} abgeschlossene Missionen in die Cloud-Rangliste synchronisiert.`
            : `Synced ${count} completed mission score${count === 1 ? '' : 's'} to the leaderboard.`,
        );
      } else {
        setSyncNotice(
          lang === 'de'
            ? 'Mit Gmail angemeldet. Schließe eine Mission ab, um deinen Score einzutragen.'
            : 'Signed in with Gmail. Complete any mission to post your first score.',
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSyncing(false);
    }
  };

  return (
    <section
      data-testid="mission-leaderboard-section"
      className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-500" aria-hidden="true" />
            <h3 className="text-base font-display font-bold">
              {lang === 'de' ? 'Missions-Rangliste (Firestore)' : 'Mission Leaderboard'}
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {lang === 'de'
              ? 'Top-Punktzahlen abgeschlossener Gateway-Missionen direkt aus Firestore.'
              : 'Top scores from completed Gateway Academy missions synced live from Firestore.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="leaderboard-mission-filter" className="sr-only">
            {lang === 'de' ? 'Nach Mission filtern' : 'Filter by mission'}
          </label>
          <select
            id="leaderboard-mission-filter"
            value={selectedMissionId}
            onChange={(e) => {
              playClick();
              setSelectedMissionId(e.target.value);
            }}
            className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1526] text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:border-sky-500"
          >
            <option value="all">
              {lang === 'de' ? 'Alle Missionen (Top 15)' : 'All Missions (Top 15)'}
            </option>
            {ALL_MISSIONS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.numberLabel} · {m.title[lang]}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSignInAndSync()}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-sky-500/50 bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 text-xs font-semibold transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            {syncing ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : authUser ? (
              <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {authUser
              ? lang === 'de'
                ? `Scores synchronisieren (${completedLocalMissions.length})`
                : `Sync Scores (${completedLocalMissions.length})`
              : lang === 'de'
              ? 'Mit Gmail Scores posten'
              : 'Sign in with Gmail to Post'}
          </button>
        </div>
      </div>

      {syncNotice && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{syncNotice}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300"
        >
          {lang === 'de'
            ? 'Rangliste konnte gerade nicht geladen werden.'
            : 'Could not load leaderboard scores right now.'}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1526] p-6 text-center text-xs font-mono text-slate-500 dark:text-slate-400">
          {lang === 'de' ? 'Lade Top-Scores aus Firestore…' : 'Loading top scores from Firestore…'}
        </div>
      ) : filteredScores.length === 0 ? (
        <div
          data-testid="leaderboard-empty-state"
          className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0D1526] p-6 text-center space-y-1.5"
        >
          <p className="text-sm font-display font-semibold text-slate-800 dark:text-slate-200">
            {selectedMissionId === 'all'
              ? lang === 'de'
                ? 'Noch keine Cloud-Missions-Scores eingetragen'
                : 'No mission scores posted yet'
              : lang === 'de'
              ? 'Noch kein Eintrag für diese Mission'
              : 'No scores recorded for this mission yet'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {lang === 'de'
              ? 'Schließe eine Mission ab und melde dich mit Gmail an, um als Erster auf Platz #1 zu erscheinen.'
              : 'Complete a mission and sign in with Gmail to claim the #1 spot on the global board.'}
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-x-auto bg-slate-50 dark:bg-[#0D1526]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-3 w-12">#</th>
                <th className="py-2.5 px-3">{lang === 'de' ? 'Spieler' : 'Player'}</th>
                <th className="py-2.5 px-3">{lang === 'de' ? 'Mission' : 'Mission'}</th>
                <th className="py-2.5 px-3">{lang === 'de' ? 'Sterne' : 'Stars'}</th>
                <th className="py-2.5 px-3 text-right">Trust</th>
                <th className="py-2.5 px-3 text-right">{lang === 'de' ? 'Score' : 'Score'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
              {filteredScores.map((entry, idx) => {
                const isMe = authUser?.uid === entry.uid;
                return (
                  <tr
                    key={entry.id}
                    className={
                      isMe
                        ? 'bg-sky-500/10 text-slate-900 dark:text-slate-100'
                        : 'text-slate-800 dark:text-slate-200'
                    }
                  >
                    <td className="py-2.5 px-3 font-mono font-bold tabular-nums text-slate-500 dark:text-slate-400">
                      {idx === 0 ? (
                        <span className="text-amber-500">#1</span>
                      ) : (
                        `#${idx + 1}`
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-medium">
                      <span>{entry.displayName}</span>
                      {isMe && (
                        <span className="ml-1.5 text-[10px] font-mono text-sky-600 dark:text-sky-400">
                          ({lang === 'de' ? 'Du' : 'You'})
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300 max-w-[240px] truncate">
                      {entry.missionTitle}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className="inline-flex items-center gap-0.5"
                        aria-label={`${entry.stars} / 3 stars`}
                      >
                        {[1, 2, 3].map((n) => (
                          <Star
                            key={n}
                            className={`w-3.5 h-3.5 ${
                              n <= entry.stars
                                ? 'text-amber-400 fill-amber-400'
                                : 'text-slate-300 dark:text-slate-700'
                            }`}
                          />
                        ))}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {entry.trustScore}/100
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-sky-700 dark:text-sky-400">
                      {entry.score.toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
