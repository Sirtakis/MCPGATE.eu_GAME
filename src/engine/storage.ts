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
}

const STORAGE_KEY = 'gateway_academy_progress_v1';

export function detectBrowserLanguage(): Language {
  if (typeof navigator !== 'undefined' && navigator.language) {
    return navigator.language.toLowerCase().startsWith('de') ? 'de' : 'en';
  }
  return 'en';
}

export function createDefaultProgress(): PlayerProgress {
  return {
    version: 1,
    language: detectBrowserLanguage(),
    theme: 'dark',
    muted: false,
    trustScore: 50,
    missions: {},
    badges: [],
    unlockedGlossary: ['tenant', 'principal'],
  };
}

export function loadProgress(): PlayerProgress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProgress();
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
    return {
      ...createDefaultProgress(),
      ...parsed,
      missions: parsed.missions ?? {},
      badges: Array.isArray(parsed.badges) ? parsed.badges : [],
      unlockedGlossary: Array.isArray(parsed.unlockedGlossary)
        ? parsed.unlockedGlossary
        : ['tenant', 'principal'],
    };
  } catch {
    return createDefaultProgress();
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
    return {
      ok: true,
      progress: {
        ...createDefaultProgress(),
        ...parsed,
        missions: parsed.missions ?? {},
        badges: Array.isArray(parsed.badges) ? parsed.badges : [],
        unlockedGlossary: Array.isArray(parsed.unlockedGlossary)
          ? parsed.unlockedGlossary
          : ['tenant', 'principal'],
      },
    };
  } catch {
    return { ok: false, error: 'Could not parse JSON.' };
  }
}
