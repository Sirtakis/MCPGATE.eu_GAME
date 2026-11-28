import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAILY_CHALLENGES,
  createInitialChallengeSelections,
  evaluateDailyChallenge,
  getDailyChallengeForDate,
} from './dailyChallenge';

test('getDailyChallengeForDate is deterministic for a date and varies across dates', () => {
  const a1 = getDailyChallengeForDate('2026-11-28');
  const a2 = getDailyChallengeForDate('2026-11-28');
  assert.equal(a1.id, a2.id);

  const uniqueAcrossMonth = new Set<string>();
  for (let day = 1; day <= 28; day++) {
    const key = `2026-11-${String(day).padStart(2, '0')}`;
    uniqueAcrossMonth.add(getDailyChallengeForDate(key).id);
  }
  assert.ok(uniqueAcrossMonth.size >= 6, `Expected diverse daily rotation, got ${uniqueAcrossMonth.size}`);
});

test('all daily challenges default to insecure settings and pass only when all controls are hardened', () => {
  for (const challenge of DAILY_CHALLENGES) {
    assert.equal(challenge.controls.length, 3, `${challenge.id} must have 3 controls`);
    assert.ok(challenge.bonusTrustPoints >= 7 && challenge.bonusTrustPoints <= 10);

    const defaults = createInitialChallengeSelections(challenge);
    const defaultEval = evaluateDailyChallenge(challenge, defaults);
    assert.equal(defaultEval.passed, false, `${challenge.id} should not pass with default insecure config`);
    assert.equal(defaultEval.bonusTrustPoints, 0);

    // Partial configuration (first control fixed only) still fails
    const partial = { ...defaults, [challenge.controls[0].id]: challenge.controls[0].correctValue };
    const partialEval = evaluateDailyChallenge(challenge, partial);
    assert.equal(partialEval.passed, false);
    assert.equal(partialEval.correctCount, 1);
    assert.equal(partialEval.bonusTrustPoints, 0);

    // Full hardened configuration passes and awards full bonusTrustPoints
    const hardened: Record<string, string> = {};
    for (const c of challenge.controls) {
      hardened[c.id] = c.correctValue;
    }
    const passEval = evaluateDailyChallenge(challenge, hardened);
    assert.equal(passEval.passed, true);
    assert.equal(passEval.correctCount, 3);
    assert.equal(passEval.totalCount, 3);
    assert.equal(passEval.bonusTrustPoints, challenge.bonusTrustPoints);
  }
});
