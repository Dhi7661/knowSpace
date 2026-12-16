import { apiFetch } from './api/client';

export const MAX_P2P_FILE_MB = 200;
export const MAX_P2P_FILE_BYTES = MAX_P2P_FILE_MB * 1024 * 1024;
export const P2P_CHUNK_BYTES = 64 * 1024;

export const P2P_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

export interface CreatedP2pRoom {
  roomCode: string;
  pin: string;
  senderToken: string;
  expiresAt: string;
}

export interface JoinedP2pRoom {
  receiverToken: string;
  expiresAt: string;
}

export interface P2pFileMeta {
  type: 'meta';
  name: string;
  size: number;
  mimeType: string;
  sha256: string;
  totalChunks: number;
  encrypted: boolean;
}

export interface P2pTransferAck {
  type: 'ack';
  verified: boolean;
}

export async function createP2pRoom() {
  return apiFetch<CreatedP2pRoom>('/api/p2p/rooms', {
    method: 'POST',
  });
}

export async function joinP2pRoom(roomCode: string, pin: string) {
  return apiFetch<JoinedP2pRoom>(
    `/api/p2p/rooms/${encodeURIComponent(roomCode)}/join`,
    {
      method: 'POST',
      body: JSON.stringify({ pin }),
    }
  );
}

export interface P2pPolledEvent {
  event: string;
  data: Record<string, unknown>;
}

export interface PolledP2pEvents {
  role: 'sender' | 'receiver';
  expiresAt: string;
  events: P2pPolledEvent[];
}

export async function pollP2pEvents(
  roomCode: string,
  role: 'sender' | 'receiver',
  token: string
) {
  return apiFetch<PolledP2pEvents>(
    `/api/p2p/rooms/${encodeURIComponent(roomCode)}/poll?role=${encodeURIComponent(
      role
    )}&token=${encodeURIComponent(token)}`
  );
}

export async function sendP2pSignal(
  roomCode: string,
  body: {
    token: string;
    type: 'offer' | 'answer' | 'ice';
    payload: Record<string, unknown>;
  }
) {
  return apiFetch<void>(`/api/p2p/rooms/${encodeURIComponent(roomCode)}/signal`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function closeP2pRoom(roomCode: string, token: string) {
  return apiFetch<void>(`/api/p2p/rooms/${encodeURIComponent(roomCode)}`, {
    method: 'DELETE',
    body: JSON.stringify({ token }),
  });
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function generateTransferKeyString(): string {
  const raw = new Uint8Array(32);
  window.crypto.getRandomValues(raw);
  return bytesToBase64Url(raw);
}

export async function importAesKeyFromString(keyString: string): Promise<CryptoKey> {
  const rawBytes = base64UrlToBytes(keyString);
  return window.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(rawBytes),
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptChunkFrame(
  key: CryptoKey,
  plainBytes: Uint8Array
): Promise<ArrayBuffer> {
  const iv = new Uint8Array(12);
  window.crypto.getRandomValues(iv);
  const cipherBuffer = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(plainBytes)
  );
  const out = new Uint8Array(iv.length + cipherBuffer.byteLength);
  out.set(iv, 0);
  out.set(new Uint8Array(cipherBuffer), iv.length);
  return out.buffer;
}

export async function decryptChunkFrame(
  key: CryptoKey,
  frameBuffer: ArrayBuffer
): Promise<Uint8Array> {
  const frame = new Uint8Array(frameBuffer);
  if (frame.byteLength <= 12) {
    throw new Error('Corrupted encrypted chunk frame.');
  }
  const iv = frame.subarray(0, 12);
  const ciphertext = frame.subarray(12);
  const plainBuffer = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(ciphertext)
  );
  return new Uint8Array(plainBuffer);
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await window.crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

