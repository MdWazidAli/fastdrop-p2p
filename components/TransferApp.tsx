'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { CloudOff, ShieldCheck } from 'lucide-react';

import { useP2P } from '@/hooks/useP2P';
import { copyText } from '@/lib/clipboard';
import { triggerDownload } from '@/lib/download';
import { sanitizeFileName } from '@/lib/format';
import type { TransferItem } from '@/lib/types';

import { BrandMark } from './BrandMark';
import { ClipboardPanel } from './ClipboardPanel';
import { DropZone } from './DropZone';
import { PairingPanel } from './PairingPanel';
import { RouteBadge } from './RouteBadge';
import { Toasts, type ToastMessage } from './Toasts';
import { TransferList } from './TransferList';

const subscribeToOrigin = () => () => {};
const getClientOrigin = () => window.location.origin;
const getServerOrigin = () => '';

function isLocalhostOrigin(origin: string): boolean {
  if (!origin) return false;
  try {
    const host = new URL(origin).hostname;
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host === '0.0.0.0'
    );
  } catch {
    return false;
  }
}

export default function TransferApp() {
  const {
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
  } = useP2P();

  // The origin is only known in the browser. useSyncExternalStore keeps the
  // server snapshot empty, so hydration stays stable without an extra render.
  const origin = useSyncExternalStore(subscribeToOrigin, getClientOrigin, getServerOrigin);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastIdRef = useRef(0);
  const toastTimersRef = useRef<Map<number, number>>(new Map());

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const pushToast = useCallback((message: string, tone: ToastMessage['tone'] = 'info') => {
    const id = ++toastIdRef.current;
    setToasts((previous) => [...previous.slice(-2), { id, message, tone }]);
    const timer = window.setTimeout(() => {
      setToasts((previous) => previous.filter((toast) => toast.id !== id));
      toastTimersRef.current.delete(id);
    }, 3400);
    toastTimersRef.current.set(id, timer);
  }, []);

  const handleCopy = useCallback(
    async (text: string, label: string) => {
      const ok = await copyText(text);
      pushToast(
        ok
          ? `${label} copied to clipboard`
          : `Could not copy the ${label.toLowerCase()}. Select it and copy manually.`,
        ok ? 'success' : 'error',
      );
      return ok;
    },
    [pushToast],
  );

  const joinUrl = origin && roomCode ? `${origin}/?room=${roomCode}` : '';
  const isLocalhost = useMemo(() => isLocalhostOrigin(origin), [origin]);

  const connected = connectionState === 'connected';
  const transferring = transfers.some((item) => item.status === 'transferring');
  const liveSpeedBps = useMemo(
    () =>
      transfers.reduce(
        (total, item) =>
          total + (item.status === 'transferring' ? item.speedBps : 0),
        0,
      ),
    [transfers],
  );

  function handleFiles(files: File[]) {
    if (files.length === 0) return;
    if (!sendFiles(files)) {
      pushToast('Connect a device before sending files.', 'error');
    }
  }

  function handleSendText(text: string): boolean {
    const ok = sendText(text);
    if (ok) {
      pushToast('Text sent over the direct link', 'success');
    } else {
      pushToast('Connect a device before sending text.', 'error');
    }
    return ok;
  }

  function handleSave(item: TransferItem) {
    if (!item.url) return;
    try {
      triggerDownload(item.url, sanitizeFileName(item.name));
      pushToast('Save started. Check your downloads.', 'success');
    } catch {
      pushToast('Could not save this file. Try again.', 'error');
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-[#090D16] text-slate-100">
      {/* Ambient background */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0">
        <div className="bg-grid absolute inset-0" />
        <div className="absolute -top-48 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-cyan-500/[0.11] blur-[130px]" />
        <div className="absolute right-[-12%] top-[28%] h-[440px] w-[440px] rounded-full bg-emerald-500/[0.08] blur-[120px]" />
        <div className="absolute bottom-[-18%] left-[-12%] h-[480px] w-[560px] rounded-full bg-indigo-500/[0.09] blur-[130px]" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_20%,#090D16_88%)]" />
      </div>

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[1280px] flex-col px-4 pb-8 pt-5 sm:px-6 lg:px-8">
        <header className="mb-6 flex items-center justify-between gap-4 sm:mb-8">
          <div className="flex min-w-0 items-center gap-3">
            <BrandMark />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display text-[22px] font-bold leading-none tracking-tight text-white sm:text-2xl">
                  Aero<span className="text-gradient">Drop</span>
                </h1>
                <span className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-[0.16em] text-cyan-200/80">
                  P2P
                </span>
              </div>
              <p className="mt-1 truncate text-[11px] text-slate-400 sm:text-xs">
                Direct file &amp; video transfer. Phone to laptop, no cloud.
              </p>
            </div>
          </div>

          <div className="hidden shrink-0 items-center gap-2 sm:flex">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/[0.06] px-3 py-1.5 text-[11px] font-medium text-emerald-200">
              <CloudOff className="h-3.5 w-3.5" aria-hidden="true" />
              Zero cloud
            </span>
            <span className="hidden items-center gap-1.5 rounded-full border border-cyan-400/20 bg-cyan-400/[0.06] px-3 py-1.5 text-[11px] font-medium text-cyan-100 md:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              DTLS encrypted
            </span>
          </div>
        </header>

        <main className="grid flex-1 items-start gap-5 lg:grid-cols-[minmax(0,470px)_minmax(0,1fr)] xl:gap-6">
          <div className="lg:sticky lg:top-6">
            <PairingPanel
              role={role}
              roomCode={roomCode}
              joinUrl={joinUrl}
              isLocalhost={isLocalhost}
              connectionState={connectionState}
              errorMessage={errorMessage}
              peerDevice={peerDevice}
              selfDevice={selfDevice}
              onJoin={joinRoom}
              onHostNewRoom={hostNewRoom}
              onRetry={retry}
              onCopy={handleCopy}
            />
          </div>

          <div className="flex min-w-0 flex-col gap-5">
            {connected && (
              <>
                <label className="glass-card flex items-center justify-between gap-3 p-3.5 sm:p-4">
                  <span className="text-[12px] font-medium text-slate-200">
                    Turbo multi-channel (4 streams)
                  </span>
                  <input
                    type="checkbox"
                    checked={turboMode}
                    onChange={(event) => setTurboMode(event.target.checked)}
                    className="h-4 w-4 accent-cyan-400"
                  />
                </label>
                <RouteBadge
                  route={connectionRoute}
                  candidateType={candidateType}
                  localIp={localIp}
                  speedBps={liveSpeedBps}
                  transferring={transferring}
                />
              </>
            )}
            <DropZone
              connected={connected}
              peerName={peerDevice?.name ?? null}
              onFiles={handleFiles}
            />
            <ClipboardPanel
              connected={connected}
              texts={texts}
              onSendText={handleSendText}
              onCopy={handleCopy}
              onClear={clearTexts}
            />
            <TransferList
              transfers={transfers}
              onCancel={cancelTransfer}
              onSave={handleSave}
              onClear={clearTransfers}
            />
          </div>
        </main>

        <footer className="mt-8 flex flex-col items-center gap-2 border-t border-white/[0.05] pt-5 text-center text-[11px] leading-relaxed text-slate-500 sm:flex-row sm:justify-between sm:text-left">
          <p className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400/80" aria-hidden="true" />
            Peer-to-peer · DTLS encrypted · Files never touch a server
          </p>
          <p>Best on the same Wi-Fi or hotspot · 256 KB binary chunks</p>
        </footer>
      </div>

      <Toasts toasts={toasts} />
    </div>
  );
}
