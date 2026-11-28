import test from 'node:test';
import assert from 'node:assert/strict';
import { computePlayerStats } from './progression';
import { createDefaultProgress } from './storage';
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
