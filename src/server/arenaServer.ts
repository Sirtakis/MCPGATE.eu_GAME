import crypto from 'node:crypto';
import { WebSocket, WebSocketServer } from 'ws';
import {
  ARENA_REVEAL_DURATION_MS,
  AccountTier,
  ArenaChatMessage,
  ArenaRoomState,
  PublicRoomSummary,
  addPlayerToRoom,
  advanceRoomRound,
  appendChatMessageIdempotent,
  createRoomState,
  generateRoomCode,
  getIncidentById,
  getRankedStandings,
  getShuffledOptions,
  removePlayerFromRoom,
  revealRoundInRoom,
  sanitizeCallsign,
  sanitizeChatText,
  startMatchInRoom,
  submitAnswerInRoom,
  toPublicRoomSummary,
  validateRoomConfig,
} from '../engine/arenaEngine.ts';

interface ConnectedClient {
  ws: WebSocket;
  clientId: string;
  displayName: string;
  tier: AccountTier;
  uid?: string;
  roomCode: string | null;
}

interface RoomTimers {
  roundTimer: ReturnType<typeof setTimeout> | null;
  revealTimer: ReturnType<typeof setTimeout> | null;
}

export class ArenaMultiplayerServer {
  readonly wss: WebSocketServer;
  private readonly clients = new Map<WebSocket, ConnectedClient>();
  private readonly rooms = new Map<string, ArenaRoomState>();
  private readonly timers = new Map<string, RoomTimers>();

  constructor() {
    this.wss = new WebSocketServer({ noServer: true });
    this.wss.on('connection', (ws) => this.handleConnection(ws));
  }

  getPublicRooms(): PublicRoomSummary[] {
    const out: PublicRoomSummary[] = [];
    for (const room of this.rooms.values()) {
      if (room.config.visibility === 'public' && room.players.length > 0) {
        out.push(toPublicRoomSummary(room));
      }
    }
    out.sort((a, b) => {
      if (a.phase === 'lobby' && b.phase !== 'lobby') return -1;
      if (b.phase === 'lobby' && a.phase !== 'lobby') return 1;
      return b.playerCount - a.playerCount;
    });
    return out;
  }

  private safeSend(ws: WebSocket, payload: Record<string, unknown>): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  private broadcastLobby(): void {
    const rooms = this.getPublicRooms();
    for (const client of this.clients.values()) {
      this.safeSend(client.ws, {
        type: 'lobby:rooms',
        rooms,
        onlineCount: this.clients.size,
      });
    }
  }

  private serializeRoomForClient(room: ArenaRoomState): Record<string, unknown> {
    const currentIncidentId = room.incidentIds[room.roundIndex];
    const currentIncident = currentIncidentId ? getIncidentById(currentIncidentId) : undefined;
    const hideCorrectAnswer = room.phase === 'question';

    return {
      roomCode: room.roomCode,
      config: room.config,
      phase: room.phase,
      roundIndex: room.roundIndex,
      totalRounds: room.incidentIds.length || room.config.totalRounds,
      roundStartedAt: room.roundStartedAt,
      roundEndsAt: room.roundEndsAt,
      revealEndsAt: room.revealEndsAt,
      serverNow: Date.now(),
      players: room.players.map((p) => ({
        clientId: p.clientId,
        displayName: p.displayName,
        tier: p.tier,
        score: p.score,
        streak: p.streak,
        correctCount: p.correctCount,
        isHost: p.isHost,
        connected: p.connected,
        hasAnswered: p.lockedAnswerId !== null,
        lockedAnswerId: hideCorrectAnswer ? null : p.lockedAnswerId,
        lastRoundDelta: hideCorrectAnswer ? 0 : p.lastRoundDelta,
        lastRoundCorrect: hideCorrectAnswer ? null : p.lastRoundCorrect,
      })),
      incident: currentIncident
        ? {
            id: currentIncident.id,
            category: currentIncident.category,
            severity: currentIncident.severity,
            actor: currentIncident.actor,
            toolName: currentIncident.toolName,
            payloadPreview: currentIncident.payloadPreview,
            prompt: currentIncident.prompt,
            options: getShuffledOptions(
              currentIncident.options,
              `${room.roomCode}:${room.roundIndex}:${currentIncident.id}`,
            ),
            correctOptionId: hideCorrectAnswer ? null : currentIncident.correctOptionId,
            gatewayErrorDe: hideCorrectAnswer ? null : currentIncident.gatewayErrorDe,
            explanation: hideCorrectAnswer ? null : currentIncident.explanation,
          }
        : null,
      standings: room.phase === 'finished' ? getRankedStandings(room) : [],
      chat: room.chat,
    };
  }

  private broadcastRoom(room: ArenaRoomState): void {
    const serialized = this.serializeRoomForClient(room);
    for (const client of this.clients.values()) {
      if (client.roomCode === room.roomCode) {
        this.safeSend(client.ws, {
          type: 'room:state',
          room: serialized,
          you: client.clientId,
        });
      }
    }
  }

  private clearRoomTimers(roomCode: string): void {
    const t = this.timers.get(roomCode);
    if (!t) return;
    if (t.roundTimer) clearTimeout(t.roundTimer);
    if (t.revealTimer) clearTimeout(t.revealTimer);
    this.timers.delete(roomCode);
  }

  private scheduleRoundTimeout(room: ArenaRoomState): void {
    this.clearRoomTimers(room.roomCode);
    const delay = Math.max(250, (room.roundEndsAt ?? Date.now()) - Date.now());
    const roundTimer = setTimeout(() => {
      const liveRoom = this.rooms.get(room.roomCode);
      if (!liveRoom || liveRoom.phase !== 'question') return;
      this.enterRevealPhase(liveRoom);
    }, delay);
    this.timers.set(room.roomCode, { roundTimer, revealTimer: null });
  }

  private enterRevealPhase(room: ArenaRoomState): void {
    this.clearRoomTimers(room.roomCode);
    const now = Date.now();
    revealRoundInRoom(room, now);
    this.broadcastRoom(room);

    const revealTimer = setTimeout(() => {
      const liveRoom = this.rooms.get(room.roomCode);
      if (!liveRoom || liveRoom.phase !== 'reveal') return;
      this.advanceFromReveal(liveRoom);
    }, ARENA_REVEAL_DURATION_MS);

    this.timers.set(room.roomCode, { roundTimer: null, revealTimer });
  }

  private advanceFromReveal(room: ArenaRoomState): void {
    this.clearRoomTimers(room.roomCode);
    const now = Date.now();
    const nextPhase = advanceRoomRound(room, now);
    this.broadcastRoom(room);
    this.broadcastLobby();
    if (nextPhase === 'question') {
      this.scheduleRoundTimeout(room);
    }
  }

  private leaveCurrentRoom(client: ConnectedClient): void {
    if (!client.roomCode) return;
    const room = this.rooms.get(client.roomCode);
    client.roomCode = null;
    if (!room) return;

    removePlayerFromRoom(room, client.clientId);
    if (room.players.length === 0) {
      this.clearRoomTimers(room.roomCode);
      this.rooms.delete(room.roomCode);
    } else {
      this.broadcastRoom(room);
    }
    this.broadcastLobby();
  }

  private handleConnection(ws: WebSocket): void {
    const client: ConnectedClient = {
      ws,
      clientId: `p_${crypto.randomBytes(6).toString('hex')}`,
      displayName: 'Guest',
      tier: 'free',
      roomCode: null,
    };
    this.clients.set(ws, client);

    this.safeSend(ws, {
      type: 'welcome',
      clientId: client.clientId,
      rooms: this.getPublicRooms(),
      onlineCount: this.clients.size,
    });
    this.broadcastLobby();

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        this.safeSend(ws, { type: 'error', message: 'Malformed message.' });
        return;
      }

      const eventType = typeof msg.type === 'string' ? msg.type : '';
      switch (eventType) {
        case 'identity:set': {
          const check = sanitizeCallsign(msg.displayName);
          if (!check.ok) {
            this.safeSend(ws, { type: 'error', message: check.error });
            return;
          }
          const requestedTier: AccountTier =
            msg.tier === 'gmail' && typeof msg.uid === 'string' && msg.uid.length > 0
              ? 'gmail'
              : 'free';
          client.displayName = check.value;
          client.tier = requestedTier;
          client.uid = requestedTier === 'gmail' ? String(msg.uid).slice(0, 128) : undefined;
          this.safeSend(ws, {
            type: 'identity:ack',
            clientId: client.clientId,
            displayName: client.displayName,
            tier: client.tier,
          });
          break;
        }

        case 'room:create': {
          const nameCheck = sanitizeCallsign(msg.displayName ?? client.displayName);
          if (!nameCheck.ok) {
            this.safeSend(ws, { type: 'error', message: nameCheck.error });
            return;
          }
          const tier: AccountTier =
            msg.tier === 'gmail' && typeof msg.uid === 'string' && msg.uid.length > 0
              ? 'gmail'
              : 'free';
          client.displayName = nameCheck.value;
          client.tier = tier;
          client.uid = tier === 'gmail' ? String(msg.uid).slice(0, 128) : undefined;

          const configCheck = validateRoomConfig(tier, {
            roomName: msg.roomName,
            visibility: msg.visibility,
            totalRounds: msg.totalRounds,
          });
          if (!configCheck.ok) {
            this.safeSend(ws, { type: 'error', message: configCheck.error });
            return;
          }

          this.leaveCurrentRoom(client);
          const roomCode = generateRoomCode(new Set(this.rooms.keys()));
          const room = createRoomState(
            roomCode,
            configCheck.config,
            {
              clientId: client.clientId,
              displayName: client.displayName,
              tier: client.tier,
              uid: client.uid,
            },
            Date.now(),
          );
          this.rooms.set(roomCode, room);
          client.roomCode = roomCode;
          this.broadcastRoom(room);
          this.broadcastLobby();
          break;
        }

        case 'room:join': {
          const code = typeof msg.roomCode === 'string' ? msg.roomCode.trim().toUpperCase() : '';
          if (!code) {
            this.safeSend(ws, { type: 'error', message: 'Enter a valid room code (e.g. AC-7K2M).' });
            return;
          }
          const nameCheck = sanitizeCallsign(msg.displayName ?? client.displayName);
          if (!nameCheck.ok) {
            this.safeSend(ws, { type: 'error', message: nameCheck.error });
            return;
          }
          const tier: AccountTier =
            msg.tier === 'gmail' && typeof msg.uid === 'string' && msg.uid.length > 0
              ? 'gmail'
              : 'free';
          client.displayName = nameCheck.value;
          client.tier = tier;
          client.uid = tier === 'gmail' ? String(msg.uid).slice(0, 128) : undefined;

          const target = this.rooms.get(code);
          if (!target) {
            this.safeSend(ws, { type: 'error', message: `Room ${code} was not found.` });
            return;
          }
          if (client.roomCode && client.roomCode !== code) {
            this.leaveCurrentRoom(client);
          }

          const joined = addPlayerToRoom(target, {
            clientId: client.clientId,
            displayName: client.displayName,
            tier: client.tier,
            uid: client.uid,
          });
          if (!joined.ok) {
            this.safeSend(ws, { type: 'error', message: joined.error });
            return;
          }
          client.roomCode = target.roomCode;
          this.broadcastRoom(target);
          this.broadcastLobby();
          break;
        }

        case 'room:leave': {
          this.leaveCurrentRoom(client);
          this.safeSend(ws, { type: 'room:left' });
          break;
        }

        case 'room:chat': {
          if (!client.roomCode) return;
          const room = this.rooms.get(client.roomCode);
          if (!room) return;
          const text = sanitizeChatText(msg.text);
          if (!text) return;
          const chatMsg: ArenaChatMessage = {
            id:
              typeof msg.clientMsgId === 'string' && msg.clientMsgId.length > 0
                ? msg.clientMsgId.slice(0, 64)
                : `msg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            clientId: client.clientId,
            senderName: client.displayName,
            tier: client.tier,
            text,
            timestamp: Date.now(),
          };
          if (appendChatMessageIdempotent(room, chatMsg)) {
            this.broadcastRoom(room);
          }
          break;
        }

        case 'match:start': {
          if (!client.roomCode) return;
          const room = this.rooms.get(client.roomCode);
          if (!room) return;
          const me = room.players.find((p) => p.clientId === client.clientId);
          if (!me?.isHost) {
            this.safeSend(ws, { type: 'error', message: 'Only the room host can start the match.' });
            return;
          }
          const started = startMatchInRoom(room, Date.now());
          if (!started.ok) {
            this.safeSend(ws, { type: 'error', message: started.error });
            return;
          }
          this.broadcastRoom(room);
          this.broadcastLobby();
          this.scheduleRoundTimeout(room);
          break;
        }

        case 'match:answer': {
          if (!client.roomCode) return;
          const room = this.rooms.get(client.roomCode);
          if (!room) return;
          const optionId = typeof msg.optionId === 'string' ? msg.optionId : '';
          const res = submitAnswerInRoom(room, client.clientId, optionId, Date.now());
          if (!res.ok) {
            this.safeSend(ws, { type: 'error', message: res.error });
            return;
          }
          if (res.allAnswered) {
            this.enterRevealPhase(room);
          } else {
            this.broadcastRoom(room);
          }
          break;
        }

        case 'match:next': {
          if (!client.roomCode) return;
          const room = this.rooms.get(client.roomCode);
          if (!room || room.phase !== 'reveal') return;
          const me = room.players.find((p) => p.clientId === client.clientId);
          if (!me?.isHost) return;
          this.advanceFromReveal(room);
          break;
        }

        case 'match:rematch': {
          if (!client.roomCode) return;
          const room = this.rooms.get(client.roomCode);
          if (!room) return;
          const me = room.players.find((p) => p.clientId === client.clientId);
          if (!me?.isHost) return;
          this.clearRoomTimers(room.roomCode);
          room.phase = 'lobby';
          room.roundIndex = 0;
          room.incidentIds = [];
          room.roundStartedAt = null;
          room.roundEndsAt = null;
          room.revealEndsAt = null;
          for (const p of room.players) {
            p.score = 0;
            p.streak = 0;
            p.correctCount = 0;
            p.lockedAnswerId = null;
            p.lastRoundDelta = 0;
            p.lastRoundCorrect = null;
          }
          this.broadcastRoom(room);
          this.broadcastLobby();
          break;
        }

        default:
          break;
      }
    });

    ws.on('close', () => {
      this.leaveCurrentRoom(client);
      this.clients.delete(ws);
      this.broadcastLobby();
    });
  }
}
