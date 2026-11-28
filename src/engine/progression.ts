import { BADGES, BadgeDef } from '../content/i18n';
import { MissionDefinition } from '../content/missions/types';
import { BadgeId, PlayerProgress, getActiveMissionStreak } from './storage';
import { Language } from './types';

export interface RankTier {
  id: 'trainee' | 'operator' | 'engineer' | 'architect';
  title: Record<Language, string>;
  minCompleted: number;
  minBadges: number;
}

export const RANK_TIERS: RankTier[] = [
  {
    id: 'trainee',
    title: { de: 'Sicherheits-Trainee', en: 'Security Trainee' },
    minCompleted: 0,
    minBadges: 0,
  },
  {
    id: 'operator',
    title: { de: 'Gateway-Operator', en: 'Gateway Operator' },
    minCompleted: 4,
    minBadges: 1,
  },
  {
    id: 'engineer',
    title: { de: 'MCP Security Engineer', en: 'MCP Security Engineer' },
    minCompleted: 10,
    minBadges: 3,
  },
  {
    id: 'architect',
    title: { de: 'Principal Security Architect', en: 'Principal Security Architect' },
    minCompleted: 18,
    minBadges: 5,
  },
];

export interface BadgeDashboardItem {
  badge: BadgeDef;
  earned: boolean;
  missionId?: string;
  missionLabel?: string;
  unlockRequirement: Record<Language, string>;
}

export interface TrackProgressSummary {
  completed: number;
  total: number;
  stars: number;
  maxStars: number;
}

export interface PlayerDashboardStats {
  rank: RankTier;
  nextRank: RankTier | null;
  completedMissions: number;
  totalMissions: number;
  totalStars: number;
  maxStars: number;
  threeStarCount: number;
  trustScore: number;
  earnedBadgeCount: number;
  totalBadgeCount: number;
  glossaryUnlockedCount: number;
  dailyStreak: number;
  longestStreak: number;
  lastLoginDate: string | null;
  missionStreak: number;
  longestMissionStreak: number;
  completedMissionToday: boolean;
  missionStreakAtRisk: boolean;
  lastMissionCompletedDate: string | null;
  dailyChallengesCompletedCount: number;
  tracks: {
    intro: TrackProgressSummary;
    admin: TrackProgressSummary;
    dev: TrackProgressSummary;
    final: TrackProgressSummary;
  };
  badges: BadgeDashboardItem[];
}

const BADGE_UNLOCK_COPY: Record<BadgeId, Record<Language, string>> = {
  default_deny: {
    de: 'CR-04 · The Rulebook abschließen',
    en: 'Complete CR-04 · The Rulebook',
  },
  four_eyes: {
    de: 'CR-07 · Two Keys abschließen',
    en: 'Complete CR-07 · Two Keys',
  },
  canary_keeper: {
    de: 'CR-08 · Canary in the Coal Mine abschließen',
    en: 'Complete CR-08 · Canary in the Coal Mine',
  },
  chain_of_custody: {
    de: 'CR-11 · Chain of Custody abschließen',
    en: 'Complete CR-11 · Chain of Custody',
  },
  clean_client: {
    de: 'DL-04 · Write the Client abschließen',
    en: 'Complete DL-04 · Write the Client',
  },
  least_privilege: {
    de: 'CR-01 abschließen oder 3+ Missionen mit 3 Sternen lösen',
    en: 'Complete CR-01 or earn 3 stars on 3+ missions',
  },
};

export function computePlayerStats(
  progress: PlayerProgress,
  allMissions: MissionDefinition[],
  now: Date = new Date(),
): PlayerDashboardStats {
  const tracks = {
    intro: { completed: 0, total: 0, stars: 0, maxStars: 0 },
    admin: { completed: 0, total: 0, stars: 0, maxStars: 0 },
    dev: { completed: 0, total: 0, stars: 0, maxStars: 0 },
    final: { completed: 0, total: 0, stars: 0, maxStars: 0 },
  };

  let completedMissions = 0;
  let totalStars = 0;
  let threeStarCount = 0;

  for (const m of allMissions) {
    const bucket = tracks[m.track];
    bucket.total += 1;
    bucket.maxStars += 3;

    const rec = progress.missions[m.id];
    if (rec?.completed) {
      completedMissions += 1;
      bucket.completed += 1;
      const stars = Math.max(0, Math.min(3, rec.stars ?? 0));
      totalStars += stars;
      bucket.stars += stars;
      if (stars === 3) {
        threeStarCount += 1;
      }
    }
  }

  const earnedSet = new Set<BadgeId>(progress.badges);
  const badges: BadgeDashboardItem[] = BADGES.map((badge) => {
    const sourceMission = allMissions.find((m) => m.awardBadge === badge.id);
    return {
      badge,
      earned: earnedSet.has(badge.id),
      missionId: sourceMission?.id,
      missionLabel: sourceMission ? `${sourceMission.numberLabel}` : undefined,
      unlockRequirement: BADGE_UNLOCK_COPY[badge.id],
    };
  });

  const earnedBadgeCount = badges.filter((b) => b.earned).length;

  let currentRankIdx = 0;
  for (let i = 0; i < RANK_TIERS.length; i++) {
    const tier = RANK_TIERS[i];
    if (completedMissions >= tier.minCompleted && earnedBadgeCount >= tier.minBadges) {
      currentRankIdx = i;
    }
  }

  const missionStreakStatus = getActiveMissionStreak(progress, now);
  const dailyChallengesCompletedCount = progress.completedDailyChallenges
    ? Object.keys(progress.completedDailyChallenges).length
    : 0;

  return {
    rank: RANK_TIERS[currentRankIdx],
    nextRank: currentRankIdx < RANK_TIERS.length - 1 ? RANK_TIERS[currentRankIdx + 1] : null,
    completedMissions,
    totalMissions: allMissions.length,
    totalStars,
    maxStars: allMissions.length * 3,
    threeStarCount,
    trustScore: Math.round(progress.trustScore),
    earnedBadgeCount,
    totalBadgeCount: BADGES.length,
    glossaryUnlockedCount: progress.unlockedGlossary.length,
    dailyStreak: Math.max(1, Math.floor(progress.dailyStreak || 1)),
    longestStreak: Math.max(
      Math.max(1, Math.floor(progress.dailyStreak || 1)),
      Math.floor(progress.longestStreak || 1),
    ),
    lastLoginDate: progress.lastLoginDate ?? null,
    missionStreak: missionStreakStatus.activeStreak,
    longestMissionStreak: missionStreakStatus.longestStreak,
    completedMissionToday: missionStreakStatus.completedToday,
    missionStreakAtRisk: missionStreakStatus.atRisk,
    lastMissionCompletedDate: progress.lastMissionCompletedDate ?? null,
    dailyChallengesCompletedCount,
    tracks,
    badges,
  };
}
