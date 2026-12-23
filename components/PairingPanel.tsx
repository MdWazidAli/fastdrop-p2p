'use client';

import { useState, type FormEvent } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Hash,
  Link2,
  Loader2,
  Plus,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

import { deviceKindLabel } from '@/lib/device';
import type {
  ConnectionState,
  DeviceInfo,
  Role,
} from '@/lib/types';

import { DeviceIcon } from './DeviceIcon';
import { Radar } from './Radar';

interface PairingPanelProps {
  role: Role;
  roomCode: string | null;
  joinUrl: string;
  isLocalhost: boolean;
  connectionState: ConnectionState;
  errorMessage: string | null;
  peerDevice: DeviceInfo | null;
  selfDevice: DeviceInfo;
  onJoin: (code: string) => void;
  onHostNewRoom: () => void;
  onRetry: () => void;
  onCopy: (text: string, label: string) => Promise<boolean>;
}

interface StatusPillStyle {
  label: string;
  box: string;
  dot: string;
  ping: string;
}

function statusPill(
  connectionState: ConnectionState,
  errorMessage: string | null,
): StatusPillStyle {
  switch (connectionState) {
    case 'connected':
      return {
        label: 'Connected · Direct P2P LAN',
        box: 'border-emerald-400/25 bg-emerald-400/[0.08] text-emerald-200',
        dot: 'bg-emerald-400',
        ping: 'bg-emerald-400',
      };
    case 'waiting':
      return {
        label: 'Waiting for device',
        box: 'border-cyan-400/25 bg-cyan-400/[0.06] text-cyan-200',
        dot: 'bg-cyan-300',
        ping: 'bg-cyan-400',
      };
    case 'connecting':
      return {
        label: 'Pairing securely…',
        box: 'border-cyan-400/25 bg-cyan-400/[0.06] text-cyan-200',
        dot: 'bg-cyan-300',
        ping: 'bg-cyan-400',
      };
    case 'starting':
      return {
        label: 'Starting radar…',
        box: 'border-slate-400/20 bg-slate-400/[0.06] text-slate-300',
        dot: 'bg-slate-400',
        ping: 'bg-slate-400',
      };
    default:
      return {
        label: errorMessage?.includes('not found') ? 'Room not found' : 'Connection issue',
        box: 'border-rose-400/25 bg-rose-400/[0.07] text-rose-200',
        dot: 'bg-rose-400',
        ping: 'bg-rose-400',
      };
  }
}

const secondaryButton =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-cyan-300/30 hover:bg-cyan-400/10 hover:text-cyan-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40';

const primaryButton =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-4 py-2.5 text-xs font-semibold text-[#051018] shadow-[0_10px_30px_-12px_rgba(34,211,238,0.7)] transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:from-slate-700 disabled:to-slate-700 disabled:text-slate-400 disabled:shadow-none';

const fade = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.22, ease: 'easeOut' as const },
};

export function PairingPanel({
  role,
  roomCode,
  joinUrl,
  isLocalhost,
  connectionState,
  errorMessage,
  peerDevice,
  selfDevice,
  onJoin,
  onHostNewRoom,
  onRetry,
  onCopy,
}: PairingPanelProps) {
  const [joinValue, setJoinValue] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);

  const connected = connectionState === 'connected';
  const isError = connectionState === 'error';
  const pill = statusPill(connectionState, errorMessage);
  const showHostQr =
    role === 'host' &&
    (connectionState === 'starting' ||
      connectionState === 'waiting' ||
      connectionState === 'connecting');
  const showGuestJoining =
    role === 'guest' &&
    (connectionState === 'starting' || connectionState === 'connecting');
  const showJoinForm =
    role === 'host' &&
    (connectionState === 'starting' || connectionState === 'waiting');

  function submitJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (joinValue.length !== 4) {
      setJoinError('Enter the 4-digit code.');
      return;
    }
    if (role === 'host' && joinValue === roomCode) {
      setJoinError("That is this device's code. Enter the code shown on the other device.");
      return;
    }
    setJoinError(null);
    const code = joinValue;
    setJoinValue('');
    onJoin(code);
  }

  const partnerTile = connected
    ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-200'
    : connectionState === 'connecting'
      ? 'border-cyan-400/25 bg-cyan-400/10 text-cyan-200'
      : 'border-white/10 bg-white/[0.03] text-slate-500';

  return (
    <section aria-label="Pairing radar" className="glass-card overflow-hidden p-4 sm:p-6">
      {/* Subtle top highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/50 to-transparent"
      />

      <div className="relative flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <span className="panel-label">Pairing radar</span>
          <span className="hidden h-1 w-1 rounded-full bg-slate-600 sm:inline-block" />
          <span className="hidden text-[11px] text-slate-500 sm:inline">
            {connected ? '2 devices linked' : 'Searching nearby'}
          </span>
        </div>

        <span
          className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1.5 text-[10px] font-semibold tracking-wide sm:text-[11px] ${pill.box}`}
          role="status"
          aria-live="polite"
        >
          <span className="relative flex h-1.5 w-1.5">
            <span
              className={`absolute inline-flex h-full w-full rounded-full opacity-70 motion-reduce:animate-none ${
                connected || connectionState === 'connecting' || connectionState === 'waiting'
                  ? 'animate-ping'
                  : ''
              } ${pill.ping}`}
            />
            <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${pill.dot}`} />
          </span>
          {pill.label}
        </span>
      </div>

      <div className="relative mt-4">
        <Radar
          connectionState={connectionState}
          roomCode={roomCode}
          selfKind={selfDevice.kind}
          peerKind={peerDevice?.kind ?? 'unknown'}
          connected={connected}
        />
      </div>

      {/* Context panel below the radar. State blocks mount immediately (no exit
          animation) so a background tab can never show a stale pairing code. */}
      <div className="mt-4">
        {isError ? (
            <motion.div key="error" {...fade} className="rounded-2xl border border-rose-400/20 bg-rose-500/[0.06] p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-400/20 bg-rose-500/10 text-rose-300">
                  <AlertTriangle className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-rose-50">
                    {role === 'guest' ? 'Could not join the room' : 'Pairing stopped'}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-rose-100/70">
                    {errorMessage ?? 'Something interrupted the pairing. Try again.'}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" onClick={onRetry} className={primaryButton}>
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  {role === 'guest' ? 'Try again' : 'Restart pairing'}
                </button>
                {role === 'guest' && (
                  <button type="button" onClick={onHostNewRoom} className={secondaryButton}>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Host a new room
                  </button>
                )}
              </div>
            </motion.div>
          ) : showHostQr ? (
            <motion.div
              key="host-qr"
              {...fade}
              className="grid items-center gap-4 sm:grid-cols-[auto_minmax(0,1fr)]"
            >
              <div className="relative mx-auto w-fit sm:mx-0">
                <span aria-hidden="true" className="pointer-events-none absolute -left-1.5 -top-1.5 h-4 w-4 rounded-tl-lg border-l-2 border-t-2 border-cyan-300/80" />
                <span aria-hidden="true" className="pointer-events-none absolute -right-1.5 -top-1.5 h-4 w-4 rounded-tr-lg border-r-2 border-t-2 border-cyan-300/80" />
                <span aria-hidden="true" className="pointer-events-none absolute -bottom-1.5 -left-1.5 h-4 w-4 rounded-bl-lg border-b-2 border-l-2 border-cyan-300/80" />
                <span aria-hidden="true" className="pointer-events-none absolute -bottom-1.5 -right-1.5 h-4 w-4 rounded-br-lg border-b-2 border-r-2 border-cyan-300/80" />
                <div className="rounded-[20px] bg-white p-2.5 shadow-[0_0_48px_-14px_rgba(34,211,238,0.8)]">
                  {joinUrl ? (
                    <QRCodeSVG
                      value={joinUrl}
                      size={132}
                      level="M"
                      bgColor="#ffffff"
                      fgColor="#090D16"
                      marginSize={2}
                      title="Scan to pair with this device"
                    />
                  ) : (
                    <div className="flex h-[132px] w-[132px] items-center justify-center">
                      <Loader2 className="h-6 w-6 animate-spin text-cyan-600" aria-hidden="true" />
                    </div>
                  )}
                </div>
              </div>

              <div className="min-w-0 text-center sm:text-left">
                <p className="panel-label text-cyan-300/80">Scan to pair instantly</p>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                  Point your phone camera at the QR code. The page opens and connects
                  straight to this device.
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                  <button
                    type="button"
                    onClick={() => void onCopy(joinUrl, 'Join link')}
                    disabled={!joinUrl}
                    className={secondaryButton}
                  >
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy join link
                  </button>
                  <span className="inline-flex max-w-full items-center gap-1.5 truncate rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2 font-mono text-[11px] text-cyan-200/90">
                    <QrCode className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">?room={roomCode ?? '····'}</span>
                  </span>
                </div>
                {isLocalhost && (
                  <p className="mt-2 flex items-start justify-center gap-1.5 text-[11px] leading-relaxed text-amber-300/90 sm:justify-start">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    This page is on localhost, so a phone cannot open the QR link. Use the
                    deployed HTTPS URL or your computer&apos;s LAN address.
                  </p>
                )}
              </div>
            </motion.div>
          ) : showGuestJoining ? (
            <motion.div
              key="guest-joining"
              {...fade}
              className="flex items-center gap-3 rounded-2xl border border-cyan-400/15 bg-cyan-400/[0.05] px-4 py-3.5"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-300/20 bg-cyan-400/10">
                <Loader2 className="h-5 w-5 animate-spin text-cyan-300" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium text-cyan-50">
                  Pairing with room {roomCode ?? '····'}…
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
                  Opening a direct WebRTC link. Keep this page open.
                </p>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="connected"
              {...fade}
              className="flex items-center gap-3 rounded-2xl border border-emerald-400/15 bg-emerald-400/[0.05] px-4 py-3.5"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-300/20 bg-emerald-400/10 text-emerald-300">
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-emerald-50">
                  Secure direct tunnel active
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
                  Files stream straight between the devices. Nothing touches a server.
                </p>
              </div>
              <Wifi className="hidden h-5 w-5 shrink-0 text-emerald-300/70 sm:block" aria-hidden="true" />
            </motion.div>
          )}
      </div>

      {/* Manual code entry (host side, while no device is paired) */}
      {showJoinForm && (
        <div className="mt-5">
          <div className="flex items-center gap-3">
            <span className="h-px flex-1 bg-white/[0.06]" />
            <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              or join another device
            </span>
            <span className="h-px flex-1 bg-white/[0.06]" />
          </div>

          <form onSubmit={submitJoin} className="mt-3 flex items-center gap-2" noValidate>
            <div
              className={`flex min-w-0 flex-1 items-center gap-2 rounded-xl border bg-[#060a12]/70 px-3 transition focus-within:ring-2 focus-within:ring-cyan-400/15 ${
                joinError
                  ? 'border-rose-400/50'
                  : 'border-white/10 focus-within:border-cyan-400/50'
              }`}
            >
              <Hash className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              <input
                value={joinValue}
                onChange={(event) => {
                  setJoinValue(event.target.value.replace(/\D/g, '').slice(0, 4));
                  if (joinError) setJoinError(null);
                }}
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                maxLength={4}
                aria-label="4-digit room code"
                aria-invalid={joinError ? true : undefined}
                placeholder="Enter 4-digit code"
                className="w-full min-w-0 bg-transparent py-2.5 font-mono text-sm tracking-[0.32em] text-white placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-600 focus-visible:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={joinValue.length !== 4}
              className={primaryButton}
            >
              Join
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </form>
          {joinError && (
            <p className="mt-2 text-xs text-rose-300" role="alert">
              {joinError}
            </p>
          )}
        </div>
      )}

      {/* Device cards */}
      <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        <div className="glass-soft flex min-w-0 items-center gap-2.5 rounded-2xl p-2.5 sm:p-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-400/20 bg-cyan-400/10 text-cyan-200">
            <DeviceIcon kind={selfDevice.kind} className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
              This device
            </p>
            <p className="truncate text-[13px] font-medium text-slate-100" title={selfDevice.name}>
              {selfDevice.os === 'Unknown' ? 'This device' : selfDevice.os}
            </p>
            <p className="truncate text-[10px] text-slate-500">
              {selfDevice.browser === 'Browser' ? deviceKindLabel(selfDevice.kind) : selfDevice.browser}
            </p>
          </div>
        </div>

        <div className="flex items-center" aria-hidden="true">
          <span className={`h-px w-2.5 sm:w-4 ${connected ? 'bg-emerald-400/60' : 'bg-white/10'}`} />
          <span
            className={`flex h-6 w-6 items-center justify-center rounded-full border ${
              connected
                ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
                : 'border-white/10 bg-white/[0.03] text-slate-600'
            }`}
          >
            <Link2 className="h-3 w-3" />
          </span>
          <span className={`h-px w-2.5 sm:w-4 ${connected ? 'bg-emerald-400/60' : 'bg-white/10'}`} />
        </div>

        <div
          className={`flex min-w-0 items-center gap-2.5 rounded-2xl border p-2.5 sm:p-3 ${
            connected
              ? 'border-emerald-400/20 bg-emerald-400/[0.04]'
              : 'border-dashed border-white/10 bg-white/[0.015]'
          }`}
        >
          <span className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${partnerTile}`}>
            <DeviceIcon kind={peerDevice?.kind ?? 'unknown'} className="h-4 w-4" />
            {connected && (
              <span
                aria-hidden="true"
                className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_1px_rgba(52,211,153,0.8)]"
              />
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
              {connected ? 'Paired device' : connectionState === 'connecting' ? 'Pairing' : 'Waiting'}
            </p>
            <p className="truncate text-[13px] font-medium text-slate-100" title={peerDevice?.name}>
              {connected
                ? peerDevice?.os ?? 'Connected device'
                : connectionState === 'connecting'
                  ? 'Negotiating link…'
                  : 'No device yet'}
            </p>
            <p className="truncate text-[10px] text-slate-500">
              {connected
                ? peerDevice
                  ? `${peerDevice.browser} · ${deviceKindLabel(peerDevice.kind)}`
                  : 'Paired'
                : connectionState === 'connecting'
                  ? 'Direct WebRTC handshake'
                  : 'Scan the QR code or enter a code'}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
