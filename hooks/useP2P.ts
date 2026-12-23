'use client';

import { useEffect, useRef, useState } from 'react';
import type { DataConnection, Peer as PeerInstance, PeerOptions } from 'peerjs';

import { copyText } from '@/lib/clipboard';
import { detectDevice } from '@/lib/device';
import { triggerDownload } from '@/lib/download';
import { sanitizeFileName } from '@/lib/format';
import {
  CHUNK_SIZE,
  HIGH_WATER_MARK,
  LOW_WATER_MARK,
  MAX_TEXT_LENGTH,
  PROGRESS_INTERVAL_MS,
  PROTOCOL_VERSION,
  encodeControl,
  parseControl,
  roomPeerId,
  type ControlMessage,
  type HelloMessage,
} from '@/lib/protocol';
import { createSpeedTracker, type SpeedTracker } from '@/lib/speed';
import type {
  ConnectionRoute,
  ConnectionState,
  DeviceInfo,
  Role,
  TextItem,
  TransferItem,
} from '@/lib/types';

type PeerClass = typeof import('peerjs').default;

let peerClassPromise: Promise<PeerClass> | null = null;

/** PeerJS touches browser globals on import, so load it on the client only. */
function loadPeerClass(): Promise<PeerClass> {
  if (!peerClassPromise) {
    peerClassPromise = import('peerjs').then(
      (mod) => (mod.default ?? mod) as unknown as PeerClass,
    );
  }
  return peerClassPromise;
}

const PEER_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
  // Prefer direct host candidates on the local network. 'all' still allows
  // srflx (router/NAT) candidates, but no TURN relay servers are configured,
  // so traffic never falls back to a slow internet relay.
  iceTransportPolicy: 'all',
  bundlePolicy: 'max-bundle',
  rtcpMuxPolicy: 'require',
  iceCandidatePoolSize: 2,
};

function getPeerOptions(): PeerOptions {
  const options: PeerOptions = { config: PEER_CONFIG, debug: 0 };
  const host = process.env.NEXT_PUBLIC_PEER_HOST;
  if (host) {
    options.host = host;
    options.port = Number(process.env.NEXT_PUBLIC_PEER_PORT ?? 443) || 443;
    options.path = process.env.NEXT_PUBLIC_PEER_PATH ?? '/';
    options.secure = process.env.NEXT_PUBLIC_PEER_SECURE !== 'false';
  }
  return options;
}

const ACK_TIMEOUT_MS = 45_000;
const START_TIMEOUT_MS = 15_000;
const NEGOTIATION_TIMEOUT_MS = 20_000;
const MAX_TEXT_ITEMS = 100;
const CANCEL_REASON = 'cancelled';

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function randomRoomCode(exclude?: string | null): string {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    let value: number;
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buffer = new Uint32Array(1);
      crypto.getRandomValues(buffer);
      value = buffer[0];
    } else {
      value = Math.floor(Math.random() * 0xffffffff);
    }
    const code = String(1000 + (value % 9000));
    if (code !== exclude) return code;
  }
  return String(1000 + Math.floor(Math.random() * 9000));
}

export function normalizeRoomCode(value: string | null | undefined): string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, '');
  return /^\d{4}$/.test(digits) ? digits : null;
}

function peerErrorType(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'type' in error) {
    return String((error as { type?: unknown }).type ?? '');
  }
  return '';
}

function friendlyPeerError(error: unknown): string {
  switch (peerErrorType(error)) {
    case 'browser-incompatible':
      return 'This browser does not support WebRTC data channels. Use a recent version of Chrome, Edge, Firefox or Safari.';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
    case 'disconnected':
      return 'Cannot reach the pairing service. Check your internet connection and try again.';
    case 'ssl-unavailable':
      return 'The pairing service needs a secure HTTPS connection.';
    case 'webrtc':
      return 'WebRTC could not start on this device. Check your browser settings and try again.';
    default:
      return 'Pairing failed. Check your connection and try again.';
  }
}

function errorToMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) return error.message;
  return fallback;
}

function sendOnChannel(dc: RTCDataChannel | null, message: ControlMessage): boolean {
  if (!dc || dc.readyState !== 'open') return false;
  try {
    dc.send(encodeControl(message));
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolve when the data channel queue drains to ``bufferedAmountLowThreshold``.
 * This is fully event-driven: the browser fires ``bufferedamountlow`` once the
 * queued bytes fall to the low-water mark, so the sender resumes immediately
 * without polling or timers. Abort and channel close also wake the waiter.
 */
function waitForDrain(dc: RTCDataChannel, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (
      signal.aborted ||
      dc.readyState !== 'open' ||
      dc.bufferedAmount <= dc.bufferedAmountLowThreshold
    ) {
      resolve();
      return;
    }

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (dc.onbufferedamountlow === finish) dc.onbufferedamountlow = null;
      dc.removeEventListener('close', finish);
      signal.removeEventListener('abort', finish);
      resolve();
    };

    dc.onbufferedamountlow = finish;
    dc.addEventListener('close', finish);
    signal.addEventListener('abort', finish, { once: true });
  });
}

interface StatsEntry {
  id?: string;
  type?: string;
  selectedCandidatePairId?: string;
  localCandidateId?: string;
  remoteCandidateId?: string;
  candidateType?: string;
  address?: string;
  state?: string;
  nominated?: boolean;
}

/** Read the selected ICE candidate pair to find the real data path. */
async function detectRoute(
  pc: RTCPeerConnection,
): Promise<{ route: ConnectionRoute; candidateType: string; localIp: string | null }> {
  if (typeof pc.getStats !== 'function')
    return { route: 'unknown', candidateType: 'unknown', localIp: null };
  let report: RTCStatsReport;
  try {
    report = await pc.getStats();
  } catch {
    return { route: 'unknown', candidateType: 'unknown', localIp: null };
  }

  let selectedPairId: string | null = null;
  const pairs: StatsEntry[] = [];
  const candidates = new Map<string, StatsEntry>();

  report.forEach((raw: unknown) => {
    if (!raw || typeof raw !== 'object') return;
    const entry = raw as StatsEntry;
    if (entry.type === 'transport' && typeof entry.selectedCandidatePairId === 'string') {
      selectedPairId = entry.selectedCandidatePairId;
    } else if (entry.type === 'candidate-pair' && typeof entry.id === 'string') {
      pairs.push(entry);
    } else if (
      (entry.type === 'local-candidate' || entry.type === 'remote-candidate') &&
      typeof entry.id === 'string'
    ) {
      candidates.set(entry.id, entry);
    }
  });

  let pair = selectedPairId
    ? pairs.find((entry) => entry.id === selectedPairId)
    : undefined;
  if (!pair) {
    pair =
      pairs.find((entry) => entry.nominated === true && entry.state === 'succeeded') ??
      pairs.find((entry) => entry.state === 'succeeded');
  }
  if (!pair) {
    return { route: 'unknown', candidateType: 'unknown', localIp: null };
  }

  const local = pair.localCandidateId ? candidates.get(pair.localCandidateId) : undefined;
  const remote = pair.remoteCandidateId
    ? candidates.get(pair.remoteCandidateId)
    : undefined;
  const localType = local?.candidateType ?? '';
  const remoteType = remote?.candidateType ?? '';
  if (!localType || !remoteType) {
    return { route: 'unknown', candidateType: localType || 'unknown', localIp: local?.address ?? null };
  }

  const localIp = local?.address ?? null;
  let route: ConnectionRoute = 'direct';
  if (localType === 'relay' || remoteType === 'relay') route = 'relay';
  else if (localType === 'host' && remoteType === 'host') route = 'lan';
  else route = 'direct';
  return { route, candidateType: localType, localIp };
}

interface IncomingFile {
  id: string;
  name: string;
  size: number;
  mime: string;
  chunks: (ArrayBuffer | null)[];
  received: number;
  startedAt: number;
  lastEmit: number;
  tracker: SpeedTracker;
  /** File System Access writable stream, when the browser supports it. */
  writable: FileSystemWritableFileStream | null;
  /** Whether chunks arrive framed with a 4-byte chunk index (turbo mode). */
  framed: boolean;
}

interface ActiveSend {
  id: string;
  controller: AbortController;
}

type AckResult = { ok: boolean; error?: string };

export function useP2P() {
  const [role, setRole] = useState<Role>('host');
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>('starting');
  const [connectionRoute, setConnectionRoute] = useState<ConnectionRoute>('unknown');
  const [candidateType, setCandidateType] = useState<string>('unknown');
  const [localIp, setLocalIp] = useState<string | null>(null);
  const [turboMode, setTurboMode] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [peerDevice, setPeerDevice] = useState<DeviceInfo | null>(null);
  const [selfDevice, setSelfDevice] = useState<DeviceInfo>({
    kind: 'unknown',
    name: 'This device',
    browser: 'Browser',
    os: 'Unknown',
  });
  const [transfers, setTransfers] = useState<TransferItem[]>([]);
  const [texts, setTexts] = useState<TextItem[]>([]);

  const peerRef = useRef<PeerInstance | null>(null);
  const connRef = useRef<DataConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const connectedRef = useRef(false);
  const epochRef = useRef(0);
  const sessionGenRef = useRef(0);
  const roleRef = useRef<Role>('host');
  const roomCodeRef = useRef<string | null>(null);
  const selfDeviceRef = useRef<DeviceInfo | null>(null);
  const startTimeoutRef = useRef<number | null>(null);
  const routeWatchRef = useRef<(() => void) | null>(null);
  const extraChannelsRef = useRef<RTCDataChannel[]>([]);
  const pendingChunksRef = useRef<
    Array<{ data: ArrayBuffer; framed: boolean; index?: number }>
  >([]);
  const pickerOpenRef = useRef<boolean>(false);

  const fileMapRef = useRef<Map<string, File>>(new Map());
  const objectUrlsRef = useRef<Map<string, string>>(new Map());
  const queueRef = useRef<string[]>([]);
  const pumpRunningRef = useRef(false);
  const activeSendRef = useRef<ActiveSend | null>(null);
  const ackWaitersRef = useRef<Map<string, (result: AckResult) => void>>(new Map());
  const incomingRef = useRef<IncomingFile | null>(null);

  function setRoom(code: string | null) {
    roomCodeRef.current = code;
    setRoomCode(code);
  }

  function updateTransfer(id: string, patch: Partial<TransferItem>) {
    setTransfers((previous) =>
      previous.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }

  function ensureSelfDevice(): DeviceInfo {
    if (!selfDeviceRef.current) {
      const detected = detectDevice();
      selfDeviceRef.current = detected;
      setSelfDevice(detected);
    }
    return selfDeviceRef.current;
  }

  function clearStartTimeout() {
    if (startTimeoutRef.current !== null) {
      window.clearTimeout(startTimeoutRef.current);
      startTimeoutRef.current = null;
    }
  }

  function stopRouteWatch() {
    const stop = routeWatchRef.current;
    routeWatchRef.current = null;
    if (stop) stop();
    setConnectionRoute('unknown');
    setCandidateType('unknown');
    setLocalIp(null);
  }

  function startRouteWatch(pc: RTCPeerConnection, epoch: number) {
    stopRouteWatch();
    const refresh = () => {
      void detectRoute(pc)
        .then((next) => {
          if (epoch !== epochRef.current || !connectedRef.current) return;
          setConnectionRoute(next.route);
          setCandidateType(next.candidateType);
          setLocalIp(next.localIp);
        })
        .catch(() => {
          // Stats are best effort; keep the last known route.
        });
    };
    refresh();
    const timer = window.setInterval(refresh, 2000);
    pc.addEventListener('iceconnectionstatechange', refresh);
    routeWatchRef.current = () => {
      window.clearInterval(timer);
      pc.removeEventListener('iceconnectionstatechange', refresh);
    };
  }

  function setupTurboChannel(dc: RTCDataChannel, epoch: number) {
    dc.binaryType = 'arraybuffer';
    dc.bufferedAmountLowThreshold = LOW_WATER_MARK;
    dc.onmessage = (event: MessageEvent) => {
      if (epoch !== epochRef.current || !connectedRef.current) return;
      const raw = event.data;
      if (typeof raw === 'string') return;
      let buffer: ArrayBuffer | null = null;
      if (raw instanceof ArrayBuffer) buffer = raw;
      else if (ArrayBuffer.isView(raw)) {
        buffer = raw.buffer.slice(
          raw.byteOffset,
          raw.byteOffset + raw.byteLength,
        ) as ArrayBuffer;
      }
      if (!buffer || buffer.byteLength < 4) return;
      const view = new DataView(buffer);
      const index = view.getUint32(0);
      const data = buffer.slice(4);
      handleChunk(data, index, true);
    };
  }

  function armStartTimeout(epoch: number, message: string) {
    clearStartTimeout();
    startTimeoutRef.current = window.setTimeout(() => {
      startTimeoutRef.current = null;
      if (epoch === epochRef.current && !connectedRef.current) {
        failConnection(message);
      }
    }, START_TIMEOUT_MS);
  }

  /** Stop every in-flight transfer and invalidate the current pump. */
  function endSession(message: string) {
    sessionGenRef.current += 1;
    pumpRunningRef.current = false;
    queueRef.current = [];
    incomingRef.current = null;
    fileMapRef.current.clear();

    const active = activeSendRef.current;
    activeSendRef.current = null;
    if (active && !active.controller.signal.aborted) {
      active.controller.abort(message);
    }

    const waiters = Array.from(ackWaitersRef.current.values());
    ackWaitersRef.current.clear();
    for (const resolveWaiter of waiters) resolveWaiter({ ok: false, error: message });

    setTransfers((previous) =>
      previous.map((item) => {
        if (item.status === 'queued' || item.status === 'transferring') {
          return {
            ...item,
            status: 'error',
            error: message,
            speedBps: 0,
            etaSeconds: null,
          };
        }
        return item;
      }),
    );
  }

  function revokeObjectUrls() {
    for (const url of objectUrlsRef.current.values()) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // The URL was already released.
      }
    }
    objectUrlsRef.current.clear();
  }

  function clearSessionHistory() {
    revokeObjectUrls();
    setTransfers([]);
    setTexts([]);
  }

  /** Close the peer, connection, and pending transfers. Safe to call repeatedly. */
  function hardStop(message = 'Session ended.') {
    clearStartTimeout();
    stopRouteWatch();
    if (incomingRef.current?.writable) {
      void incomingRef.current.writable.close().catch(() => {});
      incomingRef.current.writable = null;
    }
    extraChannelsRef.current.forEach((dc) => {
      try {
        dc.close();
      } catch {
        // Already closed.
      }
    });
    extraChannelsRef.current = [];
    pendingChunksRef.current = [];
    const conn = connRef.current;
    connRef.current = null;
    dcRef.current = null;
    connectedRef.current = false;
    if (conn) {
      try {
        conn.close();
      } catch {
        // Already closed.
      }
    }
    endSession(message);
    const peer = peerRef.current;
    peerRef.current = null;
    if (peer) {
      try {
        peer.destroy();
      } catch {
        // Already destroyed.
      }
    }
    setPeerDevice(null);
  }

  function failConnection(message: string) {
    clearStartTimeout();
    stopRouteWatch();
    const conn = connRef.current;
    connRef.current = null;
    dcRef.current = null;
    connectedRef.current = false;
    if (conn) {
      try {
        conn.close();
      } catch {
        // Already closed.
      }
    }
    endSession(message);
    const peer = peerRef.current;
    peerRef.current = null;
    if (peer) {
      try {
        peer.destroy();
      } catch {
        // Already destroyed.
      }
    }
    setPeerDevice(null);
    setErrorMessage(message);
    setConnectionState('error');
  }

  function scheduleReconnect(peer: PeerInstance, epoch: number) {
    window.setTimeout(() => {
      if (epoch !== epochRef.current || peer.destroyed || connRef.current) return;
      if (peer.disconnected) {
        try {
          peer.reconnect();
        } catch {
          // A later error event will surface the problem.
        }
      }
    }, 700);
  }

  function sendHello(dc: RTCDataChannel) {
    const hello: HelloMessage = {
      t: 'hello',
      v: PROTOCOL_VERSION,
      device: ensureSelfDevice(),
    };
    sendOnChannel(dc, hello);
  }

  function handleIncomingText(text: string) {
    if (text.trim().length === 0 || text.length > MAX_TEXT_LENGTH) return;
    const localId = makeId('text');
    const createdAt = Date.now();
    setTexts((previous) =>
      [
        { id: localId, direction: 'receive' as const, text, createdAt, autoCopied: false },
        ...previous,
      ].slice(0, MAX_TEXT_ITEMS),
    );

    // Copy automatically when this tab is focused, so one click is never needed
    // on the receiving laptop. The Copy button stays available as a fallback.
    if (
      typeof document !== 'undefined' &&
      document.visibilityState === 'visible' &&
      document.hasFocus()
    ) {
      void copyText(text).then((ok) => {
        if (!ok) return;
        setTexts((previous) =>
          previous.map((item) =>
            item.id === localId ? { ...item, autoCopied: true } : item,
          ),
        );
      });
    }
  }

  async function handleOffer(id: string, rawName: string, rawSize: number, rawMime: string) {
    const size = Math.floor(rawSize);
    if (!Number.isFinite(size) || size < 0) return;

    const stale = incomingRef.current;
    if (stale) {
      incomingRef.current = null;
      if (stale.writable) {
        try {
          await stale.writable.close();
        } catch {
          // Already closed.
        }
      }
      updateTransfer(stale.id, {
        status: 'error',
        error: 'This transfer was replaced by a new file.',
        speedBps: 0,
        etaSeconds: null,
      });
      sendOnChannel(dcRef.current, {
        t: 'ack',
        id: stale.id,
        ok: false,
        error: 'The transfer was interrupted.',
      });
    }

    const now = Date.now();
    const name = sanitizeFileName(rawName);
    const mime = rawMime || 'application/octet-stream';

    // Stream to disk when the browser supports the File System Access API, so
    // 3 GB+ files do not fill browser RAM. Fall back to in-memory chunks.
    let writable: FileSystemWritableFileStream | null = null;
    if (typeof window !== 'undefined' && !pickerOpenRef.current) {
      const picker = (
        window as unknown as {
          showSaveFilePicker?: (options?: unknown) => Promise<{
            createWritable: () => Promise<FileSystemWritableFileStream>;
          }>;
        }
      ).showSaveFilePicker;
      if (typeof picker === 'function') {
        pickerOpenRef.current = true;
        try {
          const handle = await picker({ suggestedName: name });
          writable = await handle.createWritable();
        } catch {
          writable = null;
        } finally {
          pickerOpenRef.current = false;
        }
      }
    }

    incomingRef.current = {
      id,
      name,
      size,
      mime,
      chunks: new Array(Math.ceil(size / CHUNK_SIZE)).fill(null),
      received: 0,
      startedAt: now,
      lastEmit: performance.now(),
      tracker: createSpeedTracker(),
      writable,
      framed: false,
    };

    const item: TransferItem = {
      id,
      direction: 'receive',
      name,
      size,
      mime,
      transferred: 0,
      speedBps: 0,
      etaSeconds: null,
      status: 'transferring',
      createdAt: now,
      startedAt: now,
    };
    setTransfers((previous) => [item, ...previous.filter((entry) => entry.id !== id)]);

    // Drain chunks that arrived while the file picker was open.
    const pending = pendingChunksRef.current.splice(0);
    for (const entry of pending) {
      if (entry.framed) {
        handleChunk(entry.data, entry.index, true);
      } else {
        handleChunk(entry.data);
      }
    }
  }

  function handleChunk(buffer: ArrayBuffer, frameIndex?: number, framed?: boolean) {
    const incoming = incomingRef.current;
    if (!incoming) {
      pendingChunksRef.current.push({ data: buffer, framed: !!framed, index: frameIndex });
      return;
    }

    const data = buffer;
    const index =
      framed && typeof frameIndex === 'number'
        ? frameIndex
        : Math.floor(incoming.received / CHUNK_SIZE);

    if (incoming.received + data.byteLength > incoming.size + CHUNK_SIZE) {
      // Allow the last partial chunk; reject only gross mismatches.
    }
    if (incoming.received + data.byteLength > incoming.size + CHUNK_SIZE * 2) {
      incomingRef.current = null;
      incoming.chunks = [];
      if (incoming.writable) {
        void incoming.writable.close().catch(() => {});
      }
      updateTransfer(incoming.id, {
        status: 'error',
        error: 'The received data did not match the file size.',
        speedBps: 0,
        etaSeconds: null,
      });
      sendOnChannel(dcRef.current, {
        t: 'ack',
        id: incoming.id,
        ok: false,
        error: 'The file data did not match its expected size.',
      });
      return;
    }

    if (incoming.chunks[index] == null) {
      incoming.chunks[index] = data;
      incoming.received += data.byteLength;
      if (incoming.writable) {
        void incoming.writable
          .write({ type: 'write', position: index * CHUNK_SIZE, data })
          .catch(() => {});
      }
    }

    const now = performance.now();
    if (
      now - incoming.lastEmit >= PROGRESS_INTERVAL_MS ||
      incoming.received >= incoming.size
    ) {
      incoming.lastEmit = now;
      const snap = incoming.tracker.sample(incoming.received, incoming.size, now);
      updateTransfer(incoming.id, {
        transferred: Math.min(incoming.received, incoming.size),
        speedBps: snap.speedBps,
        etaSeconds: incoming.received >= incoming.size ? 0 : snap.etaSeconds,
      });
    }
  }

  async function handleEnd(id: string) {
    const incoming = incomingRef.current;
    if (!incoming || incoming.id !== id) {
      sendOnChannel(dcRef.current, {
        t: 'ack',
        id,
        ok: false,
        error: 'This transfer is no longer active on the receiver.',
      });
      return;
    }

    incomingRef.current = null;
    const finishedAt = Date.now();

    if (incoming.received !== incoming.size) {
      incoming.chunks = [];
      updateTransfer(id, {
        status: 'error',
        error: 'The transfer ended early. Some data did not arrive.',
        transferred: incoming.received,
        speedBps: 0,
        etaSeconds: null,
      });
      sendOnChannel(dcRef.current, {
        t: 'ack',
        id,
        ok: false,
        error: 'The transfer ended before all data arrived.',
      });
      return;
    }

    try {
      if (incoming.writable) {
        try {
          await incoming.writable.close();
        } catch {
          // Already closed.
        }
        incoming.writable = null;
      }

      let url: string | undefined;
      const hasChunks = incoming.chunks.some((chunk) => chunk != null);
      if (hasChunks && !incoming.writable) {
        const ordered = incoming.chunks.filter(
          (chunk): chunk is ArrayBuffer => chunk != null,
        );
        const blob = new Blob(ordered, { type: incoming.mime });
        incoming.chunks = [];
        url = URL.createObjectURL(blob);
        objectUrlsRef.current.set(id, url);
      }

      let autoDownloaded = false;
      if (url) {
        try {
          triggerDownload(url, sanitizeFileName(incoming.name));
          autoDownloaded = true;
        } catch {
          autoDownloaded = false;
        }
      } else {
        // File System Access already saved to disk.
        autoDownloaded = true;
      }

      const durationMs = Math.max(1, finishedAt - incoming.startedAt);
      updateTransfer(id, {
        status: 'completed',
        transferred: incoming.size,
        speedBps: incoming.size / (durationMs / 1000),
        etaSeconds: 0,
        completedAt: finishedAt,
        durationMs,
        url,
        autoDownloaded,
      });
      sendOnChannel(dcRef.current, { t: 'ack', id, ok: true });
    } catch {
      updateTransfer(id, {
        status: 'error',
        error: 'The file could not be saved on this device.',
        speedBps: 0,
        etaSeconds: null,
      });
      sendOnChannel(dcRef.current, {
        t: 'ack',
        id,
        ok: false,
        error: 'The receiver could not save the file.',
      });
    }
  }

  function handleCancel(id: string) {
    const incoming = incomingRef.current;
    if (incoming && incoming.id === id) {
      incomingRef.current = null;
      incoming.chunks = [];
      if (incoming.writable) {
        void incoming.writable.close().catch(() => {});
        incoming.writable = null;
      }
      updateTransfer(id, {
        status: 'cancelled',
        speedBps: 0,
        etaSeconds: null,
      });
    }
  }

  function handleControl(message: ControlMessage) {
    switch (message.t) {
      case 'hello':
        if (message.device) setPeerDevice(message.device);
        break;
      case 'offer':
        void handleOffer(message.id, message.name, message.size, message.mime);
        break;
      case 'end':
        handleEnd(message.id);
        break;
      case 'cancel':
        handleCancel(message.id);
        break;
      case 'ack': {
        const resolveWaiter = ackWaitersRef.current.get(message.id);
        if (resolveWaiter) {
          resolveWaiter({ ok: message.ok, error: message.error });
        }
        break;
      }
      case 'text':
        handleIncomingText(message.text);
        break;
      default:
        break;
    }
  }

  function handleIncomingData(raw: unknown) {
    if (typeof raw === 'string') {
      const message = parseControl(raw);
      if (message) handleControl(message);
      return;
    }

    let buffer: ArrayBuffer | null = null;
    if (raw instanceof ArrayBuffer) {
      buffer = raw;
    } else if (ArrayBuffer.isView(raw)) {
      buffer = raw.buffer.slice(
        raw.byteOffset,
        raw.byteOffset + raw.byteLength,
      ) as ArrayBuffer;
    }
    if (buffer) handleChunk(buffer);
  }

  function handleConnectionClosed(conn: DataConnection, message?: string) {
    if (connRef.current !== conn) return;
    connRef.current = null;
    dcRef.current = null;
    connectedRef.current = false;
    stopRouteWatch();
    if (incomingRef.current?.writable) {
      void incomingRef.current.writable.close().catch(() => {});
      incomingRef.current.writable = null;
    }
    extraChannelsRef.current = [];
    pendingChunksRef.current = [];
    setPeerDevice(null);
    try {
      conn.close();
    } catch {
      // Already closed.
    }

    endSession(message ?? 'Connection lost before the transfer finished.');

    if (roleRef.current === 'host') {
      setConnectionState('waiting');
      setErrorMessage(null);
      const peer = peerRef.current;
      if (peer && peer.disconnected && !peer.destroyed) {
        try {
          peer.reconnect();
        } catch {
          // Auto reconnect is best effort. The room code stays on screen.
        }
      }
    } else {
      setErrorMessage(
        message ??
          'The other device closed the connection. Ask them to keep this page open, then retry.',
      );
      setConnectionState('error');
    }
  }

  function activateChannel(conn: DataConnection, epoch: number) {
    const dc = conn.dataChannel;
    if (!dc) {
      handleConnectionClosed(
        conn,
        'This browser did not create a WebRTC data channel. Try again.',
      );
      return;
    }

    dcRef.current = dc;
    connectedRef.current = true;
    dc.binaryType = 'arraybuffer';
    dc.bufferedAmountLowThreshold = LOW_WATER_MARK;
    dc.onmessage = (event: MessageEvent) => {
      if (epoch !== epochRef.current || dcRef.current !== dc) return;
      handleIncomingData(event.data);
    };

    setConnectionState('connected');
    setErrorMessage(null);
    sendHello(dc);

    const pc = (conn as unknown as { peerConnection?: RTCPeerConnection | null })
      .peerConnection;
    if (pc) {
      startRouteWatch(pc, epoch);
      extraChannelsRef.current = [];
      if (roleRef.current === 'host') {
        for (let i = 0; i < 4; i += 1) {
          try {
            const dc = pc.createDataChannel(`aerodrop-turbo-${i}`, {
              ordered: true,
            });
            setupTurboChannel(dc, epoch);
            extraChannelsRef.current.push(dc);
          } catch {
            // Data channel creation is best effort.
          }
        }
      }
      pc.addEventListener('datachannel', (event: RTCDataChannelEvent) => {
        const dc = event.channel;
        if (dc.label.startsWith('aerodrop-turbo')) {
          setupTurboChannel(dc, epoch);
          extraChannelsRef.current.push(dc);
        }
      });
    }
  }

  function attachConnection(conn: DataConnection, epoch: number) {
    connRef.current = conn;
    setConnectionState('connecting');
    setErrorMessage(null);

    let opened = false;
    const negotiationTimer = window.setTimeout(() => {
      if (epoch !== epochRef.current || connRef.current !== conn || opened) return;
      handleConnectionClosed(
        conn,
        'Could not open a direct connection. Make sure both devices are on the same network and try again.',
      );
    }, NEGOTIATION_TIMEOUT_MS);

    conn.on('open', () => {
      window.clearTimeout(negotiationTimer);
      if (epoch !== epochRef.current) {
        try {
          conn.close();
        } catch {
          // Already closed.
        }
        return;
      }
      if (connRef.current !== conn) return;
      opened = true;
      activateChannel(conn, epoch);
    });

    conn.on('close', () => {
      window.clearTimeout(negotiationTimer);
      if (epoch !== epochRef.current) return;
      handleConnectionClosed(conn);
    });

    conn.on('error', () => {
      window.clearTimeout(negotiationTimer);
      if (epoch !== epochRef.current) return;
      handleConnectionClosed(
        conn,
        'The direct connection failed. Make sure both devices are on the same network and try again.',
      );
    });
  }

  function waitForAck(id: string, signal: AbortSignal): Promise<AckResult> {
    return new Promise((resolve) => {
      if (signal.aborted) {
        resolve({ ok: false, error: 'Transfer stopped.' });
        return;
      }

      let settled = false;
      const finish = (result: AckResult) => {
        if (settled) return;
        settled = true;
        ackWaitersRef.current.delete(id);
        window.clearTimeout(timer);
        signal.removeEventListener('abort', onAbort);
        resolve(result);
      };
      const onAbort = () => finish({ ok: false, error: 'Transfer stopped.' });
      const timer = window.setTimeout(
        () =>
          finish({
            ok: false,
            error: 'Timed out waiting for the receiver to confirm the file.',
          }),
        ACK_TIMEOUT_MS,
      );

      ackWaitersRef.current.set(id, finish);
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  async function streamFile(
    id: string,
    file: File,
    signal: AbortSignal,
    tracker: SpeedTracker,
  ): Promise<void> {
    const dc = dcRef.current;
    if (!dc || dc.readyState !== 'open') {
      throw new Error('The direct connection is not open.');
    }

    const started = sendOnChannel(dc, {
      t: 'offer',
      id,
      name: file.name || 'file',
      size: file.size,
      mime: file.type || 'application/octet-stream',
    });
    if (!started) throw new Error('Could not start the file transfer.');

    const turboChannels = extraChannelsRef.current.filter(
      (dc) => dc.readyState === 'open',
    );
    const useTurbo =
      turboMode && file.size > 100 * 1024 * 1024 && turboChannels.length > 0;

    if (useTurbo) {
      let offset = 0;
      let chunkIndex = 0;
      let lastEmit = performance.now();

      while (offset < file.size) {
        if (signal.aborted) throw new Error('Transfer stopped.');
        const dc = dcRef.current;
        if (!dc || dc.readyState !== 'open') {
          throw new Error('Connection lost before the transfer finished.');
        }

        const channel = turboChannels[chunkIndex % turboChannels.length];
        while (channel.bufferedAmount > HIGH_WATER_MARK) {
          if (signal.aborted || channel.readyState !== 'open') break;
          await waitForDrain(channel, signal);
        }
        if (signal.aborted) throw new Error('Transfer stopped.');
        if (channel.readyState !== 'open') {
          throw new Error('Connection lost before the transfer finished.');
        }

        const end = Math.min(offset + CHUNK_SIZE, file.size);
        const data = await file.slice(offset, end).arrayBuffer();
        if (signal.aborted) throw new Error('Transfer stopped.');
        const frame = new ArrayBuffer(4 + data.byteLength);
        new DataView(frame).setUint32(0, chunkIndex, false);
        new Uint8Array(frame, 4).set(new Uint8Array(data));

        try {
          channel.send(frame);
        } catch {
          throw new Error('Connection lost before the transfer finished.');
        }
        offset = end;
        chunkIndex += 1;

        const now = performance.now();
        if (now - lastEmit >= PROGRESS_INTERVAL_MS || offset === file.size) {
          lastEmit = now;
          const snap = tracker.sample(offset, file.size, now);
          updateTransfer(id, {
            transferred: offset,
            speedBps: snap.speedBps,
            etaSeconds: offset >= file.size ? 0 : snap.etaSeconds,
          });
        }
      }

      if (signal.aborted) throw new Error('Transfer stopped.');
      const dc = dcRef.current;
      if (!dc || dc.readyState !== 'open') {
        throw new Error('Connection lost before the transfer finished.');
      }
      if (!sendOnChannel(dc, { t: 'end', id })) {
        throw new Error('Connection lost before the transfer finished.');
      }
      return;
    }

    let offset = 0;
    let lastEmit = performance.now();

    while (offset < file.size) {
      if (signal.aborted) throw new Error('Transfer stopped.');
      if (dc.readyState !== 'open') {
        throw new Error('Connection lost before the transfer finished.');
      }

      const end = Math.min(offset + CHUNK_SIZE, file.size);
      // Start reading the next chunk now so the disk read overlaps the drain wait.
      const bufferPromise = file.slice(offset, end).arrayBuffer();
      void bufferPromise.catch(() => {});

      // Flow control: never queue more than HIGH_WATER_MARK on the channel.
      // waitForDrain wakes on the channel's bufferedamountlow event.
      while (dc.bufferedAmount > HIGH_WATER_MARK) {
        if (signal.aborted || dc.readyState !== 'open') break;
        await waitForDrain(dc, signal);
      }
      if (signal.aborted) throw new Error('Transfer stopped.');
      if (dc.readyState !== 'open') {
        throw new Error('Connection lost before the transfer finished.');
      }

      const buffer = await bufferPromise;
      if (signal.aborted) throw new Error('Transfer stopped.');
      if (dc.readyState !== 'open') {
        throw new Error('Connection lost before the transfer finished.');
      }

      try {
        dc.send(buffer);
      } catch {
        throw new Error('Connection lost before the transfer finished.');
      }
      offset = end;

      const now = performance.now();
      if (now - lastEmit >= PROGRESS_INTERVAL_MS || offset === file.size) {
        lastEmit = now;
        const snap = tracker.sample(offset, file.size, now);
        updateTransfer(id, {
          transferred: offset,
          speedBps: snap.speedBps,
          etaSeconds: offset >= file.size ? 0 : snap.etaSeconds,
        });
      }
    }

    if (signal.aborted) throw new Error('Transfer stopped.');
    if (dc.readyState !== 'open') {
      throw new Error('Connection lost before the transfer finished.');
    }
    if (!sendOnChannel(dc, { t: 'end', id })) {
      throw new Error('Connection lost before the transfer finished.');
    }
  }

  async function pumpQueue() {
    if (pumpRunningRef.current) return;
    const generation = sessionGenRef.current;
    pumpRunningRef.current = true;

    try {
      while (
        sessionGenRef.current === generation &&
        connectedRef.current &&
        queueRef.current.length > 0
      ) {
        const id = queueRef.current.shift();
        if (!id) break;
        const file = fileMapRef.current.get(id);
        if (!file) continue;

        const controller = new AbortController();
        activeSendRef.current = { id, controller };
        const startedAt = Date.now();
        const tracker = createSpeedTracker();

        updateTransfer(id, {
          status: 'transferring',
          transferred: 0,
          speedBps: 0,
          etaSeconds: null,
          error: undefined,
          startedAt,
        });

        try {
          await streamFile(id, file, controller.signal, tracker);
          const ack = await waitForAck(id, controller.signal);
          if (sessionGenRef.current !== generation) break;

          const finishedAt = Date.now();
          const durationMs = Math.max(1, finishedAt - startedAt);
          if (!ack.ok) {
            throw new Error(ack.error || 'The receiver did not confirm the file.');
          }
          updateTransfer(id, {
            status: 'completed',
            transferred: file.size,
            speedBps: file.size / (durationMs / 1000),
            etaSeconds: 0,
            completedAt: finishedAt,
            durationMs,
          });
        } catch (error) {
          if (sessionGenRef.current !== generation) break;
          const aborted = controller.signal.aborted;
          const reason = controller.signal.reason;
          const cancelled = aborted && reason === CANCEL_REASON;
          updateTransfer(id, {
            status: cancelled ? 'cancelled' : 'error',
            error: cancelled
              ? undefined
              : aborted && typeof reason === 'string'
                ? reason
                : errorToMessage(error, 'The transfer failed.'),
            speedBps: 0,
            etaSeconds: null,
          });
        } finally {
          if (activeSendRef.current?.id === id) activeSendRef.current = null;
          fileMapRef.current.delete(id);
        }
      }
    } finally {
      if (sessionGenRef.current === generation) pumpRunningRef.current = false;
    }
  }

  async function startHost(preferredCode?: string) {
    if (typeof window === 'undefined') return;
    clearStartTimeout();
    hardStop();
    clearSessionHistory();

    const epoch = ++epochRef.current;
    roleRef.current = 'host';
    setRole('host');
    setRoom(preferredCode ?? randomRoomCode(roomCodeRef.current));
    setConnectionState('starting');
    setErrorMessage(null);

    if (window.location.search) {
      window.history.replaceState(null, '', window.location.pathname);
    }

    let PeerClass: PeerClass;
    try {
      PeerClass = await loadPeerClass();
    } catch {
      failConnection('Could not load the P2P library. Refresh the page and try again.');
      return;
    }
    if (epoch !== epochRef.current) return;
    ensureSelfDevice();

    const launch = (code: string, attempt: number) => {
      if (epoch !== epochRef.current) return;
      setRoom(code);

      let peer: PeerInstance;
      try {
        peer = new PeerClass(roomPeerId(code), getPeerOptions());
      } catch {
        failConnection('Could not start the pairing radar. Refresh the page and try again.');
        return;
      }
      peerRef.current = peer;

      armStartTimeout(
        epoch,
        'The pairing service is taking too long to respond. Check your internet connection and try again.',
      );

      peer.on('open', () => {
        if (epoch !== epochRef.current) return;
        clearStartTimeout();
        if (!connRef.current) setConnectionState('waiting');
      });

      peer.on('connection', (conn) => {
        if (epoch !== epochRef.current) return;
        if (connRef.current) {
          // Only two devices per room. Reject extra guests while one is paired.
          try {
            conn.close();
          } catch {
            // Already closed.
          }
          return;
        }
        attachConnection(conn, epoch);
      });

      peer.on('disconnected', () => {
        if (epoch !== epochRef.current || peer.destroyed) return;
        if (!connRef.current) scheduleReconnect(peer, epoch);
      });

      peer.on('error', (error) => {
        if (epoch !== epochRef.current) return;
        const type = peerErrorType(error);

        if (
          type === 'unavailable-id' &&
          roleRef.current === 'host' &&
          !connRef.current &&
          attempt < 8
        ) {
          try {
            peer.destroy();
          } catch {
            // Already destroyed.
          }
          if (peerRef.current === peer) peerRef.current = null;
          launch(randomRoomCode(code), attempt + 1);
          return;
        }
        if (type === 'peer-unavailable') return;
        // Signaling can drop without breaking an established P2P link.
        if (connRef.current) return;
        failConnection(friendlyPeerError(error));
      });
    };

    launch(roomCodeRef.current ?? randomRoomCode(), 0);
  }

  async function startJoin(rawCode: string) {
    if (typeof window === 'undefined') return;
    const code = normalizeRoomCode(rawCode);
    if (!code) return;

    clearStartTimeout();
    hardStop();
    clearSessionHistory();

    const epoch = ++epochRef.current;
    roleRef.current = 'guest';
    setRole('guest');
    setRoom(code);
    setConnectionState('connecting');
    setErrorMessage(null);

    try {
      const url = new URL(window.location.href);
      url.searchParams.set('room', code);
      window.history.replaceState(null, '', url.toString());
    } catch {
      // History updates are cosmetic.
    }

    let PeerClass: PeerClass;
    try {
      PeerClass = await loadPeerClass();
    } catch {
      failConnection('Could not load the P2P library. Refresh the page and try again.');
      return;
    }
    if (epoch !== epochRef.current) return;
    ensureSelfDevice();

    let peer: PeerInstance;
    try {
      peer = new PeerClass(getPeerOptions());
    } catch {
      failConnection('Could not start the pairing radar. Refresh the page and try again.');
      return;
    }
    peerRef.current = peer;

    armStartTimeout(
      epoch,
      'The pairing service is taking too long to respond. Check your internet connection and try again.',
    );

    peer.on('open', () => {
      if (epoch !== epochRef.current) return;
      clearStartTimeout();
      if (connRef.current) return;
      try {
        const conn = peer.connect(roomPeerId(code), {
          reliable: true,
          serialization: 'raw',
        });
        if (!conn) {
          failConnection('Could not start pairing. Try again.');
          return;
        }
        attachConnection(conn, epoch);
      } catch {
        failConnection('Could not start pairing. Try again.');
      }
    });

    peer.on('connection', (conn) => {
      // Guests never accept inbound connections.
      if (epoch !== epochRef.current) return;
      try {
        conn.close();
      } catch {
        // Already closed.
      }
    });

    peer.on('disconnected', () => {
      if (epoch !== epochRef.current || peer.destroyed) return;
      if (!connRef.current) scheduleReconnect(peer, epoch);
    });

    peer.on('error', (error) => {
      if (epoch !== epochRef.current) return;
      const type = peerErrorType(error);
      if (type === 'peer-unavailable') {
        failConnection(
          `Room ${code} was not found. Check the code, or make sure the other device still has this page open.`,
        );
        return;
      }
      if (connRef.current) return;
      failConnection(friendlyPeerError(error));
    });
  }

  function joinRoom(code: string) {
    void startJoin(code);
  }

  function hostNewRoom() {
    void startHost();
  }

  function retry() {
    if (roleRef.current === 'guest' && roomCodeRef.current) {
      void startJoin(roomCodeRef.current);
    } else {
      void startHost();
    }
  }

  /** Queue files for sending. Returns false when no device is paired. */
  function sendFiles(files: File[]): boolean {
    const dc = dcRef.current;
    if (!dc || dc.readyState !== 'open' || !connectedRef.current) return false;
    const valid = files.filter((file) => file && Number.isFinite(file.size) && file.size >= 0);
    if (valid.length === 0) return false;

    const now = Date.now();
    const items: TransferItem[] = valid.map((file, index) => ({
      id: makeId('file'),
      direction: 'send',
      name: sanitizeFileName(file.name || 'file'),
      size: file.size,
      mime: file.type || 'application/octet-stream',
      transferred: 0,
      speedBps: 0,
      etaSeconds: null,
      status: 'queued',
      createdAt: now + index,
    }));

    items.forEach((item, index) => {
      fileMapRef.current.set(item.id, valid[index]);
    });
    queueRef.current.push(...items.map((item) => item.id));
    setTransfers((previous) => [...items, ...previous]);
    void pumpQueue();
    return true;
  }

  /** Send a link or note over the control channel. Returns false when not paired. */
  function sendText(rawText: string): boolean {
    const dc = dcRef.current;
    const text = rawText.trim();
    if (!dc || dc.readyState !== 'open' || !connectedRef.current) return false;
    if (text.length === 0 || text.length > MAX_TEXT_LENGTH) return false;

    const id = makeId('text');
    const createdAt = Date.now();
    const sent = sendOnChannel(dc, { t: 'text', id, text, createdAt });
    if (!sent) return false;

    setTexts((previous) =>
      [{ id, direction: 'send' as const, text, createdAt }, ...previous].slice(
        0,
        MAX_TEXT_ITEMS,
      ),
    );
    return true;
  }

  function cancelTransfer(id: string) {
    const queuedIndex = queueRef.current.indexOf(id);
    if (queuedIndex !== -1) {
      queueRef.current.splice(queuedIndex, 1);
      fileMapRef.current.delete(id);
      updateTransfer(id, { status: 'cancelled', speedBps: 0, etaSeconds: null });
      return;
    }

    const active = activeSendRef.current;
    if (active && active.id === id) {
      // Once every byte is sent we wait for the receiver's ack; too late to cancel.
      if (ackWaitersRef.current.has(id)) return;
      sendOnChannel(dcRef.current, { t: 'cancel', id });
      if (!active.controller.signal.aborted) active.controller.abort(CANCEL_REASON);
    }
  }

  function clearTransfers() {
    revokeObjectUrls();
    setTransfers((previous) =>
      previous.filter(
        (item) => item.status === 'transferring' || item.status === 'queued',
      ),
    );
  }

  function clearTexts() {
    setTexts([]);
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const room = normalizeRoomCode(params.get('room'));
    let cancelled = false;

    // Start after mount so the first paint is not blocked by signaling setup.
    const initTimer = window.setTimeout(() => {
      if (cancelled) return;
      if (room) {
        void startJoin(room);
      } else {
        void startHost();
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(initTimer);
      epochRef.current += 1;
      hardStop('Session ended.');
      revokeObjectUrls();
    };
    // Mount once. The lifecycle helpers read refs, so they do not need deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    role,
    roomCode,
    connectionState,
    connectionRoute,
    candidateType,
    localIp,
    turboMode,
    setTurboMode,
    errorMessage,
    peerDevice,
    selfDevice,
    transfers,
    texts,
    joinRoom,
    hostNewRoom,
    retry,
    sendFiles,
    sendText,
    cancelTransfer,
    clearTransfers,
    clearTexts,
  };
}
