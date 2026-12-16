import crypto from 'node:crypto';
import { Response } from 'express';
import { AppError } from '../../lib/errors';

const ROOM_TTL_MS = 10 * 60 * 1000;
const RELAY_SLIDING_EXTENSION_MS = 2 * 60 * 1000;
const MAX_ACTIVE_ROOMS = 500;
const MAX_FAILED_PIN_ATTEMPTS = 5;
const MAX_QUEUED_EVENTS_PER_PEER = 64;
const MAX_RELAY_QUEUE_ITEMS = 48;
const MAX_RELAY_DRAIN_PER_POLL = 12;
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type PeerRole = 'sender' | 'receiver';

export interface QueuedRoomEvent {
  event: string;
  data: unknown;
}

interface RoomRecord {
  code: string;
  pin: string;
  senderToken: string;
  receiverToken: string | null;
  failedPinAttempts: number;
  expiresAt: number;
  senderStream: Response | null;
  receiverStream: Response | null;
  senderQueue: QueuedRoomEvent[];
  receiverQueue: QueuedRoomEvent[];
  senderRelayQueue: QueuedRoomEvent[];
  receiverRelayQueue: QueuedRoomEvent[];
}

function generateRoomCode(length = 8): string {
  const bytes = crypto.randomBytes(length);
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

function generatePin(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

function tokensEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function writeSseEvent(res: Response, event: string, data: unknown): void {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export class P2pRoomStore {
  private readonly rooms = new Map<string, RoomRecord>();
  private readonly cleanupTimer: NodeJS.Timeout;

  constructor() {
    this.cleanupTimer = setInterval(() => this.pruneExpired(), 60 * 1000);
    this.cleanupTimer.unref();
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      if (room.expiresAt <= now) {
        this.closeRoomInternal(code, 'expired');
      }
    }
  }

  private getActiveRoom(code: string): RoomRecord {
    const room = this.rooms.get(code);
    if (!room) {
      throw new AppError(404, 'NOT_FOUND', 'Share room not found or expired.');
    }
    if (room.expiresAt <= Date.now()) {
      this.closeRoomInternal(code, 'expired');
      throw new AppError(404, 'NOT_FOUND', 'Share room has expired.');
    }
    return room;
  }

  private pushEvent(room: RoomRecord, target: PeerRole, event: string, data: unknown): void {
    const stream = target === 'sender' ? room.senderStream : room.receiverStream;
    const queue = target === 'sender' ? room.senderQueue : room.receiverQueue;

    if (stream && !stream.writableEnded) {
      writeSseEvent(stream, event, data);
      return;
    }

    if (queue.length >= MAX_QUEUED_EVENTS_PER_PEER) {
      queue.shift();
    }
    queue.push({ event, data });
  }

  private closeRoomInternal(code: string, reason: 'closed' | 'expired' | 'locked'): void {
    const room = this.rooms.get(code);
    if (!room) return;
    this.rooms.delete(code);

    for (const stream of [room.senderStream, room.receiverStream]) {
      if (stream && !stream.writableEnded) {
        writeSseEvent(stream, 'room_closed', { reason });
        stream.end();
      }
    }
  }

  createRoom(): { roomCode: string; pin: string; senderToken: string; expiresAt: string } {
    this.pruneExpired();
    if (this.rooms.size >= MAX_ACTIVE_ROOMS) {
      throw new AppError(
        503,
        'SERVICE_BUSY',
        'Too many active share sessions right now. Please try again shortly.'
      );
    }

    let code = generateRoomCode();
    while (this.rooms.has(code)) {
      code = generateRoomCode();
    }

    const pin = generatePin();
    const senderToken = crypto.randomBytes(24).toString('hex');
    const expiresAt = Date.now() + ROOM_TTL_MS;

    this.rooms.set(code, {
      code,
      pin,
      senderToken,
      receiverToken: null,
      failedPinAttempts: 0,
      expiresAt,
      senderStream: null,
      receiverStream: null,
      senderQueue: [],
      receiverQueue: [],
      senderRelayQueue: [],
      receiverRelayQueue: [],
    });

    return {
      roomCode: code,
      pin,
      senderToken,
      expiresAt: new Date(expiresAt).toISOString(),
    };
  }

  joinRoom(code: string, pin: string): { receiverToken: string; expiresAt: string } {
    const room = this.getActiveRoom(code);

    if (!tokensEqual(pin, room.pin)) {
      room.failedPinAttempts += 1;
      if (room.failedPinAttempts >= MAX_FAILED_PIN_ATTEMPTS) {
        this.closeRoomInternal(code, 'locked');
        throw new AppError(
          403,
          'FORBIDDEN',
          'Too many incorrect PIN attempts. This share session has been locked.'
        );
      }
      throw new AppError(403, 'FORBIDDEN', 'Incorrect PIN. Please check with the sender.');
    }

    if (room.receiverToken) {
      throw new AppError(
        409,
        'CONFLICT',
        'A receiver is already connected to this share link.'
      );
    }

    const receiverToken = crypto.randomBytes(24).toString('hex');
    room.receiverToken = receiverToken;
    this.pushEvent(room, 'sender', 'peer_joined', { joinedAt: new Date().toISOString() });

    return {
      receiverToken,
      expiresAt: new Date(room.expiresAt).toISOString(),
    };
  }

  attachEventStream(
    code: string,
    role: PeerRole | undefined,
    token: string,
    res: Response
  ): () => void {
    const room = this.getActiveRoom(code);
    const isSender = tokensEqual(token, room.senderToken);
    const isReceiver = room.receiverToken ? tokensEqual(token, room.receiverToken) : false;

    if (!isSender && !isReceiver) {
      throw new AppError(403, 'FORBIDDEN', 'Invalid peer credentials for this share room.');
    }

    const resolvedRole: PeerRole = isSender ? 'sender' : 'receiver';
    if (role && role !== resolvedRole) {
      throw new AppError(403, 'FORBIDDEN', 'Invalid peer role for this share room.');
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const prevStream = resolvedRole === 'sender' ? room.senderStream : room.receiverStream;
    if (prevStream && !prevStream.writableEnded) {
      prevStream.end();
    }

    if (resolvedRole === 'sender') {
      room.senderStream = res;
    } else {
      room.receiverStream = res;
    }

    writeSseEvent(res, 'ready', {
      role: resolvedRole,
      expiresAt: new Date(room.expiresAt).toISOString(),
    });

    const queue = resolvedRole === 'sender' ? room.senderQueue : room.receiverQueue;
    while (queue.length > 0) {
      const next = queue.shift()!;
      writeSseEvent(res, next.event, next.data);
    }

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 20_000);
    heartbeat.unref();

    return () => {
      clearInterval(heartbeat);
      const current = this.rooms.get(code);
      if (!current) return;
      if (resolvedRole === 'sender' && current.senderStream === res) {
        current.senderStream = null;
      } else if (resolvedRole === 'receiver' && current.receiverStream === res) {
        current.receiverStream = null;
      }
    };
  }

  pollEvents(
    code: string,
    role: PeerRole | undefined,
    token: string
  ): {
    role: PeerRole;
    expiresAt: string;
    events: Array<{ event: string; data: unknown }>;
  } {
    const room = this.getActiveRoom(code);
    const isSender = tokensEqual(token, room.senderToken);
    const isReceiver = room.receiverToken ? tokensEqual(token, room.receiverToken) : false;

    if (!isSender && !isReceiver) {
      throw new AppError(403, 'FORBIDDEN', 'Invalid peer credentials for this share room.');
    }

    const resolvedRole: PeerRole = isSender ? 'sender' : 'receiver';
    if (role && role !== resolvedRole) {
      throw new AppError(403, 'FORBIDDEN', 'Invalid peer role for this share room.');
    }

    const queue = resolvedRole === 'sender' ? room.senderQueue : room.receiverQueue;
    const relayQueue =
      resolvedRole === 'sender' ? room.senderRelayQueue : room.receiverRelayQueue;
    const signalEvents = queue.splice(0, queue.length);
    const relayEvents = relayQueue.splice(0, MAX_RELAY_DRAIN_PER_POLL);
    const events = [...signalEvents, ...relayEvents];
    return {
      role: resolvedRole,
      expiresAt: new Date(room.expiresAt).toISOString(),
      events,
    };
  }

  relaySignal(
    code: string,
    token: string,
    signal: { type: 'offer' | 'answer' | 'ice' | 'relay_start'; payload: Record<string, unknown> }
  ): void {
    const room = this.getActiveRoom(code);
    if (tokensEqual(token, room.senderToken)) {
      this.pushEvent(room, 'receiver', 'signal', {
        from: 'sender',
        type: signal.type,
        payload: signal.payload,
      });
      return;
    }

    if (room.receiverToken && tokensEqual(token, room.receiverToken)) {
      this.pushEvent(room, 'sender', 'signal', {
        from: 'receiver',
        type: signal.type,
        payload: signal.payload,
      });
      return;
    }

    throw new AppError(403, 'FORBIDDEN', 'Invalid peer credentials for this share room.');
  }

  relayPayload(
    code: string,
    token: string,
    body: {
      kind: 'control' | 'chunk';
      fileIndex?: number;
      seq?: number;
      data: string;
    }
  ): { queued: boolean } {
    const room = this.getActiveRoom(code);
    const isSender = tokensEqual(token, room.senderToken);
    const isReceiver = room.receiverToken ? tokensEqual(token, room.receiverToken) : false;

    if (!isSender && !isReceiver) {
      throw new AppError(403, 'FORBIDDEN', 'Invalid peer credentials for this share room.');
    }

    // Extend TTL slightly while active encrypted relay transfer is running
    room.expiresAt = Math.max(room.expiresAt, Date.now() + RELAY_SLIDING_EXTENSION_MS);

    const targetRole: PeerRole = isSender ? 'receiver' : 'sender';
    const targetQueue =
      targetRole === 'sender' ? room.senderRelayQueue : room.receiverRelayQueue;

    if (body.kind === 'chunk' && targetQueue.length >= MAX_RELAY_QUEUE_ITEMS) {
      return { queued: false };
    }

    if (targetQueue.length >= MAX_RELAY_QUEUE_ITEMS + 32) {
      return { queued: false };
    }

    targetQueue.push({
      event: 'relay_msg',
      data: {
        from: isSender ? 'sender' : 'receiver',
        kind: body.kind,
        fileIndex: body.fileIndex,
        seq: body.seq,
        data: body.data,
      },
    });
    return { queued: true };
  }

  closeRoom(code: string, token: string): void {
    const room = this.getActiveRoom(code);
    const isSender = tokensEqual(token, room.senderToken);
    const isReceiver = room.receiverToken ? tokensEqual(token, room.receiverToken) : false;
    if (!isSender && !isReceiver) {
      throw new AppError(403, 'FORBIDDEN', 'Invalid peer credentials for this share room.');
    }
    this.closeRoomInternal(code, 'closed');
  }
}

