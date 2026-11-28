import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Flame,
  Globe,
  History,
  Lock,
  LogIn,
  LogOut,
  Mail,
  MessageSquare,
  Play,
  Plus,
  Send,
  Shield,
  Sparkles,
  Trophy,
  UserCheck,
  Users,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  AccountTier,
  ArenaChatMessage,
  ArenaIncidentOption,
  ArenaPhase,
  Localized,
  PublicRoomSummary,
  RoomVisibility,
  StandingEntry,
  sanitizeCallsign,
} from '../engine/arenaEngine';
import {
  CloudMatchRecord,
  CloudPlayerProfile,
  recordGmailMatchResult,
  signInWithGmail,
  signOutGmail,
  subscribeAuth,
  subscribeGlobalLeaderboard,
  subscribeMyMatchHistory,
  syncGmailPlayerProfile,
} from '../firebase/firebaseClient';
import { Language } from '../engine/types';
import { playBlock, playClick, playPass } from './sound';

interface MultiplayerArenaViewProps {
  lang: Language;
  onBackToMap: () => void;
}

interface SerializedPlayer {
  clientId: string;
  displayName: string;
  tier: AccountTier;
  score: number;
  streak: number;
  correctCount: number;
  isHost: boolean;
  connected: boolean;
  hasAnswered: boolean;
  lockedAnswerId: string | null;
  lastRoundDelta: number;
  lastRoundCorrect: boolean | null;
}

interface SerializedIncident {
  id: string;
  category: string;
  severity: 'medium' | 'high' | 'critical';
  actor: string;
  toolName: string;
  payloadPreview: string;
  prompt: Localized;
  options: ArenaIncidentOption[];
  correctOptionId: string | null;
  gatewayErrorDe: string | null;
  explanation: Localized | null;
}

interface SerializedRoom {
  roomCode: string;
  config: {
    roomName: string;
    visibility: RoomVisibility;
    totalRounds: 3 | 5 | 7;
    maxPlayers: number;
    roundDurationMs: number;
  };
  phase: ArenaPhase;
  roundIndex: number;
  totalRounds: number;
  roundStartedAt: number | null;
  roundEndsAt: number | null;
  revealEndsAt: number | null;
  serverNow: number;
  players: SerializedPlayer[];
  incident: SerializedIncident | null;
  standings: StandingEntry[];
  chat: ArenaChatMessage[];
}

interface LocalFreeStats {
  matches: number;
  wins: number;
  bestScore: number;
}

const FREE_STATS_KEY = 'gateway_arena_free_stats_v1';
const FREE_NAME_KEY = 'gateway_arena_free_callsign_v1';

function loadFreeStats(): LocalFreeStats {
  try {
    const raw = localStorage.getItem(FREE_STATS_KEY);
    if (!raw) return { matches: 0, wins: 0, bestScore: 0 };
    const parsed = JSON.parse(raw) as Partial<LocalFreeStats>;
    return {
      matches: Number(parsed.matches) || 0,
      wins: Number(parsed.wins) || 0,
      bestScore: Number(parsed.bestScore) || 0,
    };
  } catch {
    return { matches: 0, wins: 0, bestScore: 0 };
  }
}

export const MultiplayerArenaView: React.FC<MultiplayerArenaViewProps> = ({
  lang,
  onBackToMap,
}) => {
  // Firebase Auth & Cloud State (Gmail Users)
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [cloudProfile, setCloudProfile] = useState<CloudPlayerProfile | null>(null);
  const [leaderboard, setLeaderboard] = useState<CloudPlayerProfile[]>([]);
  const [matchHistory, setMatchHistory] = useState<CloudMatchRecord[]>([]);
  const [cloudSyncNotice, setCloudSyncNotice] = useState<string | null>(null);

  // Free Guest Local State
  const [freeCallsign, setFreeCallsign] = useState<string>(() => {
    try {
      return localStorage.getItem(FREE_NAME_KEY) || '';
    } catch {
      return '';
    }
  });
  const [freeStats, setFreeStats] = useState<LocalFreeStats>(() => loadFreeStats());

  // Room creation / join forms
  const [roomNameInput, setRoomNameInput] = useState('Acme Shift Blitz');
  const [visibilityInput, setVisibilityInput] = useState<RoomVisibility>('public');
  const [roundsInput, setRoundsInput] = useState<3 | 5 | 7>(5);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Live WebSocket Arena State
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [myClientId, setMyClientId] = useState<string | null>(null);
  const [onlineCount, setOnlineCount] = useState(1);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [room, setRoom] = useState<SerializedRoom | null>(null);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [remainingSec, setRemainingSec] = useState<number>(20);
  const recordedMatchKeyRef = useRef<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const isGmailUser = Boolean(authUser && authUser.emailVerified);
  const activeTier: AccountTier = isGmailUser ? 'gmail' : 'free';
  const activeDisplayName = isGmailUser
    ? cloudProfile?.displayName || authUser?.displayName || authUser?.email?.split('@')[0] || 'GmailPlayer'
    : freeCallsign;

  // Keep free tier controls locked to free defaults when logged out
  useEffect(() => {
    if (!isGmailUser) {
      setVisibilityInput('public');
      setRoundsInput(5);
    }
  }, [isGmailUser]);

  // Persist free callsign
  useEffect(() => {
    try {
      localStorage.setItem(FREE_NAME_KEY, freeCallsign);
    } catch {
      // Ignore storage quota errors
    }
  }, [freeCallsign]);

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsub = subscribeAuth((user) => {
      setAuthUser(user);
      setAuthLoading(false);
      if (!user) {
        setCloudProfile(null);
        setMatchHistory([]);
        return;
      }
      if (user.emailVerified) {
        void syncGmailPlayerProfile(user)
          .then((profile) => {
            setCloudProfile(profile);
            setAuthError(null);
          })
          .catch((err) => {
            setAuthError(err instanceof Error ? err.message : 'Failed to sync Gmail profile.');
          });
      }
    });
    return unsub;
  }, []);

  // Subscribe to Global Verified Leaderboard (readable by both Free & Gmail users)
  useEffect(() => {
    const unsub = subscribeGlobalLeaderboard(
      (rows) => setLeaderboard(rows),
      () => {
        // Non-fatal: keep existing leaderboard state if offline
      },
    );
    return unsub;
  }, []);

  // Subscribe to Gmail user's persistent Match History
  useEffect(() => {
    if (!authUser || !authUser.emailVerified) {
      setMatchHistory([]);
      return;
    }
    const unsub = subscribeMyMatchHistory(
      authUser.uid,
      (rows) => setMatchHistory(rows),
      () => {
        // Non-fatal
      },
    );
    return unsub;
  }, [authUser]);

  // Connect to real-time WebSocket multiplayer server (/arena) with auto-reconnect
  useEffect(() => {
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/arena`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        setWsConnected(true);
      };

      ws.onmessage = (event) => {
        if (disposed) return;
        try {
          const msg = JSON.parse(String(event.data)) as Record<string, unknown>;
          if (msg.type === 'welcome') {
            setMyClientId(String(msg.clientId ?? ''));
            if (Array.isArray(msg.rooms)) setPublicRooms(msg.rooms as PublicRoomSummary[]);
            if (typeof msg.onlineCount === 'number') setOnlineCount(msg.onlineCount);
          } else if (msg.type === 'lobby:rooms') {
            if (Array.isArray(msg.rooms)) setPublicRooms(msg.rooms as PublicRoomSummary[]);
            if (typeof msg.onlineCount === 'number') setOnlineCount(msg.onlineCount);
          } else if (msg.type === 'room:state' && msg.room) {
            const nextRoom = msg.room as SerializedRoom;
            setRoom(nextRoom);
            if (typeof msg.you === 'string') setMyClientId(msg.you);
            setFormError(null);
          } else if (msg.type === 'room:left') {
            setRoom(null);
            setSelectedOptionId(null);
          } else if (msg.type === 'error' && typeof msg.message === 'string') {
            setFormError(msg.message);
            playBlock();
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setWsConnected(false);
        reconnectTimerRef.current = setTimeout(connect, 2000);
      };
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // Ignore
        }
      }
    };
  }, []);

  // Reset local selected answer when a new round starts
  useEffect(() => {
    if (room?.phase === 'question') {
      setSelectedOptionId(null);
    }
  }, [room?.phase, room?.roundIndex]);

  // Countdown tick synced to server timestamps
  useEffect(() => {
    if (!room || (room.phase !== 'question' && room.phase !== 'reveal')) return;
    const targetEnd = room.phase === 'question' ? room.roundEndsAt : room.revealEndsAt;
    if (!targetEnd) return;
    const clockOffset = room.serverNow - Date.now();
    const update = () => {
      const serverEstNow = Date.now() + clockOffset;
      const sec = Math.max(0, Math.ceil((targetEnd - serverEstNow) / 1000));
      setRemainingSec(sec);
    };
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [room?.phase, room?.roundIndex, room?.roundEndsAt, room?.revealEndsAt, room?.serverNow]);

  // Auto-scroll room chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [room?.chat.length]);

  // Record finished match results (Cloud Firestore for Gmail users, LocalStorage for Free users)
  useEffect(() => {
    if (!room || room.phase !== 'finished' || !myClientId) return;
    const matchKey = `${room.roomCode}:${room.totalRounds}:${room.standings.map((s) => `${s.clientId}=${s.score}`).join(',')}`;
    if (recordedMatchKeyRef.current === matchKey) return;
    const myStanding = room.standings.find((s) => s.clientId === myClientId);
    if (!myStanding) return;
    recordedMatchKeyRef.current = matchKey;

    if (isGmailUser && authUser && cloudProfile) {
      void recordGmailMatchResult(authUser, cloudProfile, {
        roomCode: room.roomCode,
        roomVisibility: room.config.visibility,
        score: myStanding.score,
        placement: myStanding.placement,
        playerCount: room.standings.length,
        correctCount: myStanding.correctCount,
        totalRounds: room.totalRounds,
        displayName: myStanding.displayName,
      })
        .then(({ updatedProfile, ratingDelta }) => {
          setCloudProfile(updatedProfile);
          const sign = ratingDelta >= 0 ? '+' : '';
          setCloudSyncNotice(
            lang === 'de'
              ? `In Cloud gespeichert (${sign}${ratingDelta} Rating · Rang: ${updatedProfile.rankTitle})`
              : `Synced to Cloud (${sign}${ratingDelta} Rating · Rank: ${updatedProfile.rankTitle})`,
          );
          playPass();
        })
        .catch((err) => {
          setAuthError(err instanceof Error ? err.message : 'Could not sync match to cloud.');
        });
    } else {
      setFreeStats((prev) => {
        const next: LocalFreeStats = {
          matches: prev.matches + 1,
          wins: prev.wins + (myStanding.placement === 1 && myStanding.correctCount > 0 ? 1 : 0),
          bestScore: Math.max(prev.bestScore, myStanding.score),
        };
        try {
          localStorage.setItem(FREE_STATS_KEY, JSON.stringify(next));
        } catch {
          // Ignore
        }
        return next;
      });
      setCloudSyncNotice(null);
    }
  }, [room, myClientId, isGmailUser, authUser, cloudProfile, lang]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setFormError(
        lang === 'de'
          ? 'Verbindung zum Arena-Server wird wiederhergestellt…'
          : 'Reconnecting to the Arena server…',
      );
      return false;
    }
    ws.send(JSON.stringify(payload));
    return true;
  }, [lang]);

  const handleGmailSignIn = async () => {
    playClick();
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGmail();
      playPass();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    playClick();
    setAuthBusy(true);
    try {
      await signOutGmail();
    } finally {
      setAuthBusy(false);
    }
  };

  const ensureValidCallsign = (): string | null => {
    const check = sanitizeCallsign(activeDisplayName);
    if (!check.ok) {
      setFormError(
        lang === 'de'
          ? 'Bitte gib zuerst einen Rufnamen ein (2–24 Zeichen) oder melde dich mit Gmail an.'
          : 'Please enter a callsign first (2–24 characters) or sign in with Gmail.',
      );
      playBlock();
      return null;
    }
    setFormError(null);
    return check.value;
  };

  const handleCreateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const callsign = ensureValidCallsign();
    if (!callsign) return;
    playClick();
    recordedMatchKeyRef.current = null;
    setCloudSyncNotice(null);
    sendWs({
      type: 'room:create',
      displayName: callsign,
      tier: activeTier,
      uid: isGmailUser ? authUser?.uid : undefined,
      roomName: roomNameInput.trim() || 'Acme Shift Blitz',
      visibility: isGmailUser ? visibilityInput : 'public',
      totalRounds: isGmailUser ? roundsInput : 5,
    });
  };

  const handleJoinRoom = (codeRaw: string) => {
    const callsign = ensureValidCallsign();
    if (!callsign) return;
    const code = codeRaw.trim().toUpperCase();
    if (!code) {
      setFormError(
        lang === 'de' ? 'Bitte einen Raum-Code eingeben (z. B. AC-7K2M).' : 'Please enter a room code (e.g. AC-7K2M).',
      );
      playBlock();
      return;
    }
    playClick();
    recordedMatchKeyRef.current = null;
    setCloudSyncNotice(null);
    sendWs({
      type: 'room:join',
      roomCode: code,
      displayName: callsign,
      tier: activeTier,
      uid: isGmailUser ? authUser?.uid : undefined,
    });
  };

  const handleAnswer = useCallback(
    (optionId: string) => {
      if (!room || room.phase !== 'question' || selectedOptionId) return;
      playClick();
      setSelectedOptionId(optionId);
      sendWs({ type: 'match:answer', optionId });
    },
    [room, selectedOptionId, sendWs],
  );

  // Number keys 1-4 answer shortcuts during active question
  useEffect(() => {
    if (!room || room.phase !== 'question' || !room.incident) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const idx = ['1', '2', '3', '4'].indexOf(e.key);
      if (idx !== -1 && room.incident?.options[idx]) {
        handleAnswer(room.incident.options[idx].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [room, handleAnswer]);

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    const sent = sendWs({
      type: 'room:chat',
      text: trimmed,
      clientMsgId: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    });
    if (sent) setChatInput('');
  };

  const handleCopyCode = () => {
    if (!room) return;
    navigator.clipboard?.writeText(room.roomCode).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const meInRoom = useMemo(
    () => room?.players.find((p) => p.clientId === myClientId) ?? null,
    [room, myClientId],
  );

  const isHost = Boolean(meInRoom?.isHost);

  return (
    <div className="min-h-screen bg-[#F3F6FA] dark:bg-[#0B1220] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Arena Header Bar */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                playClick();
                if (room) sendWs({ type: 'room:leave' });
                onBackToMap();
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:border-sky-500 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              {lang === 'de' ? 'Campus' : 'Campus'}
            </button>
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <Users className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h1 className="font-display font-bold text-sm sm:text-base leading-tight">
                  {lang === 'de' ? 'Gateway Arena · Live-Mehrspieler' : 'Gateway Arena · Live Multiplayer'}
                </h1>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                  {lang === 'de'
                    ? 'Für Free-Gastspieler & verifizierte Gmail-Konten'
                    : 'Built for Free Guest Players & Verified Gmail Accounts'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono border ${
                wsConnected
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
              }`}
            >
              {wsConnected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {wsConnected
                ? `${onlineCount} ${lang === 'de' ? 'online' : 'online'}`
                : lang === 'de'
                ? 'Verbinde…'
                : 'Connecting…'}
            </span>

            {authLoading ? (
              <span className="text-xs text-slate-500 font-mono px-2">...</span>
            ) : isGmailUser && authUser ? (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-xs">
                  <Mail className="w-3.5 h-3.5 text-sky-500" aria-hidden="true" />
                  <span className="font-semibold text-sky-700 dark:text-sky-300 max-w-[180px] truncate">
                    {authUser.email}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-sky-500 text-slate-950 font-mono text-[10px] font-bold">
                    GMAIL
                  </span>
                </div>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleSignOut()}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:border-rose-500 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  {lang === 'de' ? 'Abmelden' : 'Sign Out'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleGmailSignIn()}
                className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs transition-colors shadow-sm"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                {authBusy
                  ? lang === 'de'
                    ? 'Anmeldung…'
                    : 'Signing in…'
                  : lang === 'de'
                  ? 'Mit Gmail anmelden'
                  : 'Sign in with Gmail'}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 flex-1 space-y-5">
        {(authError || formError) && (
          <div
            role="alert"
            className="p-3.5 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs sm:text-sm flex items-center justify-between gap-3"
          >
            <span>{formError || authError}</span>
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setAuthError(null);
              }}
              className="text-xs font-semibold underline shrink-0"
            >
              {lang === 'de' ? 'Schließen' : 'Dismiss'}
            </button>
          </div>
        )}

        {/* LOBBY SCREEN (Not currently in a room) */}
        {!room && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left Column: Account Tier + Create/Join Controls */}
            <div className="lg:col-span-7 space-y-5">
              {/* Two-Tier Comparison Banner: Free Users vs Gmail Users */}
              <section
                aria-label={lang === 'de' ? 'Kontotypen: Free vs Gmail' : 'Account Modes: Free vs Gmail'}
                className="grid grid-cols-1 sm:grid-cols-2 gap-3"
              >
                <div
                  className={`p-4 rounded-xl border transition-colors ${
                    !isGmailUser
                      ? 'border-emerald-500/60 bg-emerald-500/10'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                      {lang === 'de' ? 'Free-Nutzer (Gast)' : 'Free User (Guest)'}
                    </span>
                    {!isGmailUser && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500 text-slate-950">
                        {lang === 'de' ? 'AKTIV' : 'ACTIVE'}
                      </span>
                    )}
                  </div>
                  <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                    <li>• {lang === 'de' ? 'Sofort spielen ohne Login' : 'Instant play — zero login required'}</li>
                    <li>• {lang === 'de' ? 'Öffentliche Räume erstellen & beitreten (5 Runden)' : 'Host & join Public rooms (5-round Blitz)'}</li>
                    <li>• {lang === 'de' ? 'Live-Chat & globale Bestenliste ansehen' : 'Live room chat & view global leaderboard'}</li>
                  </ul>
                  {!isGmailUser && (
                    <div className="mt-3 pt-3 border-t border-emerald-500/20 flex items-center gap-3 text-[11px] font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                      <span>{lang === 'de' ? 'Spiele' : 'Matches'}: <strong>{freeStats.matches}</strong></span>
                      <span>·</span>
                      <span>{lang === 'de' ? 'Siege' : 'Wins'}: <strong>{freeStats.wins}</strong></span>
                      <span>·</span>
                      <span>{lang === 'de' ? 'Bestwert' : 'Best'}: <strong>{freeStats.bestScore}</strong></span>
                    </div>
                  )}
                </div>

                <div
                  className={`p-4 rounded-xl border transition-colors ${
                    isGmailUser
                      ? 'border-sky-500/70 bg-sky-500/10'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                      <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                      {lang === 'de' ? 'Gmail-Nutzer (Verifiziert)' : 'Gmail User (Verified)'}
                    </span>
                    {isGmailUser ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-sky-500 text-slate-950">
                        {lang === 'de' ? 'VERIFIZIERT' : 'VERIFIED'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleGmailSignIn()}
                        className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                      >
                        {lang === 'de' ? 'Anmelden →' : 'Sign in →'}
                      </button>
                    )}
                  </div>
                  <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                    <li>• {lang === 'de' ? 'Verifiziertes Gmail-Abzeichen & Cloud-Rating' : 'Verified Gmail badge & persistent Cloud ELO'}</li>
                    <li>• {lang === 'de' ? 'Private Einladungsräume & 3/5/7 Runden' : 'Private invite-only rooms & 3/5/7 rounds'}</li>
                    <li>• {lang === 'de' ? 'Globale Rangliste & Spielverlauf in Firestore' : 'Global ranked leaderboard & match history'}</li>
                  </ul>
                  {isGmailUser && cloudProfile && (
                    <div className="mt-3 pt-3 border-t border-sky-500/20 flex flex-wrap items-center gap-3 text-[11px] font-mono text-sky-800 dark:text-sky-200 tabular-nums">
                      <span>{cloudProfile.rankTitle}</span>
                      <span>·</span>
                      <span>ELO <strong>{cloudProfile.rating}</strong></span>
                      <span>·</span>
                      <span>{lang === 'de' ? 'Siege' : 'Wins'}: <strong>{cloudProfile.wins}/{cloudProfile.matchesPlayed}</strong></span>
                    </div>
                  )}
                </div>
              </section>

              {/* Player Identity & Create Room Form */}
              <form
                onSubmit={handleCreateRoom}
                className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display font-bold text-base">
                    {lang === 'de' ? 'Neuen Arena-Raum erstellen' : 'Create Live Arena Room'}
                  </h2>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {isGmailUser
                      ? lang === 'de'
                        ? 'Bis zu 8 Spieler · Öffentlich oder Privat'
                        : 'Up to 8 players · Public or Private'
                      : lang === 'de'
                      ? 'Bis zu 6 Spieler · Öffentlicher Raum'
                      : 'Up to 6 players · Public Room'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label
                      htmlFor="arena-callsign"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {isGmailUser
                        ? lang === 'de'
                          ? 'Gmail-Rufname'
                          : 'Gmail Callsign'
                        : lang === 'de'
                        ? 'Free-Gast-Rufname *'
                        : 'Free Guest Callsign *'}
                    </label>
                    {isGmailUser ? (
                      <div className="h-10 px-3 rounded-lg border border-sky-500/40 bg-sky-500/10 flex items-center justify-between text-sm font-medium">
                        <span className="truncate">{activeDisplayName}</span>
                        <UserCheck className="w-4 h-4 text-sky-500 shrink-0" aria-hidden="true" />
                      </div>
                    ) : (
                      <input
                        id="arena-callsign"
                        type="text"
                        maxLength={24}
                        value={freeCallsign}
                        onChange={(e) => setFreeCallsign(e.target.value)}
                        placeholder={lang === 'de' ? 'z. B. AlexFree' : 'e.g. AlexFree'}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111B2E] text-sm focus:outline-none focus:border-sky-500"
                      />
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="arena-room-name"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      {lang === 'de' ? 'Raumname' : 'Room Name'}
                    </label>
                    <input
                      id="arena-room-name"
                      type="text"
                      maxLength={32}
                      value={roomNameInput}
                      onChange={(e) => setRoomNameInput(e.target.value)}
                      placeholder="Acme Shift Blitz"
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111B2E] text-sm focus:outline-none focus:border-sky-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {lang === 'de' ? 'Sichtbarkeit' : 'Room Visibility'}
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setVisibilityInput('public')}
                        className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                          visibilityInput === 'public'
                            ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                            : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <Globe className="w-3.5 h-3.5" aria-hidden="true" />
                        {lang === 'de' ? 'Öffentlich' : 'Public'}
                      </button>
                      <button
                        type="button"
                        disabled={!isGmailUser}
                        title={
                          isGmailUser
                            ? undefined
                            : lang === 'de'
                            ? 'Mit Gmail anmelden für private Räume'
                            : 'Sign in with Gmail to host Private rooms'
                        }
                        onClick={() => setVisibilityInput('private')}
                        className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                          visibilityInput === 'private'
                            ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                            : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 disabled:opacity-50 disabled:cursor-not-allowed'
                        }`}
                      >
                        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        {lang === 'de' ? 'Privat (Gmail)' : 'Private (Gmail)'}
                      </button>
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {lang === 'de' ? 'Rundenanzahl' : 'Rounds'}
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {([3, 5, 7] as const).map((r) => {
                        const lockedForFree = !isGmailUser && r !== 5;
                        return (
                          <button
                            key={r}
                            type="button"
                            disabled={lockedForFree}
                            onClick={() => setRoundsInput(r)}
                            className={`h-9 rounded-lg border text-xs font-mono font-bold transition-colors ${
                              roundsInput === r
                                ? 'border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 disabled:opacity-45 disabled:cursor-not-allowed'
                            }`}
                          >
                            {r} {lang === 'de' ? 'Rnd' : 'Rds'}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="submit"
                    className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    {lang === 'de' ? 'Raum erstellen' : 'Create Room'}
                  </button>

                  <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                    <input
                      type="text"
                      aria-label={lang === 'de' ? 'Raum-Code beitreten' : 'Join by Room Code'}
                      maxLength={10}
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                      placeholder={lang === 'de' ? 'Code (z. B. AC-7K2M)' : 'Room code (e.g. AC-7K2M)'}
                      className="flex-1 h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111B2E] text-sm font-mono uppercase focus:outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleJoinRoom(joinCodeInput)}
                      className="h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-sky-500 text-xs font-semibold transition-colors whitespace-nowrap"
                    >
                      {lang === 'de' ? 'Code beitreten' : 'Join Code'}
                    </button>
                  </div>
                </div>
              </form>

              {/* Live Public Rooms Directory */}
              <section
                aria-label={lang === 'de' ? 'Aktive öffentliche Räume' : 'Live Public Rooms'}
                className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display font-bold text-base flex items-center gap-2">
                    <Globe className="w-4 h-4 text-emerald-500" aria-hidden="true" />
                    {lang === 'de' ? 'Öffentliche Live-Räume' : 'Live Public Rooms'}
                  </h2>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {publicRooms.length} {lang === 'de' ? 'aktiv' : 'active'}
                  </span>
                </div>

                {publicRooms.length === 0 ? (
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 py-5 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
                    {lang === 'de'
                      ? 'Noch kein öffentlicher Raum aktiv. Erstelle oben einen Raum – Freunde und Gastspieler sehen ihn hier sofort!'
                      : 'No public rooms open yet. Create one above — Free guests and Gmail players will see it live here immediately!'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {publicRooms.map((r) => (
                      <div
                        key={r.roomCode}
                        className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111B2E] flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-display font-bold text-sm truncate">{r.roomName}</span>
                            <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 font-mono text-[11px]">
                              {r.roomCode}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                                r.hostTier === 'gmail'
                                  ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              {r.hostTier === 'gmail' ? 'GMAIL HOST' : 'FREE HOST'}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                            Host: {r.hostName} · {r.playerCount}/{r.maxPlayers}{' '}
                            {lang === 'de' ? 'Spieler' : 'players'} · {r.totalRounds}{' '}
                            {lang === 'de' ? 'Runden' : 'rounds'}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={r.phase !== 'lobby' || r.playerCount >= r.maxPlayers}
                          onClick={() => handleJoinRoom(r.roomCode)}
                          className="h-9 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-slate-950 disabled:text-slate-500 font-semibold text-xs transition-colors"
                        >
                          {r.phase === 'lobby'
                            ? lang === 'de'
                              ? 'Beitreten'
                              : 'Join Room'
                            : lang === 'de'
                            ? 'Läuft'
                            : 'In Match'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Right Column: Global Verified Leaderboard (Firestore) + Gmail Match History */}
            <div className="lg:col-span-5 space-y-5">
              <section
                aria-label={lang === 'de' ? 'Globale Bestenliste' : 'Global Verified Leaderboard'}
                className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display font-bold text-base flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-amber-500" aria-hidden="true" />
                    {lang === 'de' ? 'Globale Gmail-Rangliste' : 'Global Gmail Leaderboard'}
                  </h2>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    Firestore Live
                  </span>
                </div>

                {leaderboard.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-xl">
                    {lang === 'de'
                      ? 'Noch keine verifizierten Einträge. Melde dich mit Gmail an und spiele ein Match für Platz #1!'
                      : 'No verified rankings yet. Sign in with Gmail and finish a match to claim #1!'}
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {leaderboard.slice(0, 10).map((entry, idx) => (
                      <div key={entry.uid} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`w-6 h-6 rounded-md font-mono font-bold flex items-center justify-center shrink-0 ${
                              idx === 0
                                ? 'bg-amber-400 text-slate-950'
                                : idx === 1
                                ? 'bg-slate-300 text-slate-950'
                                : idx === 2
                                ? 'bg-amber-700/80 text-white'
                                : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold truncate flex items-center gap-1.5">
                              <span>{entry.displayName}</span>
                              <span className="px-1 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 font-mono text-[9px]">
                                {entry.rankTitle}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                              {entry.wins}W / {entry.matchesPlayed}M · {entry.accuracyPct}% acc
                            </div>
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums shrink-0">
                          <div className="font-bold text-sky-600 dark:text-sky-400">{entry.rating}</div>
                          <div className="text-[10px] text-slate-500">ELO</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Personal Cloud Match History (Gmail users) */}
              <section
                aria-label={lang === 'de' ? 'Cloud-Spielverlauf' : 'Cloud Match History'}
                className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] space-y-3"
              >
                <h2 className="font-display font-bold text-base flex items-center gap-2">
                  <History className="w-4 h-4 text-sky-500" aria-hidden="true" />
                  {lang === 'de' ? 'Dein Cloud-Spielverlauf' : 'Your Cloud Match History'}
                </h2>
                {!isGmailUser ? (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {lang === 'de'
                        ? 'Du spielst gerade als Free-Gast. Melde dich mit Gmail an, um deinen Spielverlauf, dein ELO-Rating und private Einladungsräume dauerhaft zu speichern.'
                        : 'You are playing as a Free Guest. Sign in with Gmail to persist match history, ELO rating, and private invite-only rooms across sessions.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => void handleGmailSignIn()}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs transition-colors"
                    >
                      <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                      {lang === 'de' ? 'Mit Gmail freischalten' : 'Unlock with Gmail'}
                    </button>
                  </div>
                ) : matchHistory.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {lang === 'de'
                      ? 'Noch keine gespeicherten Matches. Beende eine Runde in einem Raum!'
                      : 'No cloud matches recorded yet. Finish a live match to log your first entry!'}
                  </p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {matchHistory.slice(0, 8).map((m) => (
                      <div
                        key={m.id}
                        className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111B2E] flex items-center justify-between text-xs font-mono tabular-nums"
                      >
                        <div>
                          <span className="font-bold">#{m.placement}/{m.playerCount}</span> · {m.roomCode}{' '}
                          <span className="text-slate-500">({m.correctCount}/{m.totalRounds})</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span>{m.score} pts</span>
                          <span
                            className={
                              m.ratingDelta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
                            }
                          >
                            {m.ratingDelta >= 0 ? `+${m.ratingDelta}` : m.ratingDelta}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {/* ACTIVE ROOM & LIVE MULTIPLAYER MATCH */}
        {room && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Left / Center Stage: Match Arena */}
            <div className="lg:col-span-8 space-y-4">
              {/* Room Header Strip */}
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-display font-bold text-lg">{room.config.roomName}</h2>
                    <button
                      type="button"
                      onClick={handleCopyCode}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 font-mono text-xs font-bold hover:border-sky-500 transition-colors"
                    >
                      <span>{room.roomCode}</span>
                      <Copy className="w-3 h-3" aria-hidden="true" />
                      {copiedCode && (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {lang === 'de' ? 'Kopiert!' : 'Copied!'}
                        </span>
                      )}
                    </button>
                    <span className="px-2 py-0.5 rounded text-[11px] font-mono border border-slate-300 dark:border-slate-700">
                      {room.config.visibility === 'private'
                        ? lang === 'de'
                          ? 'Privat'
                          : 'Private'
                        : lang === 'de'
                        ? 'Öffentlich'
                        : 'Public'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5 tabular-nums">
                    {room.players.length}/{room.config.maxPlayers} {lang === 'de' ? 'Spieler' : 'players'} ·{' '}
                    {room.totalRounds} {lang === 'de' ? 'Runden' : 'rounds'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {room.phase === 'lobby' && isHost && (
                    <button
                      type="button"
                      onClick={() => {
                        playClick();
                        sendWs({ type: 'match:start' });
                      }}
                      className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition-colors"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      {lang === 'de' ? 'Match starten' : 'Start Match'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      sendWs({ type: 'room:leave' });
                    }}
                    className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-rose-500 text-xs font-semibold transition-colors"
                  >
                    {lang === 'de' ? 'Verlassen' : 'Leave Room'}
                  </button>
                </div>
              </div>

              {/* Phase: LOBBY WAITING ROOM */}
              {room.phase === 'lobby' && (
                <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/40 flex items-center justify-center text-sky-500">
                      <Shield className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="font-display font-bold text-base">
                        {lang === 'de'
                          ? 'Warteraum · Bereit für Incident Blitz'
                          : 'Waiting Lobby · Ready for Incident Blitz'}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {lang === 'de'
                          ? `Teile den Code ${room.roomCode} mit Freunden (Free-Gäste oder Gmail-Konten können beitreten).`
                          : `Share code ${room.roomCode} with teammates — both Free guests and Gmail users can join live.`}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800">
                      <div className="font-mono font-bold text-sky-600 dark:text-sky-400">20s / ROUND</div>
                      <p className="text-slate-600 dark:text-slate-400 mt-1">
                        {lang === 'de'
                          ? 'Reagiere schneller als andere auf echte MCP-Gateway-Vorfälle.'
                          : 'Out-react opponents on live MCP Security Gateway intercepts.'}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800">
                      <div className="font-mono font-bold text-emerald-600 dark:text-emerald-400">SPEED + STREAK</div>
                      <p className="text-slate-600 dark:text-slate-400 mt-1">
                        {lang === 'de'
                          ? '100 Basis + bis zu 100 Tempo-Bonus + 25× Serie.'
                          : '100 base + up to 100 speed bonus + 25× streak multiplier.'}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800">
                      <div className="font-mono font-bold text-amber-600 dark:text-amber-400">FREE & GMAIL</div>
                      <p className="text-slate-600 dark:text-slate-400 mt-1">
                        {lang === 'de'
                          ? 'Alle spielen zusammen; Gmail-Konten speichern ELO & Verlauf.'
                          : 'Play together seamlessly; Gmail users sync ELO & history.'}
                      </p>
                    </div>
                  </div>

                  {!isHost && (
                    <p className="text-xs font-mono text-sky-600 dark:text-sky-400">
                      {lang === 'de'
                        ? 'Warte darauf, dass der Raum-Host das Match startet…'
                        : 'Waiting for the room host to start the match…'}
                    </p>
                  )}
                </div>
              )}

              {/* Phase: QUESTION or REVEAL */}
              {(room.phase === 'question' || room.phase === 'reveal') && room.incident && (
                <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] space-y-4">
                  {/* Round & Timer Strip */}
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300 font-mono text-xs font-bold tabular-nums">
                        {lang === 'de' ? 'Runde' : 'Round'} {room.roundIndex + 1} / {room.totalRounds}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-xs">
                        {room.incident.category}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded font-mono text-[11px] font-bold uppercase ${
                          room.incident.severity === 'critical'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {room.incident.severity}
                      </span>
                    </div>
                    <div className="inline-flex items-center gap-1.5 font-mono text-sm font-bold tabular-nums">
                      <Clock className="w-4 h-4 text-sky-500" aria-hidden="true" />
                      <span>{remainingSec}s</span>
                    </div>
                  </div>

                  {/* Intercepted Packet Preview */}
                  <div className="p-4 rounded-xl bg-slate-950 text-slate-100 border border-slate-800 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
                      <span>Actor: <strong className="text-sky-300">{room.incident.actor}</strong></span>
                      <span>Tool: <strong className="text-emerald-300">{room.incident.toolName}</strong></span>
                    </div>
                    <pre className="text-xs font-mono text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
                      {room.incident.payloadPreview}
                    </pre>
                  </div>

                  <p className="text-sm sm:text-base font-display font-bold">
                    {room.incident.prompt[lang]}
                  </p>

                  {/* 4 Tactical Gateway Decisions */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {room.incident.options.map((opt, idx) => {
                      const isPicked = selectedOptionId === opt.id || meInRoom?.lockedAnswerId === opt.id;
                      const isCorrectOpt = room.phase === 'reveal' && room.incident?.correctOptionId === opt.id;
                      const isWrongPick =
                        room.phase === 'reveal' && isPicked && room.incident?.correctOptionId !== opt.id;

                      let btnClasses =
                        'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111B2E] hover:border-sky-500';
                      if (isCorrectOpt) {
                        btnClasses = 'border-emerald-500 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200';
                      } else if (isWrongPick) {
                        btnClasses = 'border-rose-500 bg-rose-500/15 text-rose-800 dark:text-rose-200';
                      } else if (isPicked) {
                        btnClasses = 'border-sky-500 bg-sky-500/15 text-sky-800 dark:text-sky-200';
                      }

                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={room.phase !== 'question' || Boolean(selectedOptionId) || Boolean(meInRoom?.hasAnswered)}
                          onClick={() => handleAnswer(opt.id)}
                          className={`p-3.5 rounded-xl border text-left transition-colors flex items-start justify-between gap-2 ${btnClasses}`}
                        >
                          <div className="space-y-1">
                            <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                              [{idx + 1}] HTTP {opt.httpStatus}
                              {opt.rpcCode ? ` · RPC ${opt.rpcCode}` : ''}
                            </div>
                            <div className="text-sm font-semibold">{opt.label[lang]}</div>
                          </div>
                          {isCorrectOpt && <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />}
                          {isWrongPick && <XCircle className="w-5 h-5 text-rose-500 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>

                  {/* Round Reveal Verdict Banner */}
                  {room.phase === 'reveal' && (
                    <div className="p-4 rounded-xl border border-sky-500/40 bg-sky-500/10 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-mono font-bold text-sky-700 dark:text-sky-300">
                          {room.incident.gatewayErrorDe}
                        </span>
                        {isHost && (
                          <button
                            type="button"
                            onClick={() => sendWs({ type: 'match:next' })}
                            className="h-8 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs transition-colors"
                          >
                            {lang === 'de' ? 'Nächste Runde →' : 'Next Round →'}
                          </button>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200">
                        {room.incident.explanation?.[lang]}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Phase: FINISHED PODIUM */}
              {room.phase === 'finished' && (
                <div className="p-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <Trophy className="w-6 h-6 text-amber-500" aria-hidden="true" />
                      <div>
                        <h3 className="font-display font-bold text-lg">
                          {lang === 'de' ? 'Match beendet · Endergebnis' : 'Match Complete · Final Podium'}
                        </h3>
                        {cloudSyncNotice && (
                          <p className="text-xs font-mono text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                            {cloudSyncNotice}
                          </p>
                        )}
                      </div>
                    </div>
                    {isHost && (
                      <button
                        type="button"
                        onClick={() => {
                          playClick();
                          recordedMatchKeyRef.current = null;
                          sendWs({ type: 'match:rematch' });
                        }}
                        className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs transition-colors"
                      >
                        <Play className="w-3.5 h-3.5" aria-hidden="true" />
                        {lang === 'de' ? 'Revanche starten' : 'Play Rematch'}
                      </button>
                    )}
                  </div>

                  <div className="space-y-2">
                    {room.standings.map((s) => (
                      <div
                        key={s.clientId}
                        className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                          s.placement === 1
                            ? 'border-amber-400/70 bg-amber-400/10'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111B2E]'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span className="w-7 h-7 rounded-lg bg-slate-900 dark:bg-slate-800 text-white font-mono font-bold text-xs flex items-center justify-center">
                            #{s.placement}
                          </span>
                          <div>
                            <div className="font-semibold text-sm flex items-center gap-2">
                              <span>{s.displayName}</span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                                  s.tier === 'gmail'
                                    ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300'
                                    : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                }`}
                              >
                                {s.tier === 'gmail' ? 'GMAIL' : 'FREE'}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 font-mono">
                              {s.correctCount}/{room.totalRounds} {lang === 'de' ? 'korrekt' : 'correct'}
                            </div>
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          <div className="font-bold text-base">{s.score} pts</div>
                          {s.tier === 'gmail' && (
                            <div className="text-[11px] text-sky-600 dark:text-sky-400">
                              {s.ratingDelta >= 0 ? `+${s.ratingDelta}` : s.ratingDelta} ELO
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Live Players Roster + Live Room Chat */}
            <div className="lg:col-span-4 space-y-4">
              {/* Live Roster */}
              <section
                aria-label={lang === 'de' ? 'Spieler im Raum' : 'Players in Room'}
                className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] space-y-2.5"
              >
                <h3 className="font-display font-bold text-sm flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-sky-500" aria-hidden="true" />
                    {lang === 'de' ? 'Live-Spieler' : 'Live Players'}
                  </span>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">
                    {room.players.length}/{room.config.maxPlayers}
                  </span>
                </h3>
                <div className="space-y-2">
                  {room.players.map((p) => (
                    <div
                      key={p.clientId}
                      className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#111B2E] flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold flex items-center gap-1.5 truncate">
                          {p.isHost && <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />}
                          <span className="truncate">
                            {p.displayName}
                            {p.clientId === myClientId ? (lang === 'de' ? ' (Du)' : ' (You)') : ''}
                          </span>
                          <span
                            className={`px-1 py-0.5 rounded text-[9px] font-mono font-bold uppercase shrink-0 ${
                              p.tier === 'gmail'
                                ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300'
                                : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {p.tier === 'gmail' ? 'GMAIL' : 'FREE'}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 flex items-center gap-2 mt-0.5">
                          {room.phase === 'question' && (
                            <span className={p.hasAnswered ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}>
                              {p.hasAnswered
                                ? lang === 'de'
                                  ? 'Eingeloggt'
                                  : 'Locked in'
                                : lang === 'de'
                                ? 'Überlegt…'
                                : 'Deciding…'}
                            </span>
                          )}
                          {room.phase === 'reveal' && (
                            <span className={p.lastRoundCorrect ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}>
                              {p.lastRoundCorrect ? `+${p.lastRoundDelta} pts` : '+0 pts'}
                            </span>
                          )}
                          {p.streak >= 2 && (
                            <span className="inline-flex items-center gap-0.5 text-amber-500">
                              <Flame className="w-3 h-3" aria-hidden="true" />
                              {p.streak}x
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="font-mono font-bold text-sm tabular-nums shrink-0">{p.score}</span>
                    </div>
                  ))}
                </div>
              </section>

              {/* Live Room Chat */}
              <section
                aria-label={lang === 'de' ? 'Raum-Chat' : 'Live Room Chat'}
                className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1729] flex flex-col h-[340px]"
              >
                <h3 className="font-display font-bold text-sm flex items-center gap-1.5 mb-2.5">
                  <MessageSquare className="w-4 h-4 text-emerald-500" aria-hidden="true" />
                  {lang === 'de' ? 'Live-Raumchat' : 'Live Room Chat'}
                </h3>
                <div
                  data-testid="arena-chat-log"
                  className="flex-1 overflow-y-auto space-y-2 pr-1 text-xs"
                >
                  {room.chat.length === 0 ? (
                    <p className="text-slate-500 dark:text-slate-400 text-center py-8">
                      {lang === 'de'
                        ? 'Begrüße dein Team im Raum-Chat!'
                        : 'Say hello to the room — messages sync in real time!'}
                    </p>
                  ) : (
                    room.chat.map((m) => (
                      <div key={m.id} className="p-2 rounded-lg bg-slate-50 dark:bg-[#111B2E] border border-slate-200 dark:border-slate-800">
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span className="font-semibold">{m.senderName}</span>
                          <span
                            className={`px-1 py-0.2 rounded text-[9px] font-mono uppercase ${
                              m.tier === 'gmail'
                                ? 'bg-sky-500/20 text-sky-700 dark:text-sky-300'
                                : 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {m.tier}
                          </span>
                        </div>
                        <p className="text-slate-700 dark:text-slate-200 break-words">{m.text}</p>
                      </div>
                    ))
                  )}
                  <div ref={chatEndRef} />
                </div>
                <form onSubmit={handleSendChat} className="mt-2.5 flex items-center gap-2">
                  <input
                    type="text"
                    aria-label={lang === 'de' ? 'Chat-Nachricht' : 'Chat message'}
                    maxLength={240}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={lang === 'de' ? 'Nachricht senden…' : 'Send a message…'}
                    className="flex-1 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#111B2E] text-xs focus:outline-none focus:border-sky-500"
                  />
                  <button
                    type="submit"
                    aria-label={lang === 'de' ? 'Senden' : 'Send chat'}
                    className="h-9 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs inline-flex items-center justify-center transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </form>
              </section>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
