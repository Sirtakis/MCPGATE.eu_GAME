import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Payload-First Security Rules Verification (Dirty Dozen + Eight Pillars)
 * Validates both the schema constraints and rules logic mirrored in DRAFT_firestore.rules / firestore.rules.
 */

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;
const VALID_ROOM_CODE_RE = /^[A-Z0-9-]+$/;
const VALID_RANK_TITLES = new Set(['Intern', 'Analyst', 'Architect', 'Sentinel']);

interface AuthCtx {
  uid: string;
  email: string;
  emailVerified: boolean;
}

const REQUEST_TIME = 'SERVER_TIMESTAMP';

function isValidId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && VALID_ID_RE.test(id);
}

function canCreatePlayerProfile(auth: AuthCtx | null, pathUid: string, data: Record<string, unknown>): boolean {
  if (!auth || !auth.emailVerified || auth.uid !== pathUid || !isValidId(pathUid)) return false;
  const required = [
    'uid', 'displayName', 'accountTier', 'isPublic', 'rating', 'wins',
    'matchesPlayed', 'bestScore', 'totalPoints', 'accuracyPct', 'rankTitle', 'createdAt', 'updatedAt',
  ];
  const keys = Object.keys(data);
  if (!required.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => required.includes(k))) return false;
  return (
    data.uid === pathUid &&
    data.uid === auth.uid &&
    typeof data.displayName === 'string' && data.displayName.length >= 2 && data.displayName.length <= 32 &&
    data.accountTier === 'gmail' &&
    data.isPublic === true &&
    typeof data.rating === 'number' && data.rating >= 500 && data.rating <= 4000 &&
    typeof data.wins === 'number' && data.wins >= 0 && data.wins <= 100000 &&
    typeof data.matchesPlayed === 'number' && data.matchesPlayed >= 0 && data.matchesPlayed <= 100000 &&
    data.wins <= data.matchesPlayed &&
    typeof data.bestScore === 'number' && data.bestScore >= 0 && data.bestScore <= 100000 &&
    typeof data.totalPoints === 'number' && data.totalPoints >= 0 && data.totalPoints <= 10000000 &&
    typeof data.accuracyPct === 'number' && data.accuracyPct >= 0 && data.accuracyPct <= 100 &&
    typeof data.rankTitle === 'string' && VALID_RANK_TITLES.has(data.rankTitle) &&
    data.createdAt === REQUEST_TIME &&
    data.updatedAt === REQUEST_TIME
  );
}

function canGetPlayerPrivate(auth: AuthCtx | null, pathUid: string): boolean {
  return Boolean(auth && auth.emailVerified && isValidId(pathUid) && auth.uid === pathUid);
}

function canCreatePlayerPrivate(auth: AuthCtx | null, pathUid: string, data: Record<string, unknown>): boolean {
  if (!canGetPlayerPrivate(auth, pathUid) || !auth) return false;
  const allowed = ['uid', 'email', 'photoUrl', 'createdAt', 'updatedAt'];
  const keys = Object.keys(data);
  if (!allowed.every((k) => keys.includes(k)) || !keys.every((k) => allowed.includes(k))) return false;
  return (
    data.uid === auth.uid &&
    data.email === auth.email &&
    typeof data.photoUrl === 'string' && data.photoUrl.length <= 512 &&
    data.createdAt === REQUEST_TIME &&
    data.updatedAt === REQUEST_TIME
  );
}

function canCreateMatchRecord(
  auth: AuthCtx | null,
  matchId: string,
  data: Record<string, unknown>,
  profileExists: boolean,
): boolean {
  if (!auth || !auth.emailVerified || !isValidId(matchId) || !profileExists) return false;
  const allowed = [
    'uid', 'roomCode', 'roomVisibility', 'score', 'placement', 'playerCount',
    'correctCount', 'totalRounds', 'ratingDelta', 'status', 'createdAt',
  ];
  const keys = Object.keys(data);
  if (!allowed.every((k) => keys.includes(k)) || !keys.every((k) => allowed.includes(k))) return false;
  return (
    data.uid === auth.uid &&
    typeof data.roomCode === 'string' && data.roomCode.length >= 4 && data.roomCode.length <= 12 &&
    VALID_ROOM_CODE_RE.test(data.roomCode) &&
    (data.roomVisibility === 'public' || data.roomVisibility === 'private') &&
    typeof data.score === 'number' && data.score >= 0 && data.score <= 100000 &&
    typeof data.placement === 'number' && data.placement >= 1 && data.placement <= 16 &&
    typeof data.playerCount === 'number' && data.playerCount >= 1 && data.playerCount <= 16 &&
    data.placement <= data.playerCount &&
    typeof data.correctCount === 'number' && data.correctCount >= 0 && data.correctCount <= 20 &&
    typeof data.totalRounds === 'number' && data.totalRounds >= 1 && data.totalRounds <= 20 &&
    data.correctCount <= data.totalRounds &&
    typeof data.ratingDelta === 'number' && data.ratingDelta >= -200 && data.ratingDelta <= 200 &&
    data.status === 'completed' &&
    data.createdAt === REQUEST_TIME
  );
}

const verifiedUserA: AuthCtx = { uid: 'userA_123', email: 'alice@gmail.com', emailVerified: true };
const verifiedUserB: AuthCtx = { uid: 'userB_456', email: 'bob@gmail.com', emailVerified: true };
const unverifiedUser: AuthCtx = { uid: 'userA_123', email: 'alice@gmail.com', emailVerified: false };

const validProfile = {
  uid: 'userA_123',
  displayName: 'Alice',
  accountTier: 'gmail',
  isPublic: true,
  rating: 1000,
  wins: 0,
  matchesPlayed: 0,
  bestScore: 0,
  totalPoints: 0,
  accuracyPct: 0,
  rankTitle: 'Analyst',
  createdAt: REQUEST_TIME,
  updatedAt: REQUEST_TIME,
};

test('Dirty Dozen #1-3: rejects shadow fields, identity spoofing, and unverified emails', () => {
  assert.equal(canCreatePlayerProfile(verifiedUserA, 'userA_123', validProfile), true);
  assert.equal(canCreatePlayerProfile(verifiedUserA, 'userA_123', { ...validProfile, isAdmin: true }), false);
  assert.equal(canCreatePlayerProfile(verifiedUserA, 'userB_456', { ...validProfile, uid: 'userB_456' }), false);
  assert.equal(canCreatePlayerProfile(unverifiedUser, 'userA_123', validProfile), false);
});

test('Dirty Dozen #4-6: enforces PII isolation and prevents email spoofing', () => {
  assert.equal(canGetPlayerPrivate(verifiedUserA, 'userA_123'), true);
  assert.equal(canGetPlayerPrivate(verifiedUserB, 'userA_123'), false);
  assert.equal(canGetPlayerPrivate(null, 'userA_123'), false);
  assert.equal(
    canCreatePlayerPrivate(verifiedUserA, 'userA_123', {
      uid: 'userA_123',
      email: 'boss@acme.de',
      photoUrl: '',
      createdAt: REQUEST_TIME,
      updatedAt: REQUEST_TIME,
    }),
    false,
  );
});

test('Dirty Dozen #7-12: rejects value poisoning, client timestamps, junk IDs, and orphaned match records', () => {
  assert.equal(
    canCreatePlayerProfile(verifiedUserA, 'userA_123', { ...validProfile, displayName: 'x'.repeat(200) }),
    false,
  );
  assert.equal(
    canCreatePlayerProfile(verifiedUserA, 'userA_123', { ...validProfile, rating: 999999 }),
    false,
  );
  assert.equal(
    canCreatePlayerProfile(verifiedUserA, 'userA_123', { ...validProfile, createdAt: '2020-01-01T00:00:00Z' }),
    false,
  );

  const validMatch = {
    uid: 'userA_123',
    roomCode: 'ACME42',
    roomVisibility: 'public',
    score: 650,
    placement: 1,
    playerCount: 3,
    correctCount: 4,
    totalRounds: 5,
    ratingDelta: 24,
    status: 'completed',
    createdAt: REQUEST_TIME,
  };
  assert.equal(canCreateMatchRecord(verifiedUserA, 'match_01', validMatch, true), true);
  assert.equal(canCreateMatchRecord(verifiedUserA, '../../etc/passwd', validMatch, true), false);
  assert.equal(canCreateMatchRecord(verifiedUserA, 'match_01', validMatch, false), false);
});

test('Rules file enforces default-deny catch-all, email_verified, PII isolation, and terminal lock', () => {
  const rulesPath = fs.existsSync(path.resolve('firestore.rules'))
    ? path.resolve('firestore.rules')
    : path.resolve('DRAFT_firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /match \/playerPrivate\/\{uid\}[\s\S]*allow list: if false;/);
  assert.match(rules, /match \/matchRecords\/\{matchId\}[\s\S]*allow update, delete: if false;/);
  assert.match(rules, /match \/missionScores\/\{scoreId\}[\s\S]*isValidMissionScore\(incoming\(\), scoreId\)/);
});
