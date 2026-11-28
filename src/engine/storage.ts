import { Language, ThemeMode } from './types';

export type BadgeId =
  | 'default_deny'
  | 'four_eyes'
  | 'canary_keeper'
  | 'chain_of_custody'
  | 'clean_client'
  | 'least_privilege';

export interface MissionProgressRecord {
  completed: boolean;
  stars: 1 | 2 | 3;
  bestTimeSec?: number;
  hintsUsed: number;
}

export interface DailyChallengeCompletionRecord {
  challengeId: string;
  completedAt: string;
  bonusAwarded: number;
}

export interface PlayerProgress {
  version: number;
  language: Language;
  theme: ThemeMode;
  muted: boolean;
  trustScore: number; // 0..100
  missions: Record<string, MissionProgressRecord>;
  badges: BadgeId[];
  unlockedGlossary: string[];
  nightShiftBestScore?: number;
  dailyStreak: number;
  longestStreak: number;
  lastLoginDate: string | null; // Local calendar date YYYY-MM-DD
  missionStreak: number;
  longestMissionStreak: number;
  lastMissionCompletedDate: string | null; // Local calendar date YYYY-MM-DD
  completedDailyChallenges: Record<string, DailyChallengeCompletionRecord>;
}

const STORAGE_KEY = 'gateway_academy_progress_v1';
const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function detectBrowserLanguage(): Language {
  if (typeof navigator !== 'undefined' && navigator.language) {
    return navigator.language.toLowerCase().startsWith('de') ? 'de' : 'en';
  }
  return 'en';
}

export function toLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function diffCalendarDays(prevKey: string, nextKey: string): number | null {
  const m1 = DATE_KEY_RE.exec(prevKey);
  const m2 = DATE_KEY_RE.exec(nextKey);
  if (!m1 || !m2) return null;
  const utc1 = Date.UTC(Number(m1[1]), Number(m1[2]) - 1, Number(m1[3]));
  const utc2 = Date.UTC(Number(m2[1]), Number(m2[2]) - 1, Number(m2[3]));
  return Math.round((utc2 - utc1) / 86_400_000);
}

export function recordDailyLogin(
  progress: PlayerProgress,
  now: Date = new Date(),
): PlayerProgress {
  const todayKey = toLocalDateKey(now);
  const prevStreak = Number.isFinite(progress.dailyStreak) && progress.dailyStreak > 0
    ? Math.floor(progress.dailyStreak)
    : 0;
  const prevLongest = Number.isFinite(progress.longestStreak) && progress.longestStreak > 0
    ? Math.floor(progress.longestStreak)
    : prevStreak;

  if (!progress.lastLoginDate) {
    const nextStreak = Math.max(1, prevStreak);
    return {
      ...progress,
      dailyStreak: nextStreak,
      longestStreak: Math.max(nextStreak, prevLongest),
      lastLoginDate: todayKey,
    };
  }

  const diff = diffCalendarDays(progress.lastLoginDate, todayKey);
  if (diff === null) {
    const nextStreak = Math.max(1, prevStreak);
    return {
      ...progress,
      dailyStreak: nextStreak,
      longestStreak: Math.max(nextStreak, prevLongest),
      lastLoginDate: todayKey,
    };
  }

  if (diff === 0) {
    const safeStreak = Math.max(1, prevStreak);
    return {
      ...progress,
      dailyStreak: safeStreak,
      longestStreak: Math.max(safeStreak, prevLongest),
      lastLoginDate: todayKey,
    };
  }

  if (diff === 1) {
    const nextStreak = Math.max(1, prevStreak) + 1;
    return {
      ...progress,
      dailyStreak: nextStreak,
      longestStreak: Math.max(nextStreak, prevLongest),
      lastLoginDate: todayKey,
    };
  }

  if (diff < 0) {
    // System clock moved backward; preserve streak without penalizing
    const safeStreak = Math.max(1, prevStreak);
    return {
      ...progress,
      dailyStreak: safeStreak,
      longestStreak: Math.max(safeStreak, prevLongest),
    };
  }

  // Missed one or more calendar days: start a fresh streak today
  return {
    ...progress,
    dailyStreak: 1,
    longestStreak: Math.max(1, prevLongest),
    lastLoginDate: todayKey,
  };
}

export function recordMissionCompletionDay(
  progress: PlayerProgress,
  now: Date = new Date(),
): PlayerProgress {
  const todayKey = toLocalDateKey(now);
  const prevStreak =
    Number.isFinite(progress.missionStreak) && progress.missionStreak > 0
      ? Math.floor(progress.missionStreak)
      : 0;
  const prevLongest =
    Number.isFinite(progress.longestMissionStreak) && progress.longestMissionStreak > 0
      ? Math.floor(progress.longestMissionStreak)
      : prevStreak;

  if (!progress.lastMissionCompletedDate) {
    const nextStreak = 1;
    return {
      ...progress,
      missionStreak: nextStreak,
      longestMissionStreak: Math.max(nextStreak, prevLongest),
      lastMissionCompletedDate: todayKey,
    };
  }

  const diff = diffCalendarDays(progress.lastMissionCompletedDate, todayKey);
  if (diff === null) {
    return {
      ...progress,
      missionStreak: 1,
      longestMissionStreak: Math.max(1, prevLongest),
      lastMissionCompletedDate: todayKey,
    };
  }

  if (diff === 0) {
    const safeStreak = Math.max(1, prevStreak);
    return {
      ...progress,
      missionStreak: safeStreak,
      longestMissionStreak: Math.max(safeStreak, prevLongest),
      lastMissionCompletedDate: todayKey,
    };
  }

  if (diff === 1) {
    const nextStreak = Math.max(1, prevStreak) + 1;
    return {
      ...progress,
      missionStreak: nextStreak,
      longestMissionStreak: Math.max(nextStreak, prevLongest),
      lastMissionCompletedDate: todayKey,
    };
  }

  if (diff < 0) {
    const safeStreak = Math.max(1, prevStreak);
    return {
      ...progress,
      missionStreak: safeStreak,
      longestMissionStreak: Math.max(safeStreak, prevLongest),
    };
  }

  // Missed one or more calendar days since last mission completion: restart at 1 today
  return {
    ...progress,
    missionStreak: 1,
    longestMissionStreak: Math.max(1, prevLongest),
    lastMissionCompletedDate: todayKey,
  };
}

export interface MissionStreakStatus {
  activeStreak: number;
  longestStreak: number;
  completedToday: boolean;
  atRisk: boolean;
}

export function getActiveMissionStreak(
  progress: PlayerProgress,
  now: Date = new Date(),
): MissionStreakStatus {
  const storedStreak =
    Number.isFinite(progress.missionStreak) && progress.missionStreak > 0
      ? Math.floor(progress.missionStreak)
      : 0;
  const longestStreak = Math.max(
    storedStreak,
    Number.isFinite(progress.longestMissionStreak) && progress.longestMissionStreak > 0
      ? Math.floor(progress.longestMissionStreak)
      : 0,
  );

  if (!progress.lastMissionCompletedDate || storedStreak === 0) {
    return {
      activeStreak: 0,
      longestStreak,
      completedToday: false,
      atRisk: false,
    };
  }

  const todayKey = toLocalDateKey(now);
  const diff = diffCalendarDays(progress.lastMissionCompletedDate, todayKey);
  if (diff === null) {
    return { activeStreak: 0, longestStreak, completedToday: false, atRisk: false };
  }
  if (diff === 0) {
    return {
      activeStreak: storedStreak,
      longestStreak,
      completedToday: true,
      atRisk: false,
    };
  }
  if (diff === 1) {
    return {
      activeStreak: storedStreak,
      longestStreak,
      completedToday: false,
      atRisk: true,
    };
  }
  if (diff < 0) {
    return {
      activeStreak: storedStreak,
      longestStreak,
      completedToday: false,
      atRisk: false,
    };
  }
  return {
    activeStreak: 0,
    longestStreak,
    completedToday: false,
    atRisk: false,
  };
}

export function createDefaultProgress(now: Date = new Date()): PlayerProgress {
  return {
    version: 1,
    language: detectBrowserLanguage(),
    theme: 'dark',
    muted: false,
    trustScore: 50,
    missions: {},
    badges: [],
    unlockedGlossary: ['tenant', 'principal'],
    dailyStreak: 1,
    longestStreak: 1,
    lastLoginDate: toLocalDateKey(now),
    missionStreak: 0,
    longestMissionStreak: 0,
    lastMissionCompletedDate: null,
    completedDailyChallenges: {},
  };
}

function normalizeDailyChallenges(
  raw: unknown,
): Record<string, DailyChallengeCompletionRecord> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, DailyChallengeCompletionRecord> = {};
  for (const [dateKey, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (!DATE_KEY_RE.test(dateKey) || !entry || typeof entry !== 'object') continue;
    const obj = entry as Partial<DailyChallengeCompletionRecord>;
    if (typeof obj.challengeId === 'string' && typeof obj.bonusAwarded === 'number') {
      result[dateKey] = {
        challengeId: obj.challengeId,
        completedAt: typeof obj.completedAt === 'string' ? obj.completedAt : dateKey,
        bonusAwarded: Math.max(0, Math.min(25, Math.round(obj.bonusAwarded))),
      };
    }
  }
  return result;
}

export function loadProgress(now: Date = new Date()): PlayerProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProgress(now);
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
    const missionStreak =
      typeof parsed.missionStreak === 'number' && parsed.missionStreak >= 0
        ? Math.floor(parsed.missionStreak)
        : 0;
    const longestMissionStreak = Math.max(
      missionStreak,
      typeof parsed.longestMissionStreak === 'number' && parsed.longestMissionStreak >= 0
        ? Math.floor(parsed.longestMissionStreak)
        : 0,
    );
    const normalized: PlayerProgress = {
      ...createDefaultProgress(now),
      ...parsed,
      missions: parsed.missions ?? {},
      badges: Array.isArray(parsed.badges) ? parsed.badges : [],
      unlockedGlossary: Array.isArray(parsed.unlockedGlossary)
        ? parsed.unlockedGlossary
        : ['tenant', 'principal'],
      dailyStreak:
        typeof parsed.dailyStreak === 'number' && parsed.dailyStreak >= 0
          ? Math.floor(parsed.dailyStreak)
          : 0,
      longestStreak:
        typeof parsed.longestStreak === 'number' && parsed.longestStreak >= 0
          ? Math.floor(parsed.longestStreak)
          : 0,
      lastLoginDate:
        typeof parsed.lastLoginDate === 'string' && DATE_KEY_RE.test(parsed.lastLoginDate)
          ? parsed.lastLoginDate
          : null,
      missionStreak,
      longestMissionStreak,
      lastMissionCompletedDate:
        typeof parsed.lastMissionCompletedDate === 'string' &&
        DATE_KEY_RE.test(parsed.lastMissionCompletedDate)
          ? parsed.lastMissionCompletedDate
          : null,
      completedDailyChallenges: normalizeDailyChallenges(parsed.completedDailyChallenges),
    };
    return recordDailyLogin(normalized, now);
  } catch {
    return createDefaultProgress(now);
  }
}

export function saveProgress(progress: PlayerProgress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore quota/storage errors in private browsing
  }
}

export function exportProgressJson(progress: PlayerProgress): string {
  return JSON.stringify(progress, null, 2);
}

export function importProgressJson(jsonText: string): { ok: boolean; progress?: PlayerProgress; error?: string } {
  try {
    const parsed = JSON.parse(jsonText) as Partial<PlayerProgress>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.trustScore !== 'number') {
      return { ok: false, error: 'Invalid progress JSON structure.' };
    }
    const base = createDefaultProgress();
    const dailyStreak =
      typeof parsed.dailyStreak === 'number' && parsed.dailyStreak >= 1
        ? Math.floor(parsed.dailyStreak)
        : base.dailyStreak;
    const longestStreak =
      typeof parsed.longestStreak === 'number' && parsed.longestStreak >= dailyStreak
        ? Math.floor(parsed.longestStreak)
        : Math.max(dailyStreak, base.longestStreak);
    const lastLoginDate =
      typeof parsed.lastLoginDate === 'string' && DATE_KEY_RE.test(parsed.lastLoginDate)
        ? parsed.lastLoginDate
        : base.lastLoginDate;
    const missionStreak =
      typeof parsed.missionStreak === 'number' && parsed.missionStreak >= 0
        ? Math.floor(parsed.missionStreak)
        : 0;
    const longestMissionStreak = Math.max(
      missionStreak,
      typeof parsed.longestMissionStreak === 'number' && parsed.longestMissionStreak >= 0
        ? Math.floor(parsed.longestMissionStreak)
        : 0,
    );
    const lastMissionCompletedDate =
      typeof parsed.lastMissionCompletedDate === 'string' &&
      DATE_KEY_RE.test(parsed.lastMissionCompletedDate)
        ? parsed.lastMissionCompletedDate
        : null;

    return {
      ok: true,
      progress: recordDailyLogin({
        ...base,
        ...parsed,
        missions: parsed.missions ?? {},
        badges: Array.isArray(parsed.badges) ? parsed.badges : [],
        unlockedGlossary: Array.isArray(parsed.unlockedGlossary)
          ? parsed.unlockedGlossary
          : ['tenant', 'principal'],
        dailyStreak,
        longestStreak,
        lastLoginDate,
        missionStreak,
        longestMissionStreak,
        lastMissionCompletedDate,
        completedDailyChallenges: normalizeDailyChallenges(parsed.completedDailyChallenges),
      }),
    };
  } catch {
    return { ok: false, error: 'Could not parse JSON.' };
  }
}
