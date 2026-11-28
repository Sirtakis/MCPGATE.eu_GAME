import test from 'node:test';
import assert from 'node:assert/strict';
import { computePlayerStats } from './progression';
import {
  createDefaultProgress,
  diffCalendarDays,
  getActiveMissionStreak,
  recordDailyLogin,
  recordMissionCompletionDay,
  toLocalDateKey,
} from './storage';
import { ALL_MISSIONS } from '../content/missions';

test('computePlayerStats returns baseline Trainee rank and 0 earned badges for fresh progress', () => {
  const progress = createDefaultProgress();
  const stats = computePlayerStats(progress, ALL_MISSIONS);

  assert.equal(stats.rank.id, 'trainee');
  assert.equal(stats.nextRank?.id, 'operator');
  assert.equal(stats.completedMissions, 0);
  assert.equal(stats.totalMissions, 21);
  assert.equal(stats.totalStars, 0);
  assert.equal(stats.maxStars, 63);
  assert.equal(stats.earnedBadgeCount, 0);
  assert.equal(stats.totalBadgeCount, 6);
  assert.equal(stats.missionStreak, 0);
  assert.equal(stats.longestMissionStreak, 0);
  assert.equal(stats.completedMissionToday, false);
  assert.equal(stats.tracks.intro.total, 1);
  assert.equal(stats.tracks.admin.total, 11);
  assert.equal(stats.tracks.dev.total, 8);
  assert.equal(stats.tracks.final.total, 1);
  assert.equal(stats.badges.every((b) => !b.earned), true);
  assert.equal(stats.badges.every((b) => Boolean(b.missionId)), true);
});

test('computePlayerStats promotes rank, aggregates track stars, and marks earned badges accurately', () => {
  const progress = createDefaultProgress();
  progress.trustScore = 84;
  progress.badges = ['default_deny', 'four_eyes', 'clean_client'];
  progress.missions = {
    'intro-what-is-mcp': { completed: true, stars: 3, hintsUsed: 0 },
    'admin-1-first-light': { completed: true, stars: 3, hintsUsed: 0 },
    'admin-2-who-goes-there': { completed: true, stars: 2, hintsUsed: 1 },
    'admin-3-nobody-home': { completed: true, stars: 3, hintsUsed: 0 },
    'admin-4-the-rulebook': { completed: true, stars: 3, hintsUsed: 0 },
    'admin-5-dry-run': { completed: true, stars: 2, hintsUsed: 1 },
    'admin-6-masquerade': { completed: true, stars: 3, hintsUsed: 0 },
    'admin-7-two-keys': { completed: true, stars: 3, hintsUsed: 0 },
    'dev-1-handshake': { completed: true, stars: 3, hintsUsed: 0 },
    'dev-4-write-client': { completed: true, stars: 3, hintsUsed: 0 },
  };

  const stats = computePlayerStats(progress, ALL_MISSIONS);

  assert.equal(stats.rank.id, 'engineer');
  assert.equal(stats.nextRank?.id, 'architect');
  assert.equal(stats.completedMissions, 10);
  assert.equal(stats.totalStars, 28);
  assert.equal(stats.threeStarCount, 8);
  assert.equal(stats.earnedBadgeCount, 3);
  assert.equal(stats.tracks.intro.completed, 1);
  assert.equal(stats.tracks.admin.completed, 7);
  assert.equal(stats.tracks.admin.stars, 19);
  assert.equal(stats.tracks.dev.completed, 2);
  assert.equal(stats.tracks.dev.stars, 6);

  const defaultDeny = stats.badges.find((b) => b.badge.id === 'default_deny');
  const canaryKeeper = stats.badges.find((b) => b.badge.id === 'canary_keeper');
  assert.equal(defaultDeny?.earned, true);
  assert.equal(canaryKeeper?.earned, false);
  assert.equal(canaryKeeper?.missionLabel, 'CR-08');
});

test('computePlayerStats reaches Principal Security Architect when campaign mastery thresholds are met', () => {
  const progress = createDefaultProgress();
  progress.badges = [
    'default_deny',
    'four_eyes',
    'canary_keeper',
    'chain_of_custody',
    'clean_client',
    'least_privilege',
  ];
  for (const m of ALL_MISSIONS.slice(0, 19)) {
    progress.missions[m.id] = { completed: true, stars: 3, hintsUsed: 0 };
  }

  const stats = computePlayerStats(progress, ALL_MISSIONS);
  assert.equal(stats.rank.id, 'architect');
  assert.equal(stats.nextRank, null);
  assert.equal(stats.earnedBadgeCount, 6);
});

test('recordDailyLogin tracks consecutive days, ignores same-day repeats, and resets after missed days', () => {
  const day1 = new Date(2026, 11, 30, 9, 0, 0); // 2026-12-30
  const day1Later = new Date(2026, 11, 30, 22, 30, 0); // 2026-12-30
  const day2 = new Date(2026, 11, 31, 8, 15, 0); // 2026-12-31
  const day3 = new Date(2027, 0, 1, 10, 0, 0); // 2027-01-01 (year rollover)
  const day6 = new Date(2027, 0, 4, 11, 0, 0); // missed 2 days
  const clockSkewBack = new Date(2027, 0, 3, 11, 0, 0);

  assert.equal(toLocalDateKey(day1), '2026-12-30');
  assert.equal(diffCalendarDays('2026-12-31', '2027-01-01'), 1);

  let progress = createDefaultProgress(day1);
  assert.equal(progress.dailyStreak, 1);
  assert.equal(progress.longestStreak, 1);
  assert.equal(progress.lastLoginDate, '2026-12-30');

  // Same-day repeat login does not double-increment
  progress = recordDailyLogin(progress, day1Later);
  assert.equal(progress.dailyStreak, 1);
  assert.equal(progress.longestStreak, 1);

  // Next day increments streak to 2
  progress = recordDailyLogin(progress, day2);
  assert.equal(progress.dailyStreak, 2);
  assert.equal(progress.longestStreak, 2);
  assert.equal(progress.lastLoginDate, '2026-12-31');

  // Year boundary consecutive day increments streak to 3
  progress = recordDailyLogin(progress, day3);
  assert.equal(progress.dailyStreak, 3);
  assert.equal(progress.longestStreak, 3);
  assert.equal(progress.lastLoginDate, '2027-01-01');

  // Missed days reset dailyStreak to 1 while preserving longestStreak = 3
  progress = recordDailyLogin(progress, day6);
  assert.equal(progress.dailyStreak, 1);
  assert.equal(progress.longestStreak, 3);
  assert.equal(progress.lastLoginDate, '2027-01-04');

  // Backward clock skew does not reset or corrupt streak
  const skewed = recordDailyLogin(progress, clockSkewBack);
  assert.equal(skewed.dailyStreak, 1);
  assert.equal(skewed.longestStreak, 3);

  const stats = computePlayerStats(progress, ALL_MISSIONS, day6);
  assert.equal(stats.dailyStreak, 1);
  assert.equal(stats.longestStreak, 3);
  assert.equal(stats.lastLoginDate, '2027-01-04');
});

test('recordMissionCompletionDay tracks consecutive mission days, at-risk state, and resets after gap', () => {
  const day1 = new Date(2026, 10, 26, 10, 0, 0);
  const day1Evening = new Date(2026, 10, 26, 21, 0, 0);
  const day2Morning = new Date(2026, 10, 27, 9, 0, 0);
  const day3 = new Date(2026, 10, 28, 12, 0, 0);
  const day5 = new Date(2026, 10, 30, 12, 0, 0);

  let progress = createDefaultProgress(day1);
  assert.deepEqual(getActiveMissionStreak(progress, day1), {
    activeStreak: 0,
    longestStreak: 0,
    completedToday: false,
    atRisk: false,
  });

  // First mission completed on Day 1
  progress = recordMissionCompletionDay(progress, day1);
  assert.equal(progress.missionStreak, 1);
  assert.equal(progress.longestMissionStreak, 1);
  assert.equal(progress.lastMissionCompletedDate, '2026-11-26');

  // Second mission same day does not double-increment
  progress = recordMissionCompletionDay(progress, day1Evening);
  assert.equal(progress.missionStreak, 1);

  // On Day 2 before completing a mission, streak is alive & atRisk
  const day2Before = computePlayerStats(progress, ALL_MISSIONS, day2Morning);
  assert.equal(day2Before.missionStreak, 1);
  assert.equal(day2Before.completedMissionToday, false);
  assert.equal(day2Before.missionStreakAtRisk, true);

  // Completing a mission on Day 2 increments to 2
  progress = recordMissionCompletionDay(progress, day2Morning);
  assert.equal(progress.missionStreak, 2);
  assert.equal(progress.longestMissionStreak, 2);

  // Completing a mission on Day 3 increments to 3
  progress = recordMissionCompletionDay(progress, day3);
  assert.equal(progress.missionStreak, 3);
  assert.equal(progress.longestMissionStreak, 3);
  const day3Stats = computePlayerStats(progress, ALL_MISSIONS, day3);
  assert.equal(day3Stats.missionStreak, 3);
  assert.equal(day3Stats.completedMissionToday, true);
  assert.equal(day3Stats.missionStreakAtRisk, false);

  // Skipping Day 4 expires active streak on Day 5 while keeping longestMissionStreak = 3
  const day5Before = computePlayerStats(progress, ALL_MISSIONS, day5);
  assert.equal(day5Before.missionStreak, 0);
  assert.equal(day5Before.longestMissionStreak, 3);
  assert.equal(day5Before.completedMissionToday, false);

  // Completing a mission on Day 5 restarts at 1 while preserving best = 3
  progress = recordMissionCompletionDay(progress, day5);
  assert.equal(progress.missionStreak, 1);
  assert.equal(progress.longestMissionStreak, 3);
  assert.equal(progress.lastMissionCompletedDate, '2026-11-30');
});
