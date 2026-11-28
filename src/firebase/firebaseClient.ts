import { FirebaseOptions, initializeApp } from 'firebase/app';
import {
  Auth,
  GoogleAuthProvider,
  User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Firestore,
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  CareerStatsSnapshot,
  RankTitle,
  RoomVisibility,
  computeNextCareerStats,
  computeRankTitle,
} from '../engine/arenaEngine';

interface FirebaseAppletConfig extends FirebaseOptions {
  firestoreDatabaseId?: string;
}

const configModules = import.meta.glob<{ default?: FirebaseAppletConfig }>(
  '../../firebase-applet-config.json',
  { eager: true },
);
const rawConfig = Object.values(configModules)[0]?.default;
const firebaseConfig =
  rawConfig &&
  typeof rawConfig.apiKey === 'string' &&
  rawConfig.apiKey.trim().length > 0 &&
  typeof rawConfig.projectId === 'string' &&
  rawConfig.projectId.trim().length > 0 &&
  rawConfig.projectId !== 'remixed-project-id'
    ? rawConfig
    : null;

const app = firebaseConfig ? initializeApp(firebaseConfig) : null;
export const db: Firestore | null =
  app && firebaseConfig
    ? firebaseConfig.firestoreDatabaseId
      ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
      : getFirestore(app)
    : null;
export const auth: Auth | null = app ? getAuth(app) : null;
export const isFirebaseConfigured = Boolean(app && db && auth);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  if (!db) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export interface CloudPlayerProfile extends CareerStatsSnapshot {
  uid: string;
  displayName: string;
  accountTier: 'gmail';
  isPublic: true;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CloudMatchRecord {
  id: string;
  uid: string;
  roomCode: string;
  roomVisibility: RoomVisibility;
  score: number;
  placement: number;
  playerCount: number;
  correctCount: number;
  totalRounds: number;
  ratingDelta: number;
  status: 'completed';
  createdAtMs: number;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;
const VALID_ROOM_CODE_RE = /^[A-Z0-9-]+$/;

function clampDisplayName(raw: string | null | undefined, email: string | null | undefined): string {
  const fallback = (email?.split('@')[0] || 'GmailPlayer').replace(/[^a-zA-Z0-9 _.-]/g, '');
  const base = (raw || fallback || 'GmailPlayer').trim().replace(/\s+/g, ' ');
  if (base.length < 2) return 'GmailPlayer';
  return base.slice(0, 32);
}

function sanitizeUid(uid: string): string {
  if (!uid || uid.length > 128 || !VALID_ID_RE.test(uid)) {
    throw new Error('Invalid Firebase UID format.');
  }
  return uid;
}

function sanitizeRoomCode(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12);
  if (cleaned.length < 4 || !VALID_ROOM_CODE_RE.test(cleaned)) {
    return 'AC-0000';
  }
  return cleaned;
}

export function subscribeAuth(callback: (user: User | null) => void): () => void {
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGmail(): Promise<User> {
  if (!auth) {
    throw new Error(
      'Firebase is not configured yet. Import this app into a new AI Studio applet and provision Firebase in project "mcpgate".',
    );
  }
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutGmail(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

export async function syncGmailPlayerProfile(user: User): Promise<CloudPlayerProfile> {
  if (!db) {
    throw new Error('Firebase is not configured yet for project "mcpgate".');
  }
  const uid = sanitizeUid(user.uid);
  const email = (user.email ?? '').trim().slice(0, 254);
  const photoUrl = (user.photoURL ?? '').trim().slice(0, 512);
  const profilePath = `playerProfiles/${uid}`;
  const privatePath = `playerPrivate/${uid}`;

  const profileRef = doc(db, 'playerProfiles', uid);
  let existingProfile: CloudPlayerProfile | null = null;
  try {
    const snap = await getDoc(profileRef);
    if (snap.exists()) {
      existingProfile = snap.data() as CloudPlayerProfile;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }

  if (!existingProfile) {
    const displayName = clampDisplayName(user.displayName, user.email);
    const initialDoc = {
      uid,
      displayName,
      accountTier: 'gmail' as const,
      isPublic: true as const,
      rating: 1000,
      wins: 0,
      matchesPlayed: 0,
      bestScore: 0,
      totalPoints: 0,
      accuracyPct: 0,
      rankTitle: computeRankTitle(1000) as RankTitle,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(profileRef, initialDoc);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, profilePath);
    }
    existingProfile = {
      uid,
      displayName,
      accountTier: 'gmail',
      isPublic: true,
      rating: 1000,
      wins: 0,
      matchesPlayed: 0,
      bestScore: 0,
      totalPoints: 0,
      accuracyPct: 0,
      rankTitle: 'Analyst',
    };
  }

  // Sync PII-isolated private record (email + photoUrl) strictly owned by uid
  if (email.length >= 3 && user.emailVerified) {
    const privateRef = doc(db, 'playerPrivate', uid);
    let privateExists = false;
    try {
      const privSnap = await getDoc(privateRef);
      privateExists = privSnap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, privatePath);
    }

    try {
      if (!privateExists) {
        await setDoc(privateRef, {
          uid,
          email,
          photoUrl,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(privateRef, {
          photoUrl,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(
        error,
        privateExists ? OperationType.UPDATE : OperationType.CREATE,
        privatePath,
      );
    }
  }

  return existingProfile;
}

export async function recordGmailMatchResult(
  user: User,
  currentProfile: CloudPlayerProfile,
  summary: {
    roomCode: string;
    roomVisibility: RoomVisibility;
    score: number;
    placement: number;
    playerCount: number;
    correctCount: number;
    totalRounds: number;
    displayName?: string;
  },
): Promise<{ updatedProfile: CloudPlayerProfile; ratingDelta: number }> {
  if (!db) {
    throw new Error('Firebase is not configured yet for project "mcpgate".');
  }
  const uid = sanitizeUid(user.uid);
  const profilePath = `playerProfiles/${uid}`;
  const { next, ratingDelta } = computeNextCareerStats(currentProfile, summary);
  const safeDisplayName = clampDisplayName(summary.displayName ?? currentProfile.displayName, user.email);

  const profileRef = doc(db, 'playerProfiles', uid);
  try {
    await updateDoc(profileRef, {
      displayName: safeDisplayName,
      rating: next.rating,
      wins: next.wins,
      matchesPlayed: next.matchesPlayed,
      bestScore: next.bestScore,
      totalPoints: next.totalPoints,
      accuracyPct: next.accuracyPct,
      rankTitle: next.rankTitle,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, profilePath);
  }

  const matchId = `m_${uid.slice(0, 12)}_${Date.now()}`;
  const matchPath = `matchRecords/${matchId}`;
  const safeRoomCode = sanitizeRoomCode(summary.roomCode);
  const clampedPlayerCount = Math.max(1, Math.min(16, Math.round(summary.playerCount)));
  const clampedPlacement = Math.max(1, Math.min(clampedPlayerCount, Math.round(summary.placement)));
  const clampedTotalRounds = Math.max(1, Math.min(20, Math.round(summary.totalRounds)));
  const clampedCorrect = Math.max(0, Math.min(clampedTotalRounds, Math.round(summary.correctCount)));
  const clampedScore = Math.max(0, Math.min(100000, Math.round(summary.score)));
  const clampedDelta = Math.max(-200, Math.min(200, Math.round(ratingDelta)));

  try {
    await setDoc(doc(db, 'matchRecords', matchId), {
      uid,
      roomCode: safeRoomCode,
      roomVisibility: summary.roomVisibility === 'private' ? 'private' : 'public',
      score: clampedScore,
      placement: clampedPlacement,
      playerCount: clampedPlayerCount,
      correctCount: clampedCorrect,
      totalRounds: clampedTotalRounds,
      ratingDelta: clampedDelta,
      status: 'completed',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, matchPath);
  }

  return {
    ratingDelta: clampedDelta,
    updatedProfile: {
      ...currentProfile,
      ...next,
      displayName: safeDisplayName,
    },
  };
}

export function subscribeGlobalLeaderboard(
  onUpdate: (profiles: CloudPlayerProfile[]) => void,
  onError?: (err: Error) => void,
): () => void {
  if (!db) {
    onUpdate([]);
    return () => {};
  }
  const path = 'playerProfiles';
  const q = query(collection(db, path), where('isPublic', '==', true), limit(50));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => d.data() as CloudPlayerProfile);
      rows.sort((a, b) => {
        if (b.rating !== a.rating) return b.rating - a.rating;
        if (b.wins !== a.wins) return b.wins - a.wins;
        return b.bestScore - a.bestScore;
      });
      onUpdate(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export function subscribeMyMatchHistory(
  uid: string,
  onUpdate: (records: CloudMatchRecord[]) => void,
  onError?: (err: Error) => void,
): () => void {
  if (!db) {
    onUpdate([]);
    return () => {};
  }
  const path = 'matchRecords';
  const q = query(collection(db, path), where('uid', '==', uid), limit(25));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: CloudMatchRecord[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const ts = data.createdAt as Timestamp | undefined;
        return {
          id: d.id,
          uid: String(data.uid ?? ''),
          roomCode: String(data.roomCode ?? ''),
          roomVisibility: data.roomVisibility === 'private' ? 'private' : 'public',
          score: Number(data.score ?? 0),
          placement: Number(data.placement ?? 1),
          playerCount: Number(data.playerCount ?? 1),
          correctCount: Number(data.correctCount ?? 0),
          totalRounds: Number(data.totalRounds ?? 5),
          ratingDelta: Number(data.ratingDelta ?? 0),
          status: 'completed',
          createdAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now(),
        };
      });
      rows.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onUpdate(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}

export interface CloudMissionScore {
  id: string;
  uid: string;
  displayName: string;
  missionId: string;
  missionTitle: string;
  stars: number;
  score: number;
  trustScore: number;
  completedCount: number;
  isPublic: true;
  updatedAtMs: number;
}

const VALID_MISSION_ID_RE = /^[a-z0-9-]+$/;

function sanitizeMissionId(raw: string): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 64);
  if (cleaned.length < 2 || !VALID_MISSION_ID_RE.test(cleaned)) {
    throw new Error('Invalid missionId format for Firestore score.');
  }
  return cleaned;
}

function clampMissionTitle(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (trimmed.length < 2) return 'Gateway Mission';
  return trimmed.slice(0, 80);
}

/**
 * Deterministic score calculation for completed Gateway Academy missions.
 * Bounded to 100..10000 to match firebase-blueprint.json & firestore.rules.
 */
export function computeMissionScorePoints(
  stars: number,
  hintsUsed: number,
  trustScore: number,
): number {
  const safeStars = Math.max(1, Math.min(3, Math.round(stars)));
  const safeHints = Math.max(0, Math.min(3, Math.round(hintsUsed)));
  const safeTrust = Math.max(0, Math.min(100, Math.round(trustScore)));
  const raw = safeStars * 300 - safeHints * 40 + safeTrust;
  return Math.max(100, Math.min(10000, Math.round(raw)));
}

export async function submitMissionScore(
  user: User,
  payload: {
    missionId: string;
    missionTitle: string;
    stars: number;
    score: number;
    trustScore: number;
    completedCount: number;
  },
): Promise<CloudMissionScore | null> {
  if (!db || !user.emailVerified) {
    return null;
  }

  const uid = sanitizeUid(user.uid);
  const missionId = sanitizeMissionId(payload.missionId);
  const scoreId = `${uid}_${missionId}`;
  const path = `missionScores/${scoreId}`;

  const displayName = clampDisplayName(user.displayName, user.email);
  const missionTitle = clampMissionTitle(payload.missionTitle);
  const incomingStars = Math.max(1, Math.min(3, Math.round(payload.stars)));
  const incomingScore = Math.max(0, Math.min(10000, Math.round(payload.score)));
  const trustScore = Math.max(0, Math.min(100, Math.round(payload.trustScore)));
  const completedCount = Math.max(1, Math.min(25, Math.round(payload.completedCount)));

  const scoreRef = doc(db, 'missionScores', scoreId);
  let existingData: Record<string, unknown> | null = null;
  try {
    const snap = await getDoc(scoreRef);
    if (snap.exists()) {
      existingData = snap.data() as Record<string, unknown>;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }

  if (!existingData) {
    try {
      await setDoc(scoreRef, {
        uid,
        displayName,
        missionId,
        missionTitle,
        stars: incomingStars,
        score: incomingScore,
        trustScore,
        completedCount,
        isPublic: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    return {
      id: scoreId,
      uid,
      displayName,
      missionId,
      missionTitle,
      stars: incomingStars,
      score: incomingScore,
      trustScore,
      completedCount,
      isPublic: true,
      updatedAtMs: Date.now(),
    };
  }

  const prevScore = Number(existingData.score ?? 0);
  const prevStars = Number(existingData.stars ?? 1);
  const nextScore = Math.max(prevScore, incomingScore);
  const nextStars = Math.max(prevStars, incomingStars);

  try {
    await updateDoc(scoreRef, {
      displayName,
      missionTitle,
      stars: nextStars,
      score: nextScore,
      trustScore,
      completedCount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  return {
    id: scoreId,
    uid,
    displayName,
    missionId,
    missionTitle,
    stars: nextStars,
    score: nextScore,
    trustScore,
    completedCount,
    isPublic: true,
    updatedAtMs: Date.now(),
  };
}

export async function syncCompletedMissionsToLeaderboard(
  user: User,
  completedMissions: {
    missionId: string;
    missionTitle: string;
    stars: number;
    hintsUsed: number;
  }[],
  trustScore: number,
): Promise<number> {
  if (!user.emailVerified || completedMissions.length === 0) {
    return 0;
  }

  const totalCompleted = Math.max(1, Math.min(25, completedMissions.length));
  let synced = 0;
  for (const m of completedMissions) {
    const score = computeMissionScorePoints(m.stars, m.hintsUsed, trustScore);
    const saved = await submitMissionScore(user, {
      missionId: m.missionId,
      missionTitle: m.missionTitle,
      stars: m.stars,
      score,
      trustScore,
      completedCount: totalCompleted,
    });
    if (saved) synced += 1;
  }
  return synced;
}

export function subscribeMissionLeaderboard(
  onUpdate: (scores: CloudMissionScore[]) => void,
  onError?: (err: Error) => void,
): () => void {
  if (!db) {
    onUpdate([]);
    return () => {};
  }
  const path = 'missionScores';
  const q = query(collection(db, path), where('isPublic', '==', true), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows: CloudMissionScore[] = snapshot.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        const ts = data.updatedAt as Timestamp | undefined;
        return {
          id: d.id,
          uid: String(data.uid ?? ''),
          displayName: String(data.displayName ?? 'Player'),
          missionId: String(data.missionId ?? ''),
          missionTitle: String(data.missionTitle ?? ''),
          stars: Number(data.stars ?? 1),
          score: Number(data.score ?? 0),
          trustScore: Number(data.trustScore ?? 0),
          completedCount: Number(data.completedCount ?? 1),
          isPublic: true,
          updatedAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : 0,
        };
      });
      rows.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        if (b.stars !== a.stars) return b.stars - a.stars;
        if (b.trustScore !== a.trustScore) return b.trustScore - a.trustScore;
        return b.updatedAtMs - a.updatedAtMs;
      });
      onUpdate(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    },
  );
}
