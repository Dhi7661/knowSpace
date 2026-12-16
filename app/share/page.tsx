'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import QRCode from 'qrcode';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  FolderOpen,
  KeyRound,
  Loader2,
  Lock,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Upload,
  Wifi,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { ApiDocument, listAllDocuments } from '@/lib/api/documents';
import { ApiError } from '@/lib/api/types';
import {
  closeP2pRoom,
  computeSha256Hex,
  createP2pRoom,
  decryptChunkFrame,
  encryptChunkFrame,
  formatBytes,
  generateTransferKeyString,
  importAesKeyFromString,
  joinP2pRoom,
  MAX_P2P_FILE_BYTES,
  MAX_P2P_FILE_MB,
  P2P_CHUNK_BYTES,
  P2P_ICE_SERVERS,
  P2pFileMeta,
  P2pPolledEvent,
  P2pTransferAck,
  pollP2pEvents,
  sendP2pSignal,
} from '@/lib/p2p';

type ShareMode = 'send' | 'receive';

type TransferStatus =
  | 'idle'
  | 'creating'
  | 'waiting'
  | 'connecting'
  | 'transferring'
  | 'verifying'
  | 'completed'
  | 'error';

const BUFFER_LOW_THRESHOLD = 256 * 1024;
const BUFFER_HIGH_WATERMARK = 1024 * 1024;

function parseKeyFromHash(hash: string): string {
  const cleaned = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!cleaned) return '';
  const params = new URLSearchParams(cleaned);
  return params.get('k')?.trim() ?? '';
}

function parseSharedInput(raw: string): { roomCode: string; key: string } | null {
  const trimmed = raw.trim();
  if (!trimmed.includes('://') && !trimmed.includes('room=')) return null;
  try {
    const url = trimmed.startsWith('http')
      ? new URL(trimmed)
      : new URL(trimmed, 'https://knowspace.local');
    const roomCode = (url.searchParams.get('room') ?? '').trim().toUpperCase();
    const key = parseKeyFromHash(url.hash);
    if (!roomCode) return null;
    return { roomCode, key };
  } catch {
    return null;
  }
}

function waitForBufferedAmountLow(dc: RTCDataChannel): Promise<void> {
  if (dc.bufferedAmount <= BUFFER_HIGH_WATERMARK) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const onLow = () => {
      cleanup();
      resolve();
    };
    const onClose = () => {
      cleanup();
      reject(new Error('Peer connection closed during file transfer.'));
    };
    const onError = () => {
      cleanup();
      reject(new Error('Data channel error during file transfer.'));
    };
    const cleanup = () => {
      dc.removeEventListener('bufferedamountlow', onLow);
      dc.removeEventListener('close', onClose);
      dc.removeEventListener('error', onError);
    };
    dc.addEventListener('bufferedamountlow', onLow);
    dc.addEventListener('close', onClose);
    dc.addEventListener('error', onError);
  });
}

function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 B/s';
  return `${formatBytes(bytesPerSec)}/s`;
}

function DirectShareContent() {
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const initialRoomParam = (searchParams.get('room') ?? '').trim().toUpperCase();

  const [mode, setMode] = useState<ShareMode>(initialRoomParam ? 'receive' : 'send');

  // Sender state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [roomCode, setRoomCode] = useState('');
  const [roomPin, setRoomPin] = useState('');
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPin, setCopiedPin] = useState(false);

  // Optional signed-in library picker
  const [showLibrary, setShowLibrary] = useState(false);
  const [libraryDocs, setLibraryDocs] = useState<ApiDocument[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [loadingLibraryId, setLoadingLibraryId] = useState<string | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);

  // Receiver state
  const [receiveRoomCode, setReceiveRoomCode] = useState(initialRoomParam);
  const [receiveKey, setReceiveKey] = useState('');
  const [receivePin, setReceivePin] = useState('');
  const [incomingMeta, setIncomingMeta] = useState<P2pFileMeta | null>(null);
  const [receivedFileUrl, setReceivedFileUrl] = useState<string | null>(null);
  const [receivedFileName, setReceivedFileName] = useState('');
  const [verifiedSha256, setVerifiedSha256] = useState(false);

  // Shared transfer status & metrics
  const [status, setStatus] = useState<TransferStatus>('idle');
  const [statusNote, setStatusNote] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [transferredBytes, setTransferredBytes] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [speedBytesPerSec, setSpeedBytesPerSec] = useState(0);

  // Connection refs
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const pollActiveRef = useRef(false);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const roomSessionRef = useRef<{ code: string; token: string } | null>(null);
  const completedRef = useRef(false);
  const downloadUrlRef = useRef<string | null>(null);

  // Receiver chunk buffers kept in refs to avoid React re-render overhead per 64KB chunk
  const receiveChunksRef = useRef<Uint8Array[]>([]);
  const receiveBytesRef = useRef(0);
  const receiveMetaRef = useRef<P2pFileMeta | null>(null);
  const receiveAesKeyRef = useRef<CryptoKey | null>(null);
  const transferStartMsRef = useRef(0);
  const lastUiTickRef = useRef(0);

  const stopSignalingPoll = useCallback(() => {
    pollActiveRef.current = false;
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const cleanupTransport = useCallback(
    async (notifyServer: boolean) => {
      stopSignalingPoll();
      if (dcRef.current) {
        try {
          dcRef.current.close();
        } catch {
          // Ignore close errors
        }
        dcRef.current = null;
      }
      if (pcRef.current) {
        try {
          pcRef.current.close();
        } catch {
          // Ignore close errors
        }
        pcRef.current = null;
      }
      pendingIceRef.current = [];
      const active = roomSessionRef.current;
      roomSessionRef.current = null;
      if (notifyServer && active) {
        await closeP2pRoom(active.code, active.token).catch(() => undefined);
      }
    },
    [stopSignalingPoll]
  );

  const startSignalingPoll = useCallback(
    (params: {
      code: string;
      role: 'sender' | 'receiver';
      token: string;
      onEvent: (evt: P2pPolledEvent) => Promise<void>;
    }) => {
      stopSignalingPoll();
      pollActiveRef.current = true;
      let consecutiveFailures = 0;

      const tick = async () => {
        if (!pollActiveRef.current) return;
        try {
          const data = await pollP2pEvents(params.code, params.role, params.token);
          if (!pollActiveRef.current) return;
          consecutiveFailures = 0;
          for (const evt of data.events) {
            if (!pollActiveRef.current) return;
            await params.onEvent(evt);
          }
        } catch (err) {
          if (!pollActiveRef.current) return;
          const isTerminal =
            err instanceof ApiError &&
            (err.status === 400 || err.status === 403 || err.status === 404);
          consecutiveFailures += 1;
          if (isTerminal || consecutiveFailures >= 5) {
            if (!completedRef.current) {
              setStatus('error');
              setErrorMessage(
                err instanceof ApiError
                  ? err.message
                  : 'Lost connection to signaling server.'
              );
              void cleanupTransport(false);
            }
            return;
          }
        }
        if (pollActiveRef.current) {
          pollTimerRef.current = window.setTimeout(() => {
            void tick();
          }, 750);
        }
      };

      void tick();
    },
    [cleanupTransport, stopSignalingPoll]
  );

  // Read #k= fragment on client mount without triggering synchronous setState in effect
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled || typeof window === 'undefined') return;
      const hashKey = parseKeyFromHash(window.location.hash);
      if (hashKey) {
        setReceiveKey((prev) => prev || hashKey);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Render QR code locally when shareUrl changes (secret #k= never leaves browser)
  useEffect(() => {
    if (!shareUrl) return;
    let cancelled = false;
    QRCode.toDataURL(shareUrl, {
      width: 224,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#1a1c19', light: '#ffffff' },
    })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [shareUrl]);

  // Clean up transport and object URLs on unmount
  useEffect(() => {
    return () => {
      void cleanupTransport(true);
      if (downloadUrlRef.current) {
        URL.revokeObjectURL(downloadUrlRef.current);
        downloadUrlRef.current = null;
      }
    };
  }, [cleanupTransport]);

  const resetTransferState = useCallback(
    async (notifyServer = true) => {
      await cleanupTransport(notifyServer);
      completedRef.current = false;
      receiveChunksRef.current = [];
      receiveBytesRef.current = 0;
      receiveMetaRef.current = null;
      receiveAesKeyRef.current = null;
      setRoomCode('');
      setRoomPin('');
      setExpiresAt(null);
      setShareUrl('');
      setQrDataUrl('');
      setIncomingMeta(null);
      setVerifiedSha256(false);
      setTransferredBytes(0);
      setTotalBytes(0);
      setSpeedBytesPerSec(0);
      setStatus('idle');
      setStatusNote('');
      setErrorMessage(null);
    },
    [cleanupTransport]
  );

  const handleModeChange = (nextMode: ShareMode) => {
    if (nextMode === mode) return;
    void resetTransferState(true);
    setMode(nextMode);
  };

  const acceptLocalFile = (file: File | null) => {
    if (!file) return;
    setErrorMessage(null);
    if (file.size <= 0) {
      setErrorMessage('The selected file is empty (0 bytes).');
      return;
    }
    if (file.size > MAX_P2P_FILE_BYTES) {
      setErrorMessage(
        `File is ${formatBytes(file.size)}. Direct P2P share currently supports up to ${MAX_P2P_FILE_MB} MB.`
      );
      return;
    }
    if (status !== 'idle') {
      void resetTransferState(true);
    }
    setSelectedFile(file);
  };

  const handleToggleLibrary = async () => {
    if (showLibrary) {
      setShowLibrary(false);
      return;
    }
    setShowLibrary(true);
    if (libraryDocs.length > 0) return;
    setLoadingLibrary(true);
    setLibraryError(null);
    try {
      const data = await listAllDocuments();
      setLibraryDocs(data.documents.filter((d) => d.status === 'READY'));
    } catch {
      setLibraryError('Unable to load your KnowSpace documents right now.');
    } finally {
      setLoadingLibrary(false);
    }
  };

  const handleSelectLibraryDoc = async (doc: ApiDocument) => {
    setLoadingLibraryId(doc.id);
    setLibraryError(null);
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(doc.id)}/file`, {
        credentials: 'include',
      });
      if (!res.ok) {
        throw new Error('Failed to fetch document file');
      }
      const blob = await res.blob();
      const file = new File([blob], doc.originalFileName, {
        type: doc.mimeType || blob.type || 'application/octet-stream',
      });
      acceptLocalFile(file);
      setShowLibrary(false);
    } catch {
      setLibraryError('Could not load this document into the direct sender.');
    } finally {
      setLoadingLibraryId(null);
    }
  };

  const attachIceCandidateHandler = (
    pc: RTCPeerConnection,
    activeCode: string,
    token: string
  ) => {
    pc.onicecandidate = (event) => {
      if (!event.candidate) return;
      void sendP2pSignal(activeCode, {
        token,
        type: 'ice',
        payload: event.candidate.toJSON() as Record<string, unknown>,
      }).catch(() => undefined);
    };
  };

  const drainPendingIce = async (pc: RTCPeerConnection) => {
    const queue = pendingIceRef.current.splice(0, pendingIceRef.current.length);
    for (const candidate of queue) {
      await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined);
    }
  };

  const startSending = async () => {
    if (!selectedFile) return;
    await resetTransferState(true);
    setStatus('creating');
    setStatusNote('Creating temporary encrypted room...');
    setTotalBytes(selectedFile.size);

    try {
      const keyString = generateTransferKeyString();
      const aesKey = await importAesKeyFromString(keyString);
      const room = await createP2pRoom();
      roomSessionRef.current = { code: room.roomCode, token: room.senderToken };

      const generatedUrl = `${window.location.origin}/share?room=${encodeURIComponent(
        room.roomCode
      )}#k=${encodeURIComponent(keyString)}`;

      setRoomCode(room.roomCode);
      setRoomPin(room.pin);
      setExpiresAt(room.expiresAt);
      setShareUrl(generatedUrl);
      setStatus('waiting');
      setStatusNote('Waiting for the receiver to open the link and enter the PIN...');

      const sendFileOverChannel = async (dc: RTCDataChannel) => {
        try {
          setStatus('transferring');
          setStatusNote('Encrypting and streaming directly peer-to-peer...');
          const buffer = await selectedFile.arrayBuffer();
          const sha256 = await computeSha256Hex(buffer);
          const totalChunks = Math.ceil(buffer.byteLength / P2P_CHUNK_BYTES);

          const meta: P2pFileMeta = {
            type: 'meta',
            name: selectedFile.name,
            size: selectedFile.size,
            mimeType: selectedFile.type || 'application/octet-stream',
            sha256,
            totalChunks,
            encrypted: true,
          };
          dc.send(JSON.stringify(meta));

          const startMs = performance.now();
          let lastTickMs = startMs;
          let sentPlainBytes = 0;

          for (let i = 0; i < totalChunks; i += 1) {
            if (dc.readyState !== 'open') {
              throw new Error('Connection closed while sending chunks.');
            }
            const start = i * P2P_CHUNK_BYTES;
            const end = Math.min(start + P2P_CHUNK_BYTES, buffer.byteLength);
            const plainSlice = new Uint8Array(buffer, start, end - start);
            const encryptedFrame = await encryptChunkFrame(aesKey, plainSlice);

            if (dc.bufferedAmount > BUFFER_HIGH_WATERMARK) {
              await waitForBufferedAmountLow(dc);
            }
            dc.send(encryptedFrame);

            sentPlainBytes += plainSlice.byteLength;
            const now = performance.now();
            if (now - lastTickMs >= 150 || i === totalChunks - 1) {
              lastTickMs = now;
              const elapsedSec = Math.max((now - startMs) / 1000, 0.05);
              setTransferredBytes(sentPlainBytes);
              setSpeedBytesPerSec(sentPlainBytes / elapsedSec);
            }
          }

          dc.send(JSON.stringify({ type: 'eof' }));
          setStatus('verifying');
          setStatusNote('Waiting for receiver SHA-256 checksum confirmation...');
        } catch (err) {
          setStatus('error');
          setErrorMessage(
            err instanceof Error ? err.message : 'Failed while streaming file to peer.'
          );
          await cleanupTransport(false);
        }
      };

      const startPeerOffer = async () => {
        setStatus('connecting');
        setStatusNote('Receiver verified PIN. Negotiating direct P2P path...');
        const pc = new RTCPeerConnection({ iceServers: P2P_ICE_SERVERS });
        pcRef.current = pc;
        attachIceCandidateHandler(pc, room.roomCode, room.senderToken);

        pc.oniceconnectionstatechange = () => {
          if (completedRef.current) return;
          if (pc.iceConnectionState === 'failed') {
            setStatus('error');
            setErrorMessage(
              'Direct P2P connection failed (strict firewall or symmetric NAT). Try connecting both devices to the same Wi-Fi or mobile hotspot, then create a new link.'
            );
            void cleanupTransport(true);
          }
        };

        const dc = pc.createDataChannel('knowspace-p2p', { ordered: true });
        dc.binaryType = 'arraybuffer';
        dc.bufferedAmountLowThreshold = BUFFER_LOW_THRESHOLD;
        dcRef.current = dc;

        dc.onopen = () => {
          stopSignalingPoll();
          void sendFileOverChannel(dc);
        };

        dc.onmessage = (msgEvent) => {
          if (typeof msgEvent.data !== 'string') return;
          try {
            const parsed = JSON.parse(msgEvent.data) as Partial<P2pTransferAck>;
            if (parsed.type === 'ack') {
              completedRef.current = true;
              if (parsed.verified) {
                setVerifiedSha256(true);
                setStatus('completed');
                setStatusNote('Delivered and verified with SHA-256.');
              } else {
                setStatus('error');
                setErrorMessage('Receiver reported a checksum mismatch.');
              }
              void cleanupTransport(true);
            }
          } catch {
            // Ignore malformed peer messages
          }
        };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await sendP2pSignal(room.roomCode, {
          token: room.senderToken,
          type: 'offer',
          payload: { type: offer.type, sdp: offer.sdp ?? '' },
        });
      };

      startSignalingPoll({
        code: room.roomCode,
        role: 'sender',
        token: room.senderToken,
        onEvent: async (evt) => {
          if (evt.event === 'peer_joined') {
            await startPeerOffer();
            return;
          }
          if (evt.event === 'signal') {
            const pc = pcRef.current;
            if (!pc) return;
            const data = evt.data as {
              type: 'offer' | 'answer' | 'ice';
              payload: Record<string, unknown>;
            };
            if (data.type === 'answer') {
              await pc.setRemoteDescription(
                new RTCSessionDescription(data.payload as unknown as RTCSessionDescriptionInit)
              );
              await drainPendingIce(pc);
            } else if (data.type === 'ice') {
              const candidate = data.payload as unknown as RTCIceCandidateInit;
              if (pc.remoteDescription) {
                await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined);
              } else {
                pendingIceRef.current.push(candidate);
              }
            }
            return;
          }
          if (evt.event === 'room_closed' && !completedRef.current) {
            setStatus('error');
            setErrorMessage('This share room expired or was closed.');
            await cleanupTransport(false);
          }
        },
      });
    } catch (err) {
      setStatus('error');
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not create direct share session.'
      );
      await cleanupTransport(true);
    }
  };

  const startReceiving = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = receiveRoomCode.trim().toUpperCase();
    const pin = receivePin.trim();
    const key =
      receiveKey.trim() ||
      (typeof window !== 'undefined' ? parseKeyFromHash(window.location.hash) : '');

    if (!/^[A-Z0-9]{6,12}$/.test(code)) {
      setErrorMessage('Enter a valid room code from the sender.');
      return;
    }
    if (!/^\d{6}$/.test(pin)) {
      setErrorMessage('Enter the 6-digit PIN shown on the sender device.');
      return;
    }
    if (!key) {
      setErrorMessage(
        'Missing encryption key (#k=...). Open the full share link or paste the complete URL into the room field.'
      );
      return;
    }

    await resetTransferState(true);
    if (downloadUrlRef.current) {
      URL.revokeObjectURL(downloadUrlRef.current);
      downloadUrlRef.current = null;
    }
    setReceivedFileUrl(null);
    setReceivedFileName('');

    setStatus('connecting');
    setStatusNote('Verifying PIN and joining P2P session...');

    try {
      const aesKey = await importAesKeyFromString(key);
      receiveAesKeyRef.current = aesKey;

      const joined = await joinP2pRoom(code, pin);
      roomSessionRef.current = { code, token: joined.receiverToken };
      setExpiresAt(joined.expiresAt);
      setStatusNote('PIN verified. Establishing direct encrypted connection...');

      const setupIncomingChannel = (dc: RTCDataChannel) => {
        dc.binaryType = 'arraybuffer';
        dcRef.current = dc;
        dc.onopen = () => {
          stopSignalingPoll();
        };

        dc.onmessage = (msgEvent) => {
          void (async () => {
            if (typeof msgEvent.data === 'string') {
              const msg = JSON.parse(msgEvent.data) as P2pFileMeta | { type: 'eof' };
              if (msg.type === 'meta') {
                if (msg.size > MAX_P2P_FILE_BYTES) {
                  throw new Error(
                    `Sender file (${formatBytes(msg.size)}) exceeds the ${MAX_P2P_FILE_MB} MB limit.`
                  );
                }
                receiveMetaRef.current = msg;
                receiveChunksRef.current = [];
                receiveBytesRef.current = 0;
                transferStartMsRef.current = performance.now();
                lastUiTickRef.current = transferStartMsRef.current;
                setIncomingMeta(msg);
                setTotalBytes(msg.size);
                setTransferredBytes(0);
                setStatus('transferring');
                setStatusNote(`Receiving ${msg.name} directly from sender...`);
              } else if (msg.type === 'eof') {
                const meta = receiveMetaRef.current;
                if (!meta) return;
                setStatus('verifying');
                setStatusNote('Verifying SHA-256 file integrity...');

                const totalReceived = receiveBytesRef.current;
                const combined = new Uint8Array(totalReceived);
                let offset = 0;
                for (const part of receiveChunksRef.current) {
                  combined.set(part, offset);
                  offset += part.byteLength;
                }

                const actualSha = await computeSha256Hex(combined.buffer);
                const matches = actualSha === meta.sha256;
                dc.send(JSON.stringify({ type: 'ack', verified: matches } satisfies P2pTransferAck));

                if (!matches) {
                  throw new Error('SHA-256 integrity check failed. Please retry the transfer.');
                }

                const blob = new Blob([combined], {
                  type: meta.mimeType || 'application/octet-stream',
                });
                const objectUrl = URL.createObjectURL(blob);
                downloadUrlRef.current = objectUrl;
                setReceivedFileUrl(objectUrl);
                setReceivedFileName(meta.name);
                setTransferredBytes(meta.size);
                setVerifiedSha256(true);
                completedRef.current = true;
                setStatus('completed');
                setStatusNote('Transfer complete and verified.');

                // Trigger automatic download
                const anchor = document.createElement('a');
                anchor.href = objectUrl;
                anchor.download = meta.name;
                document.body.appendChild(anchor);
                anchor.click();
                anchor.remove();

                await cleanupTransport(false);
              }
              return;
            }

            if (msgEvent.data instanceof ArrayBuffer) {
              const activeKey = receiveAesKeyRef.current;
              if (!activeKey) return;
              const plain = await decryptChunkFrame(activeKey, msgEvent.data);
              receiveChunksRef.current.push(plain);
              receiveBytesRef.current += plain.byteLength;

              const now = performance.now();
              const expectedSize = receiveMetaRef.current?.size ?? 0;
              if (now - lastUiTickRef.current >= 150 || receiveBytesRef.current >= expectedSize) {
                lastUiTickRef.current = now;
                const elapsedSec = Math.max((now - transferStartMsRef.current) / 1000, 0.05);
                setTransferredBytes(receiveBytesRef.current);
                setSpeedBytesPerSec(receiveBytesRef.current / elapsedSec);
              }
            }
          })().catch((err) => {
            setStatus('error');
            setErrorMessage(
              err instanceof Error ? err.message : 'Failed to decrypt incoming file.'
            );
            void cleanupTransport(true);
          });
        };
      };

      const ensureReceiverPc = () => {
        if (pcRef.current) return pcRef.current;
        const pc = new RTCPeerConnection({ iceServers: P2P_ICE_SERVERS });
        pcRef.current = pc;
        attachIceCandidateHandler(pc, code, joined.receiverToken);

        pc.ondatachannel = (event) => {
          setupIncomingChannel(event.channel);
        };

        pc.oniceconnectionstatechange = () => {
          if (completedRef.current) return;
          if (pc.iceConnectionState === 'failed') {
            setStatus('error');
            setErrorMessage(
              'Direct P2P connection failed (strict firewall or symmetric NAT). Connect both devices to the same Wi-Fi or mobile hotspot and ask the sender for a fresh link.'
            );
            void cleanupTransport(false);
          }
        };
        return pc;
      };

      startSignalingPoll({
        code,
        role: 'receiver',
        token: joined.receiverToken,
        onEvent: async (evt) => {
          if (evt.event === 'signal') {
            const data = evt.data as {
              type: 'offer' | 'answer' | 'ice';
              payload: Record<string, unknown>;
            };
            const pc = ensureReceiverPc();

            if (data.type === 'offer') {
              await pc.setRemoteDescription(
                new RTCSessionDescription(data.payload as unknown as RTCSessionDescriptionInit)
              );
              await drainPendingIce(pc);
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              await sendP2pSignal(code, {
                token: joined.receiverToken,
                type: 'answer',
                payload: { type: answer.type, sdp: answer.sdp ?? '' },
              });
            } else if (data.type === 'ice') {
              const candidate = data.payload as unknown as RTCIceCandidateInit;
              if (pc.remoteDescription) {
                await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => undefined);
              } else {
                pendingIceRef.current.push(candidate);
              }
            }
            return;
          }
          if (evt.event === 'room_closed' && !completedRef.current) {
            setStatus('error');
            setErrorMessage('Sender closed the session or the room expired.');
            await cleanupTransport(false);
          }
        },
      });
    } catch (err) {
      setStatus('error');
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to join share room.'
      );
      await cleanupTransport(false);
    }
  };

  const copyText = async (value: string, target: 'link' | 'pin') => {
    try {
      await navigator.clipboard.writeText(value);
      if (target === 'link') {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 1800);
      } else {
        setCopiedPin(true);
        setTimeout(() => setCopiedPin(false), 1800);
      }
    } catch {
      // Clipboard blocked
    }
  };

  const progressPct =
    totalBytes > 0 ? Math.min(100, Math.round((transferredBytes / totalBytes) * 100)) : 0;

  return (
    <div className="min-h-screen bg-surface text-on-surface py-8 px-4">
      <div className="max-w-3xl mx-auto flex flex-col gap-5">
        <div className="flex items-center justify-between gap-4">
          <Link
            href={user ? '/' : '/login'}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-on-surface-variant hover:text-on-surface"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{user ? 'Back to KnowSpace AI' : 'Sign in to KnowSpace AI'}</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-primary">
            <Lock className="w-3 h-3" />
            <span>E2EE · Zero server storage</span>
          </span>
        </div>

        <section className="bg-surface-container border border-outline-variant rounded-md p-6 sm:p-7 flex flex-col gap-5">
          <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline-variant pb-5">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded bg-primary text-on-primary flex items-center justify-center shrink-0 mt-0.5">
                <BookOpen className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-headline text-xl font-semibold text-on-surface">
                  Direct P2P Document Share
                </h1>
                <p className="text-xs text-on-surface-variant mt-1">
                  Send files directly between desktop and mobile over local Wi-Fi or the internet. No sign-in required.
                </p>
              </div>
            </div>

            <div className="inline-flex rounded border border-outline-variant bg-surface p-0.5 self-start">
              <button
                type="button"
                onClick={() => handleModeChange('send')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                  mode === 'send'
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                Send file
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('receive')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                  mode === 'receive'
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                Receive file
              </button>
            </div>
          </header>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded border border-outline-variant bg-surface p-3 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-on-surface">Zero storage</p>
                <p className="text-[11px] text-on-surface-variant mt-0.5">
                  File bytes stream peer-to-peer and never hit KnowSpace storage.
                </p>
              </div>
            </div>
            <div className="rounded border border-outline-variant bg-surface p-3 flex items-start gap-2">
              <KeyRound className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-on-surface">AES-256-GCM + PIN</p>
                <p className="text-[11px] text-on-surface-variant mt-0.5">
                  Secret key stays in the URL fragment; 6-digit PIN locks after 5 tries.
                </p>
              </div>
            </div>
            <div className="rounded border border-outline-variant bg-surface p-3 flex items-start gap-2">
              <Wifi className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-on-surface">LAN &amp; Cross-network</p>
                <p className="text-[11px] text-on-surface-variant mt-0.5">
                  Same Wi-Fi/hotspot routes directly between your devices at full LAN speed.
                </p>
              </div>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-900 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
              <span>{errorMessage}</span>
            </div>
          )}

          {mode === 'send' ? (
            <div className="flex flex-col gap-4">
              {status === 'idle' || status === 'error' ? (
                <>
                  <label
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      acceptLocalFile(e.dataTransfer.files?.[0] ?? null);
                    }}
                    className={`border-2 border-dashed rounded-md p-6 text-center cursor-pointer transition-colors flex flex-col items-center gap-2 ${
                      isDragging
                        ? 'border-primary bg-primary/5'
                        : 'border-outline-variant bg-surface hover:border-primary/60'
                    }`}
                  >
                    <input
                      type="file"
                      className="sr-only"
                      onChange={(e) => acceptLocalFile(e.target.files?.[0] ?? null)}
                    />
                    <Upload className="w-6 h-6 text-primary" />
                    <div className="text-sm font-medium text-on-surface">
                      {selectedFile
                        ? selectedFile.name
                        : 'Drop any document or file here, or click to browse'}
                    </div>
                    <p className="text-xs text-on-surface-variant">
                      {selectedFile
                        ? `${formatBytes(selectedFile.size)} · Ready to share directly`
                        : `PDF, DOCX, TXT, MD, ZIP, images · up to ${MAX_P2P_FILE_MB} MB`}
                    </p>
                  </label>

                  {user && (
                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleLibrary()}
                        className="self-start inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>
                          {showLibrary
                            ? 'Hide KnowSpace library'
                            : 'Or pick a document from your KnowSpace library'}
                        </span>
                      </button>

                      {showLibrary && (
                        <div className="border border-outline-variant rounded bg-surface p-3 flex flex-col gap-2 max-h-52 overflow-y-auto">
                          {loadingLibrary ? (
                            <div className="flex items-center gap-2 text-xs text-on-surface-variant py-2">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Loading your documents...</span>
                            </div>
                          ) : libraryError ? (
                            <p className="text-xs text-red-700">{libraryError}</p>
                          ) : libraryDocs.length === 0 ? (
                            <p className="text-xs text-on-surface-variant">
                              No ready documents found in your account.
                            </p>
                          ) : (
                            libraryDocs.map((doc) => (
                              <button
                                key={doc.id}
                                type="button"
                                disabled={loadingLibraryId === doc.id}
                                onClick={() => void handleSelectLibraryDoc(doc)}
                                className="flex items-center justify-between gap-3 text-left px-2.5 py-2 rounded border border-outline-variant/60 hover:border-primary hover:bg-surface-container transition-colors"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <FileText className="w-4 h-4 text-primary shrink-0" />
                                  <div className="min-w-0">
                                    <p className="text-xs font-medium text-on-surface truncate">
                                      {doc.originalFileName}
                                    </p>
                                    <p className="text-[11px] text-on-surface-variant">
                                      {formatBytes(doc.fileSize)}
                                    </p>
                                  </div>
                                </div>
                                {loadingLibraryId === doc.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-primary shrink-0" />
                                ) : (
                                  <span className="text-[11px] font-medium text-primary shrink-0">
                                    Select
                                  </span>
                                )}
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <p className="text-[11px] text-on-surface-variant">
                      Keep this tab open until the receiver completes the download.
                    </p>
                    <button
                      type="button"
                      disabled={!selectedFile}
                      onClick={() => void startSending()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary text-xs font-medium disabled:opacity-50 hover:opacity-95 transition-opacity shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Create Share Link &amp; QR</span>
                    </button>
                  </div>
                </>
              ) : (
                <div className="border border-outline-variant rounded-md bg-surface p-4 sm:p-5 flex flex-col gap-5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-on-surface-variant">Sharing file</p>
                      <p className="text-sm font-medium text-on-surface truncate">
                        {selectedFile?.name}
                      </p>
                      <p className="text-[11px] text-on-surface-variant">
                        {selectedFile ? formatBytes(selectedFile.size) : ''}
                        {expiresAt
                          ? ` · Expires ${new Date(expiresAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}`
                          : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void resetTransferState(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-outline-variant text-xs font-medium text-on-surface-variant hover:text-on-surface"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{status === 'completed' ? 'Share another' : 'Cancel'}</span>
                    </button>
                  </div>

                  {shareUrl && status !== 'completed' && (
                    <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-5 items-center border-t border-outline-variant pt-4">
                      <div className="flex flex-col items-center gap-2">
                        {qrDataUrl ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={qrDataUrl}
                            alt="Direct share QR code"
                            className="w-44 h-44 rounded border border-outline-variant bg-white p-1.5"
                          />
                        ) : (
                          <div className="w-44 h-44 rounded border border-outline-variant flex items-center justify-center">
                            <QrCode className="w-6 h-6 text-on-surface-variant" />
                          </div>
                        )}
                        <span className="text-[11px] text-on-surface-variant text-center">
                          Scan from mobile camera
                        </span>
                      </div>

                      <div className="flex flex-col gap-3 min-w-0">
                        <div>
                          <label className="text-[11px] font-medium text-on-surface-variant uppercase tracking-wide">
                            Share Link (includes decryption key)
                          </label>
                          <div className="mt-1 flex items-center gap-2">
                            <input
                              type="text"
                              readOnly
                              value={shareUrl}
                              className="w-full px-2.5 py-1.5 rounded border border-outline-variant bg-surface-container font-mono text-xs text-on-surface"
                            />
                            <button
                              type="button"
                              onClick={() => void copyText(shareUrl, 'link')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-outline-variant text-xs font-medium hover:bg-surface-container shrink-0"
                            >
                              {copiedLink ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-primary" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-4">
                          <div>
                            <span className="text-[11px] font-medium text-on-surface-variant uppercase tracking-wide block">
                              Room Code
                            </span>
                            <span className="font-mono text-base font-semibold tracking-wider text-on-surface">
                              {roomCode}
                            </span>
                          </div>
                          <div>
                            <span className="text-[11px] font-medium text-on-surface-variant uppercase tracking-wide block">
                              One-time 6-digit PIN
                            </span>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-base font-semibold tracking-[0.2em] text-primary">
                                {roomPin}
                              </span>
                              <button
                                type="button"
                                onClick={() => void copyText(roomPin, 'pin')}
                                className="text-xs text-on-surface-variant hover:text-on-surface"
                                title="Copy PIN"
                              >
                                {copiedPin ? (
                                  <Check className="w-3.5 h-3.5 text-primary" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="border-t border-outline-variant pt-4 flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-on-surface">
                        {status === 'completed' ? (
                          <CheckCircle2 className="w-4 h-4 text-primary" />
                        ) : (
                          <Loader2 className="w-4 h-4 animate-spin text-primary" />
                        )}
                        <span>{statusNote || 'Preparing...'}</span>
                      </span>
                      {(status === 'transferring' || status === 'verifying' || status === 'completed') && (
                        <span className="font-mono text-[11px] text-on-surface-variant">
                          {progressPct}% · {formatBytes(transferredBytes)} / {formatBytes(totalBytes)} ·{' '}
                          {formatSpeed(speedBytesPerSec)}
                        </span>
                      )}
                    </div>
                    <div className="h-2 w-full rounded bg-surface-container overflow-hidden">
                      <div
                        className="h-full bg-primary transition-all duration-150"
                        style={{
                          width: `${status === 'completed' ? 100 : progressPct}%`,
                        }}
                      />
                    </div>
                    {verifiedSha256 && (
                      <p className="text-[11px] text-primary">
                        SHA-256 checksum matched on receiver device.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {status === 'idle' || status === 'error' ? (
                <form onSubmit={(e) => void startReceiving(e)} className="flex flex-col gap-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="p2p-room"
                        className="text-xs font-medium text-on-surface"
                      >
                        Room code or full share link
                      </label>
                      <input
                        id="p2p-room"
                        type="text"
                        value={receiveRoomCode}
                        onChange={(e) => {
                          const val = e.target.value;
                          const parsed = parseSharedInput(val);
                          if (parsed) {
                            setReceiveRoomCode(parsed.roomCode);
                            if (parsed.key) setReceiveKey(parsed.key);
                          } else {
                            setReceiveRoomCode(val.toUpperCase());
                          }
                        }}
                        placeholder="e.g. A9K3P7M2"
                        className="px-3 py-2 rounded border border-outline-variant bg-surface font-mono text-sm text-on-surface"
                        required
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="p2p-pin"
                        className="text-xs font-medium text-on-surface"
                      >
                        6-digit PIN from sender
                      </label>
                      <input
                        id="p2p-pin"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={receivePin}
                        onChange={(e) => setReceivePin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="6 digits"
                        className="px-3 py-2 rounded border border-outline-variant bg-surface font-mono text-sm tracking-[0.2em] text-on-surface"
                        required
                      />
                    </div>
                  </div>

                  {!receiveKey && (
                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor="p2p-key"
                        className="text-xs font-medium text-on-surface"
                      >
                        Encryption key (auto-filled when opening a share link)
                      </label>
                      <input
                        id="p2p-key"
                        type="text"
                        value={receiveKey}
                        onChange={(e) => setReceiveKey(e.target.value.trim())}
                        placeholder="Paste key from #k= if you entered the room code manually"
                        className="px-3 py-2 rounded border border-outline-variant bg-surface font-mono text-xs text-on-surface"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <p className="text-[11px] text-on-surface-variant">
                      {receiveKey
                        ? 'End-to-end decryption key loaded from share link.'
                        : 'Tip: You can paste the entire share URL into Room Code.'}
                    </p>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary text-xs font-medium hover:opacity-95 transition-opacity shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Connect &amp; Receive</span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="border border-outline-variant rounded-md bg-surface p-4 sm:p-5 flex flex-col gap-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-on-surface-variant">
                        Room <span className="font-mono">{receiveRoomCode}</span>
                      </p>
                      <p className="text-sm font-medium text-on-surface truncate">
                        {incomingMeta?.name || receivedFileName || 'Waiting for sender metadata...'}
                      </p>
                      {incomingMeta && (
                        <p className="text-[11px] text-on-surface-variant">
                          {formatBytes(incomingMeta.size)}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void resetTransferState(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-outline-variant text-xs font-medium text-on-surface-variant hover:text-on-surface"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{status === 'completed' ? 'Receive another' : 'Cancel'}</span>
                    </button>
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-on-surface">
                        {status === 'completed' ? (
                          <CheckCircle2 className="w-4 h-4 text-primary" />
                        ) : (
                          <Loader2 className="w-4 h-4 animate-spin text-primary" />
                        )}
                        <span>{statusNote || 'Connecting...'}</span>
                      </span>
                      {totalBytes > 0 && (
                        <span className="font-mono text-[11px] text-on-surface-variant">
                          {progressPct}% · {formatBytes(transferredBytes)} / {formatBytes(totalBytes)} ·{' '}
                          {formatSpeed(speedBytesPerSec)}
                        </span>
                      )}
                    </div>
                    <div className="h-2 w-full rounded bg-surface-container overflow-hidden">
                      <div
                        className="h-full bg-primary transition-all duration-150"
                        style={{
                          width: `${status === 'completed' ? 100 : progressPct}%`,
                        }}
                      />
                    </div>
                  </div>

                  {status === 'completed' && receivedFileUrl && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant pt-3">
                      <span className="text-xs text-primary font-medium inline-flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4" />
                        <span>Verified SHA-256 · Decrypted locally</span>
                      </span>
                      <a
                        href={receivedFileUrl}
                        download={receivedFileName}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-primary text-on-primary text-xs font-medium hover:opacity-95"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Save file again</span>
                      </a>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default function DirectSharePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-surface flex items-center justify-center p-4">
          <Loader2 className="w-5 h-5 animate-spin text-primary" />
        </div>
      }
    >
      <DirectShareContent />
    </Suspense>
  );
}

