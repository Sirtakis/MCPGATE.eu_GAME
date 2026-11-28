import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARENA_INCIDENTS,
  addPlayerToRoom,
  advanceRoomRound,
  appendChatMessageIdempotent,
  computeNextCareerStats,
  computeRankTitle,
  computeRoundScore,
  createRoomState,
  getIncidentById,
  getRankedStandings,
  getShuffledOptions,
  removePlayerFromRoom,
  revealRoundInRoom,
  sanitizeCallsign,
  startMatchInRoom,
  submitAnswerInRoom,
  validateRoomConfig,
} from './arenaEngine';

test('callsign validation rejects empty/short/overlong values and trims valid names', () => {
  assert.equal(sanitizeCallsign('').ok, false);
  assert.equal(sanitizeCallsign('A').ok, false);
  assert.equal(sanitizeCallsign('x'.repeat(25)).ok, false);
  const ok = sanitizeCallsign('  Alice   Free  ');
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.value, 'Alice Free');
});

test('room tier enforcement restricts private rooms and custom rounds to Gmail users', () => {
  const freePrivate = validateRoomConfig('free', { visibility: 'private', totalRounds: 5 });
  assert.equal(freePrivate.ok, false);

  const freeCustomRounds = validateRoomConfig('free', { visibility: 'public', totalRounds: 7 });
  assert.equal(freeCustomRounds.ok, false);

  const freePublic = validateRoomConfig('free', { roomName: 'Open Blitz', visibility: 'public', totalRounds: 5 });
  assert.equal(freePublic.ok, true);

  const gmailPrivate = validateRoomConfig('gmail', { roomName: 'VIP Shift', visibility: 'private', totalRounds: 7 });
  assert.equal(gmailPrivate.ok, true);
  if (gmailPrivate.ok) {
    assert.equal(gmailPrivate.config.visibility, 'private');
    assert.equal(gmailPrivate.config.totalRounds, 7);
    assert.equal(gmailPrivate.config.maxPlayers, 8);
  }
});

test('scoring rewards speed and streak while wrong answers yield 0', () => {
  assert.equal(computeRoundScore(false, 18000, 20000, 3), 0);
  assert.equal(computeRoundScore(true, 20000, 20000, 0), 200);
  assert.equal(computeRoundScore(true, 10000, 20000, 2), 200); // 100 + 50 + 50
  assert.equal(computeRoundScore(true, 0, 20000, 10), 250); // capped streak bonus 6 * 25 = 150
});

test('full multi-user match progression with Free and Gmail players computes standings and career stats', () => {
  const cfgRes = validateRoomConfig('gmail', { roomName: 'Acme Mixed Room', visibility: 'public', totalRounds: 3 });
  assert.equal(cfgRes.ok, true);
  if (!cfgRes.ok) return;

  const room = createRoomState(
    'AC-99AA',
    cfgRes.config,
    { clientId: 'c1', displayName: 'MaraGmail', tier: 'gmail', uid: 'uid_mara' },
    1000,
  );
  const joinRes = addPlayerToRoom(room, { clientId: 'c2', displayName: 'FreeGuest', tier: 'free' });
  assert.equal(joinRes.ok, true);
  assert.equal(room.players.length, 2);

  // Idempotent chat
  const added1 = appendChatMessageIdempotent(room, {
    id: 'm1',
    clientId: 'c2',
    senderName: 'FreeGuest',
    tier: 'free',
    text: 'Ready!',
    timestamp: 1100,
  });
  const addedDup = appendChatMessageIdempotent(room, {
    id: 'm1',
    clientId: 'c2',
    senderName: 'FreeGuest',
    tier: 'free',
    text: 'Ready!',
    timestamp: 1100,
  });
  assert.equal(added1, true);
  assert.equal(addedDup, false);
  assert.equal(room.chat.length, 1);

  // Start match (3 rounds)
  const startRes = startMatchInRoom(room, 2000, () => 0.1);
  assert.equal(startRes.ok, true);
  assert.equal(room.phase, 'question');
  assert.equal(room.incidentIds.length, 3);

  for (let r = 0; r < 3; r++) {
    const inc = getIncidentById(room.incidentIds[r])!;
    assert.ok(inc);
    const wrongOpt = inc.options.find((o) => o.id !== inc.correctOptionId)!;
    const ans1 = submitAnswerInRoom(room, 'c1', inc.correctOptionId, 3000 + r * 30000);
    assert.equal(ans1.ok, true);
    if (ans1.ok) assert.equal(ans1.allAnswered, false);

    const ans2 = submitAnswerInRoom(room, 'c2', r === 0 ? inc.correctOptionId : wrongOpt.id, 6000 + r * 30000);
    assert.equal(ans2.ok, true);
    if (ans2.ok) assert.equal(ans2.allAnswered, true);

    revealRoundInRoom(room, 6500 + r * 30000);
    assert.equal(room.phase, 'reveal');

    const nextPhase = advanceRoomRound(room, 12000 + r * 30000);
    assert.equal(nextPhase, r < 2 ? 'question' : 'finished');
  }

  const standings = getRankedStandings(room);
  assert.equal(standings[0].displayName, 'MaraGmail');
  assert.equal(standings[0].placement, 1);
  assert.equal(standings[0].correctCount, 3);
  assert.equal(standings[1].displayName, 'FreeGuest');
  assert.equal(standings[1].placement, 2);
  assert.ok(standings[0].score > standings[1].score);

  // Career stats update stays inside blueprint boundaries
  const { next } = computeNextCareerStats(
    {
      rating: 1000,
      wins: 0,
      matchesPlayed: 0,
      bestScore: 0,
      totalPoints: 0,
      accuracyPct: 0,
      rankTitle: 'Analyst',
    },
    {
      score: standings[0].score,
      placement: 1,
      playerCount: 2,
      correctCount: 3,
      totalRounds: 3,
    },
  );
  assert.equal(next.matchesPlayed, 1);
  assert.equal(next.wins, 1);
  assert.equal(next.accuracyPct, 100);
  assert.ok(next.rating > 1000);
  assert.equal(computeRankTitle(1500), 'Sentinel');

  // Host reassignment on leave
  removePlayerFromRoom(room, 'c1');
  assert.equal(room.players.length, 1);
  assert.equal(room.players[0].isHost, true);
});

test('all arena incidents have valid correctOptionId and bilingual text', () => {
  assert.ok(ARENA_INCIDENTS.length >= 10);
  const positions = new Set<number>();
  for (const inc of ARENA_INCIDENTS) {
    assert.equal(inc.options.length, 4);
    assert.ok(inc.options.some((o) => o.id === inc.correctOptionId));
    assert.ok(inc.prompt.en.length > 10 && inc.prompt.de.length > 10);
    const shuffled = getShuffledOptions(inc.options, `AC-TEST:${inc.id}`);
    assert.equal(shuffled.length, 4);
    positions.add(shuffled.findIndex((o) => o.id === inc.correctOptionId));
  }
  assert.ok(positions.size >= 3, 'correct options should be distributed across multiple positions');
});
