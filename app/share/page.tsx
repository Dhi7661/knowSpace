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
  Trash2,
  Upload,
  Wifi,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { ApiDocument, listAllDocuments } from '@/lib/api/documents';
import { ApiError } from '@/lib/api/types';
import {
  base64ToArrayBuffer,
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
  MAX_P2P_FILES,
  P2P_CHUNK_BYTES,
  P2P_ICE_SERVERS,
  P2P_ICE_TIMEOUT_MS,
  P2P_RELAY_CHUNK_BYTES,
  P2pBatchMeta,
  P2pControlMessage,
  P2pFileMeta,
  P2pPolledEvent,
  pollP2pEvents,
  sendP2pRelay,
  sendP2pRelayBinary,
  sendP2pSignal,
} from '@/lib/p2p';

type ShareMode = 'send' | 'receive';

type TransportMode = 'p2p' | 'relay' | null;

type TransferStatus =
  | 'idle'
  | 'creating'
  | 'waiting'
  | 'connecting'
  | 'transferring'
  | 'verifying'
  | 'completed'
  | 'error';

interface ReceivedFileItem {
  fileIndex: number;
  name: string;
  size: number;
  url: string;
  verified: boolean;
}

const BUFFER_LOW_THRESHOLD = 1024 * 1024;
const BUFFER_HIGH_WATERMARK = 4 * 1024 * 1024;
const P2P_ENCRYPT_BATCH = 8;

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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function DirectShareContent() {
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const initialRoomParam = (searchParams.get('room') ?? '').trim().toUpperCase();

  const [mode, setMode] = useState<ShareMode>(initialRoomParam ? 'receive' : 'send');

  // Sender state (supports multi-file batches)
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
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
  const [batchProgress, setBatchProgress] = useState<{
    currentIndex: number;
    fileCount: number;
    currentName: string;
  } | null>(null);
  const [receivedFiles, setReceivedFiles] = useState<ReceivedFileItem[]>([]);

  // Shared transfer status & metrics
  const [status, setStatus] = useState<TransferStatus>('idle');
  const [transportMode, setTransportMode] = useState<TransportMode>(null);
  const [statusNote, setStatusNote] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [transferredBytes, setTransferredBytes] = useState(0);
  const [totalBytes, setTotalBytes] = useState(0);
  const [speedBytesPerSec, setSpeedBytesPerSec] = useState(0);

  // Connection & transport refs
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const pollActiveRef = useRef(false);
  const pollIntervalRef = useRef(750);
  const iceFallbackTimerRef = useRef<number | null>(null);
  const fallbackTriggeredRef = useRef(false);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const roomSessionRef = useRef<{ code: string; token: string } | null>(null);
  const completedRef = useRef(false);
  const sessionAbortRef = useRef(false);
  const receivedUrlsRef = useRef<string[]>([]);

  // Sender ACK resolvers per fileIndex
  const ackResolversRef = useRef<Map<number, (verified: boolean) => void>>(new Map());

  // Receiver state refs (kept in refs so chunk frames don't churn React state)
  const receiveBatchRef = useRef<P2pBatchMeta | null>(null);
  const receiveCurrentMetaRef = useRef<P2pFileMeta | null>(null);
  const receiveChunksMapRef = useRef<Map<number, Uint8Array>>(new Map());
  const receiveDcSeqRef = useRef(0);
  const receiveCompletedBytesRef = useRef(0);
  const receiveCurrentFileBytesRef = useRef(0);
  const receiveDoneFilesRef = useRef(0);
  const receiveAesKeyRef = useRef<CryptoKey | null>(null);
  const inFlightDecryptsRef = useRef<Set<Promise<void>>>(new Set());
  const transferStartMsRef = useRef(0);
  const lastUiTickRef = useRef(0);

  const totalSelectedBytes = selectedFiles.reduce((sum, f) => sum + f.size, 0);

  const stopIceFallbackTimer = useCallback(() => {
    if (iceFallbackTimerRef.current !== null) {
      window.clearTimeout(iceFallbackTimerRef.current);
      iceFallbackTimerRef.current = null;
    }
  }, []);

  const stopSignalingPoll = useCallback(() => {
    pollActiveRef.current = false;
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const closePeerOnly = useCallback(() => {
    stopIceFallbackTimer();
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
  }, [stopIceFallbackTimer]);

  const clearPendingAcks = useCallback(() => {
    for (const resolver of ackResolversRef.current.values()) {
      resolver(false);
    }
    ackResolversRef.current.clear();
  }, []);

  const cleanupTransport = useCallback(
    async (notifyServer: boolean) => {
      sessionAbortRef.current = true;
      stopSignalingPoll();
      closePeerOnly();
      clearPendingAcks();
      const active = roomSessionRef.current;
      roomSessionRef.current = null;
      if (notifyServer && active) {
        await closeP2pRoom(active.code, active.token).catch(() => undefined);
      }
    },
    [clearPendingAcks, closePeerOnly, stopSignalingPoll]
  );

  const startSignalingPoll = useCallback(
    (params: {
      code: string;
      role: 'sender' | 'receiver';
      token: string;
      intervalMs?: number;
      onEvent: (evt: P2pPolledEvent) => Promise<void>;
    }) => {
      stopSignalingPoll();
      pollActiveRef.current = true;
      pollIntervalRef.current = params.intervalMs ?? 750;
      let consecutiveFailures = 0;

      const tick = async () => {
        if (!pollActiveRef.current) return;
        let hadEvents = false;
        try {
          const data = await pollP2pEvents(params.code, params.role, params.token);
          if (!pollActiveRef.current) return;
          consecutiveFailures = 0;
          hadEvents = data.events.length > 0;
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
          const delayMs = hadEvents ? 0 : pollIntervalRef.current;
          pollTimerRef.current = window.setTimeout(() => {
            void tick();
          }, delayMs);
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
      for (const url of receivedUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      receivedUrlsRef.current = [];
    };
  }, [cleanupTransport]);

  const revokeReceivedUrls = () => {
    for (const url of receivedUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    receivedUrlsRef.current = [];
  };

  const resetTransferState = useCallback(
    async (notifyServer = true) => {
      await cleanupTransport(notifyServer);
      completedRef.current = false;
      fallbackTriggeredRef.current = false;
      sessionAbortRef.current = false;
      receiveBatchRef.current = null;
      receiveCurrentMetaRef.current = null;
      receiveChunksMapRef.current.clear();
      receiveDcSeqRef.current = 0;
      receiveCompletedBytesRef.current = 0;
      receiveCurrentFileBytesRef.current = 0;
      receiveDoneFilesRef.current = 0;
      receiveAesKeyRef.current = null;
      inFlightDecryptsRef.current.clear();
      setRoomCode('');
      setRoomPin('');
      setExpiresAt(null);
      setShareUrl('');
      setQrDataUrl('');
      setBatchProgress(null);
      setTransportMode(null);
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
    revokeReceivedUrls();
    setReceivedFiles([]);
    void resetTransferState(true);
    setMode(nextMode);
  };

  const addLocalFiles = (incoming: File[]) => {
    if (incoming.length === 0) return;
    setErrorMessage(null);

    const nonEmpty = incoming.filter((f) => f.size > 0);
    if (nonEmpty.length === 0) {
      setErrorMessage('Selected file(s) are empty (0 bytes).');
      return;
    }

    const combined = [...selectedFiles];
    for (const file of nonEmpty) {
      const alreadyAdded = combined.some(
        (existing) =>
          existing.name === file.name &&
          existing.size === file.size &&
          existing.lastModified === file.lastModified
      );
      if (!alreadyAdded) {
        combined.push(file);
      }
    }

    if (combined.length > MAX_P2P_FILES) {
      setErrorMessage(`You can send up to ${MAX_P2P_FILES} files per batch.`);
      return;
    }

    const totalSize = combined.reduce((sum, f) => sum + f.size, 0);
    if (totalSize > MAX_P2P_FILE_BYTES) {
      setErrorMessage(
        `Total batch size (${formatBytes(totalSize)}) exceeds the ${MAX_P2P_FILE_MB} MB limit.`
      );
      return;
    }

    if (status !== 'idle') {
      void resetTransferState(true);
    }
    setSelectedFiles(combined);
  };

  const removeSelectedFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
    setErrorMessage(null);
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
      addLocalFiles([file]);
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

  const waitForAck = (fileIndex: number): Promise<boolean> => {
    return new Promise((resolve) => {
      ackResolversRef.current.set(fileIndex, resolve);
    });
  };

  const sendRelayWithBackoff = async (
    code: string,
    body: {
      token: string;
      kind: 'control' | 'chunk';
      fileIndex?: number;
      seq?: number;
      data: string;
    }
  ) => {
    while (!sessionAbortRef.current) {
      const res = await sendP2pRelay(code, body);
      if (res.queued) return;
      await sleep(200);
    }
    throw new Error('Transfer cancelled.');
  };

  const startSending = async () => {
    if (selectedFiles.length === 0) return;
    await resetTransferState(true);
    sessionAbortRef.current = false;
    fallbackTriggeredRef.current = false;

    const batchFiles = [...selectedFiles];
    const batchTotalBytes = batchFiles.reduce((sum, f) => sum + f.size, 0);

    setStatus('creating');
    setStatusNote('Creating temporary encrypted room...');
    setTotalBytes(batchTotalBytes);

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

      const sendBatchOverDataChannel = async (dc: RTCDataChannel) => {
        try {
          setTransportMode('p2p');
          setStatus('transferring');
          const batchMeta: P2pBatchMeta = {
            type: 'batch',
            fileCount: batchFiles.length,
            totalBytes: batchTotalBytes,
          };
          dc.send(JSON.stringify(batchMeta));

          const startMs = performance.now();
          let lastTickMs = startMs;
          let sentTotalBytes = 0;

          for (let fileIndex = 0; fileIndex < batchFiles.length; fileIndex += 1) {
            if (sessionAbortRef.current) throw new Error('Transfer cancelled.');
            const file = batchFiles[fileIndex];
            setBatchProgress({
              currentIndex: fileIndex + 1,
              fileCount: batchFiles.length,
              currentName: file.name,
            });
            setStatusNote(
              `Sending file ${fileIndex + 1} of ${batchFiles.length} directly (E2EE)...`
            );

            const buffer = await file.arrayBuffer();
            const sha256 = await computeSha256Hex(buffer);
            const totalChunks = Math.ceil(buffer.byteLength / P2P_CHUNK_BYTES);

            const meta: P2pFileMeta = {
              type: 'meta',
              fileIndex,
              name: file.name,
              size: file.size,
              mimeType: file.type || 'application/octet-stream',
              sha256,
              totalChunks,
              encrypted: true,
            };
            dc.send(JSON.stringify(meta));

            for (let batchStart = 0; batchStart < totalChunks; batchStart += P2P_ENCRYPT_BATCH) {
              const batchEnd = Math.min(batchStart + P2P_ENCRYPT_BATCH, totalChunks);
              const encryptedBatch = await Promise.all(
                Array.from({ length: batchEnd - batchStart }, async (_, offset) => {
                  const seq = batchStart + offset;
                  const start = seq * P2P_CHUNK_BYTES;
                  const end = Math.min(start + P2P_CHUNK_BYTES, buffer.byteLength);
                  const plainSlice = new Uint8Array(buffer, start, end - start);
                  const frame = await encryptChunkFrame(aesKey, plainSlice);
                  return { frame, plainLen: plainSlice.byteLength };
                })
              );

              for (const item of encryptedBatch) {
                if (dc.readyState !== 'open') {
                  throw new Error('Peer connection closed while sending chunks.');
                }
                if (dc.bufferedAmount > BUFFER_HIGH_WATERMARK) {
                  await waitForBufferedAmountLow(dc);
                }
                dc.send(item.frame);
                sentTotalBytes += item.plainLen;
              }

              const now = performance.now();
              if (now - lastTickMs >= 150 || batchEnd === totalChunks) {
                lastTickMs = now;
                const elapsedSec = Math.max((now - startMs) / 1000, 0.05);
                setTransferredBytes(sentTotalBytes);
                setSpeedBytesPerSec(sentTotalBytes / elapsedSec);
              }
            }

            const ackPromise = waitForAck(fileIndex);
            dc.send(JSON.stringify({ type: 'eof', fileIndex }));
            setStatusNote(`Verifying SHA-256 for ${file.name}...`);
            const verified = await ackPromise;
            if (!verified) {
              throw new Error(`Checksum mismatch reported for ${file.name}.`);
            }
          }

          completedRef.current = true;
          setStatus('completed');
          setStatusNote(
            batchFiles.length === 1
              ? 'Delivered and verified with SHA-256 (Direct P2P).'
              : `All ${batchFiles.length} files delivered and verified (Direct P2P).`
          );
          await cleanupTransport(true);
        } catch (err) {
          if (sessionAbortRef.current) return;
          setStatus('error');
          setErrorMessage(
            err instanceof Error ? err.message : 'Failed while streaming files directly.'
          );
          await cleanupTransport(false);
        }
      };

      const sendBatchOverRelay = async () => {
        if (fallbackTriggeredRef.current || sessionAbortRef.current) return;
        fallbackTriggeredRef.current = true;
        closePeerOnly();

        try {
          setTransportMode('relay');
          setStatus('transferring');
          setStatusNote(
            'Direct path blocked by hotspot/NAT — switched to Encrypted Relay (E2EE)...'
          );
          pollIntervalRef.current = 120;

          await sendP2pSignal(room.roomCode, {
            token: room.senderToken,
            type: 'relay_start',
            payload: {},
          });

          const batchMeta: P2pBatchMeta = {
            type: 'batch',
            fileCount: batchFiles.length,
            totalBytes: batchTotalBytes,
          };
          await sendRelayWithBackoff(room.roomCode, {
            token: room.senderToken,
            kind: 'control',
            data: JSON.stringify(batchMeta),
          });

          const startMs = performance.now();
          let lastTickMs = startMs;
          let sentTotalBytes = 0;

          for (let fileIndex = 0; fileIndex < batchFiles.length; fileIndex += 1) {
            if (sessionAbortRef.current) throw new Error('Transfer cancelled.');
            const file = batchFiles[fileIndex];
            setBatchProgress({
              currentIndex: fileIndex + 1,
              fileCount: batchFiles.length,
              currentName: file.name,
            });
            setStatusNote(
              `Sending file ${fileIndex + 1} of ${batchFiles.length} via Encrypted Relay...`
            );

            const buffer = await file.arrayBuffer();
            const sha256 = await computeSha256Hex(buffer);
            const totalChunks = Math.ceil(buffer.byteLength / P2P_RELAY_CHUNK_BYTES);

            const meta: P2pFileMeta = {
              type: 'meta',
              fileIndex,
              name: file.name,
              size: file.size,
              mimeType: file.type || 'application/octet-stream',
              sha256,
              totalChunks,
              encrypted: true,
            };
            await sendRelayWithBackoff(room.roomCode, {
              token: room.senderToken,
              kind: 'control',
              fileIndex,
              data: JSON.stringify(meta),
            });

            // Pipeline up to 6 binary chunk uploads concurrently (out-of-order safe via seq)
            let nextSeq = 0;
            const workers = Array.from({ length: Math.min(6, totalChunks) }, async () => {
              while (!sessionAbortRef.current) {
                const seq = nextSeq;
                nextSeq += 1;
                if (seq >= totalChunks) return;

                const start = seq * P2P_RELAY_CHUNK_BYTES;
                const end = Math.min(start + P2P_RELAY_CHUNK_BYTES, buffer.byteLength);
                const plainSlice = new Uint8Array(buffer, start, end - start);
                const encryptedFrame = await encryptChunkFrame(aesKey, plainSlice);

                while (!sessionAbortRef.current) {
                  const res = await sendP2pRelayBinary(room.roomCode, {
                    token: room.senderToken,
                    fileIndex,
                    seq,
                    frame: encryptedFrame,
                  });
                  if (res.queued) break;
                  await sleep(100);
                }

                sentTotalBytes += plainSlice.byteLength;
                const now = performance.now();
                if (now - lastTickMs >= 150 || sentTotalBytes >= batchTotalBytes) {
                  lastTickMs = now;
                  const elapsedSec = Math.max((now - startMs) / 1000, 0.05);
                  setTransferredBytes(sentTotalBytes);
                  setSpeedBytesPerSec(sentTotalBytes / elapsedSec);
                }
              }
            });

            await Promise.all(workers);

            const ackPromise = waitForAck(fileIndex);
            await sendRelayWithBackoff(room.roomCode, {
              token: room.senderToken,
              kind: 'control',
              fileIndex,
              data: JSON.stringify({ type: 'eof', fileIndex }),
            });
            setStatusNote(`Verifying SHA-256 for ${file.name}...`);
            const verified = await ackPromise;
            if (!verified) {
              throw new Error(`Checksum mismatch reported for ${file.name}.`);
            }
          }

          completedRef.current = true;
          setStatus('completed');
          setStatusNote(
            batchFiles.length === 1
              ? 'Delivered and verified with SHA-256 (Encrypted Relay).'
              : `All ${batchFiles.length} files delivered and verified (Encrypted Relay).`
          );
          await cleanupTransport(true);
        } catch (err) {
          if (sessionAbortRef.current) return;
          setStatus('error');
          setErrorMessage(
            err instanceof Error ? err.message : 'Encrypted relay transfer failed.'
          );
          await cleanupTransport(false);
        }
      };

      const startPeerOffer = async () => {
        setTransportMode('p2p');
        setStatus('connecting');
        setStatusNote(
          'Receiver verified PIN. Trying direct P2P path (switches to encrypted relay in 12s if blocked)...'
        );

        const pc = new RTCPeerConnection({ iceServers: P2P_ICE_SERVERS });
        pcRef.current = pc;
        attachIceCandidateHandler(pc, room.roomCode, room.senderToken);

        iceFallbackTimerRef.current = window.setTimeout(() => {
          if (!dcRef.current || dcRef.current.readyState !== 'open') {
            void sendBatchOverRelay();
          }
        }, P2P_ICE_TIMEOUT_MS);

        pc.oniceconnectionstatechange = () => {
          if (completedRef.current || fallbackTriggeredRef.current) return;
          if (pc.iceConnectionState === 'failed') {
            void sendBatchOverRelay();
          }
        };

        const dc = pc.createDataChannel('knowspace-p2p', { ordered: true });
        dc.binaryType = 'arraybuffer';
        dc.bufferedAmountLowThreshold = BUFFER_LOW_THRESHOLD;
        dcRef.current = dc;

        dc.onopen = () => {
          stopIceFallbackTimer();
          stopSignalingPoll();
          void sendBatchOverDataChannel(dc);
        };

        dc.onmessage = (msgEvent) => {
          if (typeof msgEvent.data !== 'string') return;
          try {
            const parsed = JSON.parse(msgEvent.data) as Partial<P2pControlMessage>;
            if (parsed.type === 'ack' && typeof parsed.fileIndex === 'number') {
              const resolver = ackResolversRef.current.get(parsed.fileIndex);
              if (resolver) {
                ackResolversRef.current.delete(parsed.fileIndex);
                resolver(Boolean(parsed.verified));
              }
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
          if (evt.event === 'relay_msg') {
            const payload = evt.data as { kind: string; data: string };
            if (payload.kind === 'control') {
              const parsed = JSON.parse(payload.data) as Partial<P2pControlMessage>;
              if (parsed.type === 'ack' && typeof parsed.fileIndex === 'number') {
                const resolver = ackResolversRef.current.get(parsed.fileIndex);
                if (resolver) {
                  ackResolversRef.current.delete(parsed.fileIndex);
                  resolver(Boolean(parsed.verified));
                }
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

  const triggerDownload = (url: string, fileName: string) => {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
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

    revokeReceivedUrls();
    setReceivedFiles([]);
    await resetTransferState(true);
    sessionAbortRef.current = false;

    setStatus('connecting');
    setStatusNote('Verifying PIN and joining session...');

    try {
      const aesKey = await importAesKeyFromString(key);
      receiveAesKeyRef.current = aesKey;

      const joined = await joinP2pRoom(code, pin);
      roomSessionRef.current = { code, token: joined.receiverToken };
      setExpiresAt(joined.expiresAt);
      setStatusNote('PIN verified. Waiting for sender connection offer...');

      const sendReceiverAck = async (fileIndex: number, verified: boolean) => {
        const msg = JSON.stringify({ type: 'ack', fileIndex, verified });
        if (dcRef.current && dcRef.current.readyState === 'open') {
          dcRef.current.send(msg);
          return;
        }
        await sendRelayWithBackoff(code, {
          token: joined.receiverToken,
          kind: 'control',
          fileIndex,
          data: msg,
        });
      };

      const processControlMessage = async (msg: P2pControlMessage) => {
        if (msg.type === 'batch') {
          receiveBatchRef.current = msg;
          receiveCompletedBytesRef.current = 0;
          receiveDoneFilesRef.current = 0;
          transferStartMsRef.current = performance.now();
          lastUiTickRef.current = transferStartMsRef.current;
          setTotalBytes(msg.totalBytes);
          setTransferredBytes(0);
          setStatus('transferring');
          return;
        }

        if (msg.type === 'meta') {
          if (msg.size > MAX_P2P_FILE_BYTES) {
            throw new Error(
              `File ${msg.name} (${formatBytes(msg.size)}) exceeds the ${MAX_P2P_FILE_MB} MB limit.`
            );
          }
          receiveCurrentMetaRef.current = msg;
          receiveChunksMapRef.current.clear();
          receiveDcSeqRef.current = 0;
          receiveCurrentFileBytesRef.current = 0;
          if (!receiveBatchRef.current) {
            transferStartMsRef.current = performance.now();
            lastUiTickRef.current = transferStartMsRef.current;
            setTotalBytes(msg.size);
          }
          const totalFiles = receiveBatchRef.current?.fileCount ?? 1;
          setBatchProgress({
            currentIndex: msg.fileIndex + 1,
            fileCount: totalFiles,
            currentName: msg.name,
          });
          setStatus('transferring');
          setStatusNote(
            totalFiles === 1
              ? `Receiving ${msg.name}...`
              : `Receiving file ${msg.fileIndex + 1} of ${totalFiles}: ${msg.name}...`
          );
          return;
        }

        if (msg.type === 'eof') {
          const meta = receiveCurrentMetaRef.current;
          if (!meta || meta.fileIndex !== msg.fileIndex) return;
          setStatusNote(`Verifying SHA-256 for ${meta.name}...`);

          while (inFlightDecryptsRef.current.size > 0) {
            await Promise.all(Array.from(inFlightDecryptsRef.current));
          }

          const combined = new Uint8Array(receiveCurrentFileBytesRef.current);
          let offset = 0;
          for (let seq = 0; seq < meta.totalChunks; seq += 1) {
            const part = receiveChunksMapRef.current.get(seq);
            if (!part) {
              throw new Error(`Missing chunk ${seq + 1} of ${meta.totalChunks} for ${meta.name}.`);
            }
            combined.set(part, offset);
            offset += part.byteLength;
          }
          receiveChunksMapRef.current.clear();

          const actualSha = await computeSha256Hex(combined.buffer);
          const matches = actualSha === meta.sha256;
          await sendReceiverAck(meta.fileIndex, matches);

          if (!matches) {
            throw new Error(`SHA-256 check failed for ${meta.name}. Please retry.`);
          }

          const blob = new Blob([combined], {
            type: meta.mimeType || 'application/octet-stream',
          });
          const objectUrl = URL.createObjectURL(blob);
          receivedUrlsRef.current.push(objectUrl);

          const item: ReceivedFileItem = {
            fileIndex: meta.fileIndex,
            name: meta.name,
            size: meta.size,
            url: objectUrl,
            verified: true,
          };
          setReceivedFiles((prev) => [...prev, item]);
          receiveCompletedBytesRef.current += meta.size;
          receiveDoneFilesRef.current += 1;
          setTransferredBytes(receiveCompletedBytesRef.current);

          // Space out automatic browser downloads cleanly so multi-file batches aren't dropped
          const delayMs = meta.fileIndex * 250;
          window.setTimeout(() => triggerDownload(objectUrl, meta.name), delayMs);

          const expectedFiles = receiveBatchRef.current?.fileCount ?? 1;
          if (receiveDoneFilesRef.current >= expectedFiles) {
            completedRef.current = true;
            setStatus('completed');
            setStatusNote(
              expectedFiles === 1
                ? 'Transfer complete and verified.'
                : `All ${expectedFiles} files received and verified.`
            );
            await cleanupTransport(false);
          }
        }
      };

      const processEncryptedChunk = async (seq: number, frameBuffer: ArrayBuffer) => {
        const activeKey = receiveAesKeyRef.current;
        if (!activeKey) return;
        const plain = await decryptChunkFrame(activeKey, frameBuffer);
        receiveChunksMapRef.current.set(seq, plain);
        receiveCurrentFileBytesRef.current += plain.byteLength;

        const totalDoneBytes =
          receiveCompletedBytesRef.current + receiveCurrentFileBytesRef.current;
        const expectedBatchTotal =
          receiveBatchRef.current?.totalBytes ?? receiveCurrentMetaRef.current?.size ?? 0;
        const now = performance.now();
        if (now - lastUiTickRef.current >= 150 || totalDoneBytes >= expectedBatchTotal) {
          lastUiTickRef.current = now;
          const elapsedSec = Math.max((now - transferStartMsRef.current) / 1000, 0.05);
          setTransferredBytes(totalDoneBytes);
          setSpeedBytesPerSec(totalDoneBytes / elapsedSec);
        }
      };

      const launchDecrypt = (seq: number, frameBuffer: ArrayBuffer) => {
        const task = processEncryptedChunk(seq, frameBuffer)
          .catch((err) => {
            if (sessionAbortRef.current) return;
            setStatus('error');
            setErrorMessage(
              err instanceof Error ? err.message : 'Failed to decrypt incoming file.'
            );
            void cleanupTransport(true);
          })
          .finally(() => {
            inFlightDecryptsRef.current.delete(task);
          });
        inFlightDecryptsRef.current.add(task);
      };

      const setupIncomingChannel = (dc: RTCDataChannel) => {
        dc.binaryType = 'arraybuffer';
        dcRef.current = dc;
        dc.onopen = () => {
          setTransportMode('p2p');
          stopSignalingPoll();
        };

        dc.onmessage = (msgEvent) => {
          if (typeof msgEvent.data === 'string') {
            const msg = JSON.parse(msgEvent.data) as P2pControlMessage;
            void processControlMessage(msg).catch((err) => {
              if (sessionAbortRef.current) return;
              setStatus('error');
              setErrorMessage(
                err instanceof Error ? err.message : 'Failed to process incoming file.'
              );
              void cleanupTransport(true);
            });
            return;
          }
          if (msgEvent.data instanceof ArrayBuffer) {
            const seq = receiveDcSeqRef.current;
            receiveDcSeqRef.current += 1;
            launchDecrypt(seq, msgEvent.data);
          }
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
          if (pc.iceConnectionState === 'checking') {
            setStatusNote(
              'Trying direct P2P path (switches to encrypted relay automatically if hotspot blocks it)...'
            );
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
              type: 'offer' | 'answer' | 'ice' | 'relay_start';
              payload: Record<string, unknown>;
            };

            if (data.type === 'relay_start') {
              closePeerOnly();
              setTransportMode('relay');
              pollIntervalRef.current = 120;
              setStatus('transferring');
              setStatusNote(
                'Direct P2P blocked — receiving via Encrypted Relay (E2EE)...'
              );
              return;
            }

            const pc = ensureReceiverPc();

            if (data.type === 'offer') {
              setTransportMode('p2p');
              setStatusNote('Offer received. Negotiating direct P2P path...');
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

          if (evt.event === 'relay_msg') {
            setTransportMode('relay');
            pollIntervalRef.current = 120;
            const payload = evt.data as {
              kind: 'control' | 'chunk';
              seq?: number;
              data: string;
            };
            if (payload.kind === 'control') {
              const msg = JSON.parse(payload.data) as P2pControlMessage;
              await processControlMessage(msg);
            } else if (payload.kind === 'chunk' && typeof payload.seq === 'number') {
              const frameBuffer = base64ToArrayBuffer(payload.data);
              launchDecrypt(payload.seq, frameBuffer);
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
            <span>E2EE · Zero disk/DB storage</span>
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
                  Send one or multiple files between desktop and mobile over Wi-Fi, mobile data, or hotspot. No sign-in required.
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
                Send files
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
                Receive files
              </button>
            </div>
          </header>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded border border-outline-variant bg-surface p-3 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-on-surface">Multi-file + Zero disk</p>
                <p className="text-[11px] text-on-surface-variant mt-0.5">
                  Send up to {MAX_P2P_FILES} files together; nothing is stored on disk or DB.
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
                <p className="font-medium text-on-surface">Direct P2P + Hotspot Relay</p>
                <p className="text-[11px] text-on-surface-variant mt-0.5">
                  Direct peer transfer on Wi-Fi; auto E2EE relay fallback on strict hotspots.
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
                      addLocalFiles(Array.from(e.dataTransfer.files ?? []));
                    }}
                    className={`border-2 border-dashed rounded-md p-6 text-center cursor-pointer transition-colors flex flex-col items-center gap-2 ${
                      isDragging
                        ? 'border-primary bg-primary/5'
                        : 'border-outline-variant bg-surface hover:border-primary/60'
                    }`}
                  >
                    <input
                      type="file"
                      multiple
                      className="sr-only"
                      onChange={(e) => {
                        addLocalFiles(Array.from(e.target.files ?? []));
                        e.target.value = '';
                      }}
                    />
                    <Upload className="w-6 h-6 text-primary" />
                    <div className="text-sm font-medium text-on-surface">
                      {selectedFiles.length === 0
                        ? 'Drop one or multiple files here, or click to browse'
                        : `${selectedFiles.length} file${
                            selectedFiles.length === 1 ? '' : 's'
                          } selected · Click or drop to add more`}
                    </div>
                    <p className="text-xs text-on-surface-variant">
                      {selectedFiles.length > 0
                        ? `${formatBytes(totalSelectedBytes)} total · Up to ${MAX_P2P_FILE_MB} MB`
                        : `PDF, DOCX, TXT, MD, ZIP, images · up to ${MAX_P2P_FILES} files (${MAX_P2P_FILE_MB} MB total)`}
                    </p>
                  </label>

                  {selectedFiles.length > 0 && (
                    <div className="border border-outline-variant rounded bg-surface p-3 flex flex-col gap-1.5 max-h-48 overflow-y-auto">
                      {selectedFiles.map((file, idx) => (
                        <div
                          key={`${file.name}-${file.size}-${file.lastModified}-${idx}`}
                          className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-surface-container/60 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
                            <span className="truncate font-medium text-on-surface">
                              {file.name}
                            </span>
                            <span className="text-[11px] text-on-surface-variant shrink-0">
                              ({formatBytes(file.size)})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeSelectedFile(idx)}
                            className="p-1 text-on-surface-variant hover:text-red-700 shrink-0"
                            title="Remove file"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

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
                            : 'Or add documents from your KnowSpace library'}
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
                                    Add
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
                      Keep this tab open until all files complete verification.
                    </p>
                    <button
                      type="button"
                      disabled={selectedFiles.length === 0}
                      onClick={() => void startSending()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary text-xs font-medium disabled:opacity-50 hover:opacity-95 transition-opacity shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        Create Share Link &amp; QR
                        {selectedFiles.length > 1 ? ` (${selectedFiles.length})` : ''}
                      </span>
                    </button>
                  </div>
                </>
              ) : (
                <div className="border border-outline-variant rounded-md bg-surface p-4 sm:p-5 flex flex-col gap-5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-xs text-on-surface-variant">
                          Sharing {selectedFiles.length} file
                          {selectedFiles.length === 1 ? '' : 's'}
                        </p>
                        {transportMode && (
                          <span className="px-1.5 py-0.5 rounded bg-surface-container border border-outline-variant font-mono text-[10px] text-primary">
                            {transportMode === 'p2p'
                              ? 'Direct P2P'
                              : 'Encrypted Relay'}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-medium text-on-surface truncate">
                        {batchProgress
                          ? `File ${batchProgress.currentIndex}/${batchProgress.fileCount}: ${batchProgress.currentName}`
                          : selectedFiles.map((f) => f.name).join(', ')}
                      </p>
                      <p className="text-[11px] text-on-surface-variant">
                        {formatBytes(totalSelectedBytes)} total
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
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-outline-variant text-xs font-medium text-on-surface-variant hover:text-on-surface shrink-0"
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
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-on-surface">
                        {status === 'completed' ? (
                          <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                        ) : (
                          <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" />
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
                      <div className="flex items-center gap-2">
                        <p className="text-xs text-on-surface-variant">
                          Room <span className="font-mono">{receiveRoomCode}</span>
                        </p>
                        {transportMode && (
                          <span className="px-1.5 py-0.5 rounded bg-surface-container border border-outline-variant font-mono text-[10px] text-primary">
                            {transportMode === 'p2p'
                              ? 'Direct P2P'
                              : 'Encrypted Relay'}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-medium text-on-surface truncate">
                        {batchProgress
                          ? `File ${batchProgress.currentIndex}/${batchProgress.fileCount}: ${batchProgress.currentName}`
                          : 'Waiting for sender metadata...'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void resetTransferState(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-outline-variant text-xs font-medium text-on-surface-variant hover:text-on-surface shrink-0"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{status === 'completed' ? 'Receive more' : 'Cancel'}</span>
                    </button>
                  </div>

                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-on-surface">
                        {status === 'completed' ? (
                          <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                        ) : (
                          <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" />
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

                  {receivedFiles.length > 0 && (
                    <div className="flex flex-col gap-2 border-t border-outline-variant pt-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-primary font-medium inline-flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4" />
                          <span>
                            {receivedFiles.length} verified file
                            {receivedFiles.length === 1 ? '' : 's'} ready
                          </span>
                        </span>
                        {receivedFiles.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              receivedFiles.forEach((item, idx) => {
                                window.setTimeout(
                                  () => triggerDownload(item.url, item.name),
                                  idx * 250
                                );
                              });
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-primary text-on-primary text-xs font-medium hover:opacity-95"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Save all ({receivedFiles.length})</span>
                          </button>
                        )}
                      </div>

                      <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto">
                        {receivedFiles.map((item) => (
                          <div
                            key={`${item.fileIndex}-${item.name}`}
                            className="flex items-center justify-between gap-2 px-2.5 py-2 rounded border border-outline-variant bg-surface-container/50 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-on-surface truncate">
                                {item.name}
                              </p>
                              <p className="text-[11px] text-on-surface-variant">
                                {formatBytes(item.size)} · SHA-256 verified
                              </p>
                            </div>
                            <a
                              href={item.url}
                              download={item.name}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-outline-variant bg-surface hover:border-primary text-xs font-medium shrink-0"
                            >
                              <Download className="w-3 h-3" />
                              <span>Save</span>
                            </a>
                          </div>
                        ))}
                      </div>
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
