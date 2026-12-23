'use client';

import { motion } from 'framer-motion';
import { Link2, Search } from 'lucide-react';

import type { ConnectionState, DeviceKind } from '@/lib/types';

import { DeviceIcon } from './DeviceIcon';

interface RadarProps {
  connectionState: ConnectionState;
  roomCode: string | null;
  selfKind: DeviceKind;
  peerKind: DeviceKind;
  connected: boolean;
}

const SELF_POSITION = { left: 'calc(50% - 70px)', top: 'calc(50% + 59px)' };
const PEER_POSITION = { left: 'calc(50% + 70px)', top: 'calc(50% - 59px)' };

const BLIPS = [
  { left: '27%', top: '31%', delay: '0s' },
  { left: '72%', top: '23%', delay: '0.9s' },
  { left: '79%', top: '64%', delay: '1.7s' },
  { left: '22%', top: '69%', delay: '2.4s' },
];

function centerLabel(connectionState: ConnectionState): string {
  if (connectionState === 'connected') return 'Linked';
  if (connectionState === 'error') return 'Offline';
  if (connectionState === 'waiting') return 'Ready';
  if (connectionState === 'connecting') return 'Pairing';
  return 'Starting';
}

export function Radar({
  connectionState,
  roomCode,
  selfKind,
  peerKind,
  connected,
}: RadarProps) {
  const searching =
    connectionState === 'waiting' || connectionState === 'connecting';
  const error = connectionState === 'error';

  const description = connected
    ? `Paired with another device in room ${roomCode ?? ''}`
    : error
      ? 'Pairing is offline'
      : `Scanning for a device in room ${roomCode ?? ''}`;

  return (
    <div
      role="img"
      aria-label={description}
      className="relative mx-auto flex h-[264px] w-[264px] shrink-0 items-center justify-center select-none"
    >
      {/* Soft outer glow */}
      <div
        aria-hidden="true"
        className={`absolute inset-3 rounded-full blur-2xl transition-colors duration-700 ${
          connected ? 'bg-emerald-500/15' : error ? 'bg-rose-500/10' : 'bg-cyan-500/15'
        }`}
      />

      {/* Disc and concentric rings */}
      <div aria-hidden="true" className="radar-disc absolute inset-0 rounded-full" />
      <div
        aria-hidden="true"
        className="absolute inset-0 rounded-full border border-cyan-300/[0.14]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-[34px] rounded-full border border-cyan-300/[0.09]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-[68px] rounded-full border border-cyan-300/[0.08]"
      />

      {/* Crosshair */}
      <div
        aria-hidden="true"
        className="absolute left-5 right-5 top-1/2 h-px -translate-y-1/2 bg-gradient-to-r from-transparent via-cyan-300/15 to-transparent"
      />
      <div
        aria-hidden="true"
        className="absolute bottom-5 top-5 left-1/2 w-px -translate-x-1/2 bg-gradient-to-b from-transparent via-cyan-300/15 to-transparent"
      />

      {/* Rotating sweep */}
      <div aria-hidden="true" className="absolute inset-0 overflow-hidden rounded-full">
        <div
          className={`radar-sweep absolute inset-0 rounded-full ${
            connected ? 'radar-sweep--linked' : ''
          } ${error ? 'opacity-20' : ''}`}
        />
      </div>

      {/* Rotating dashed HUD ring */}
      <svg
        aria-hidden="true"
        viewBox="0 0 264 264"
        className="absolute inset-0 h-full w-full origin-center animate-[spin_42s_linear_infinite] motion-reduce:animate-none"
      >
        <circle
          cx="132"
          cy="132"
          r="122"
          fill="none"
          stroke={connected ? 'rgba(52,211,153,0.28)' : 'rgba(34,211,238,0.26)'}
          strokeWidth="1.2"
          strokeDasharray="2 11"
          strokeLinecap="round"
        />
      </svg>

      {/* Blips */}
      <div aria-hidden="true">
        {BLIPS.map((blip, index) => (
          <span
            key={index}
            className="absolute h-1 w-1 rounded-full bg-cyan-300/70"
            style={{ left: blip.left, top: blip.top }}
          >
            <span
              className="absolute -inset-1 animate-ping rounded-full bg-cyan-300/35 motion-reduce:animate-none"
              style={{ animationDelay: blip.delay, animationDuration: '3.6s' }}
            />
          </span>
        ))}
      </div>

      {/* Link beam between the two device nodes */}
      <svg aria-hidden="true" viewBox="0 0 264 264" className="absolute inset-0 h-full w-full">
        <defs>
          <linearGradient id="radar-beam" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#22d3ee" />
            <stop offset="1" stopColor="#34d399" />
          </linearGradient>
        </defs>
        <line
          x1="70"
          y1="184"
          x2="194"
          y2="80"
          stroke="url(#radar-beam)"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeDasharray="5 7"
          opacity={connected ? 0.85 : 0.16}
        />
      </svg>

      {/* This device node */}
      <motion.div
        style={SELF_POSITION}
        animate={
          connected
            ? { y: 0 }
            : { y: [0, -3, 0] }
        }
        transition={
          connected
            ? { duration: 0.2 }
            : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }
        }
        className="absolute z-10 -ml-5 -mt-5 flex h-10 w-10 items-center justify-center rounded-2xl border border-cyan-300/40 bg-gradient-to-br from-cyan-500/25 via-[#0b1524] to-slate-900 text-cyan-100 shadow-glow-cyan"
      >
        <DeviceIcon kind={selfKind} className="h-[18px] w-[18px]" />
      </motion.div>

      {/* Paired device node. Rendered directly (no exit animation) so it never
          goes stale while this tab is in the background. */}
      {connected ? (
        <motion.div
          key="paired"
          style={PEER_POSITION}
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 280, damping: 20 }}
          className="absolute z-10 -ml-5 -mt-5 flex h-10 w-10 items-center justify-center rounded-2xl border border-emerald-300/50 bg-gradient-to-br from-emerald-400/25 via-[#0b1a1a] to-slate-900 text-emerald-100 shadow-glow-emerald"
        >
          <span
            aria-hidden="true"
            className="absolute inset-0 -z-10 animate-pulse-ring rounded-2xl bg-emerald-400/35 motion-reduce:animate-none"
          />
          <DeviceIcon kind={peerKind} className="h-[18px] w-[18px]" />
        </motion.div>
      ) : searching ? (
        <motion.div
          key="searching"
          style={PEER_POSITION}
          initial={{ scale: 0.7, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.25 }}
          className="absolute z-10 -ml-5 -mt-5 flex h-10 w-10 items-center justify-center rounded-full border border-dashed border-cyan-300/40 bg-[#080c15]/75 text-cyan-300/80"
        >
          <Search className="h-4 w-4 animate-pulse motion-reduce:animate-none" />
        </motion.div>
      ) : null}

      {/* Core room code panel */}
      <div className="relative z-20 flex min-w-[140px] flex-col items-center rounded-[26px] border border-cyan-300/20 bg-[#070b14]/90 px-4 py-3 shadow-[0_0_55px_-14px_rgba(6,182,212,0.65)] backdrop-blur-xl">
        <span
          className={`text-[9px] font-semibold uppercase tracking-[0.3em] ${
            connected
              ? 'text-emerald-300/90'
              : error
                ? 'text-rose-300/80'
                : 'text-cyan-300/80'
          }`}
        >
          {centerLabel(connectionState)}
        </span>

        {connected ? (
          <div className="flex items-center gap-1.5 py-[3px]">
            <Link2 aria-hidden="true" className="h-[18px] w-[18px] text-emerald-300" />
            <span className="font-mono text-[22px] font-bold leading-none tracking-[0.14em] text-emerald-50">
              {roomCode ?? '••••'}
            </span>
          </div>
        ) : (
          <div className="py-0.5 font-mono text-[30px] font-bold leading-none tracking-[0.16em] text-white [text-shadow:0_0_20px_rgba(34,211,238,0.45)]">
            {roomCode ?? '••••'}
          </div>
        )}

        <span className="mt-1.5 text-[10px] text-slate-500">
          {connected ? 'Direct tunnel' : error ? 'Restart to pair' : 'Room code'}
        </span>
      </div>
    </div>
  );
}
