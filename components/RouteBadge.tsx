'use client';

import { AlertTriangle, Globe, Loader2, Wifi, Zap, type LucideIcon } from 'lucide-react';

import { formatSpeed } from '@/lib/format';
import type { ConnectionRoute } from '@/lib/types';

interface RouteBadgeProps {
  route: ConnectionRoute;
  candidateType: string;
  localIp: string | null;
  speedBps: number;
  transferring: boolean;
}

/** Show the tip when a live transfer runs slower than 5 MB/s. */
const SLOW_SPEED_BPS = 5 * 1024 * 1024;

interface RouteStyle {
  label: string;
  hint: string;
  Icon: LucideIcon;
  iconBox: string;
  iconSpin: boolean;
  badgeBox: string;
}

const ROUTE_STYLES: Record<ConnectionRoute, RouteStyle> = {
  lan: {
    label: 'Direct Local Wi-Fi (Ultra-Fast LAN)',
    hint: 'Same network. Full local Wi-Fi speed.',
    Icon: Wifi,
    iconBox: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300',
    iconSpin: false,
    badgeBox: 'border-emerald-400/25 bg-emerald-400/[0.08] text-emerald-200',
  },
  relay: {
    label: 'Internet Relay',
    hint: 'Traffic goes through a relay server. Speed is limited.',
    Icon: Globe,
    iconBox: 'border-amber-400/25 bg-amber-400/10 text-amber-300',
    iconSpin: false,
    badgeBox: 'border-amber-400/25 bg-amber-400/[0.08] text-amber-200',
  },
  direct: {
    label: 'Direct Internet (P2P)',
    hint: 'Direct link through your router. Not on the same local network.',
    Icon: Globe,
    iconBox: 'border-cyan-400/25 bg-cyan-400/10 text-cyan-300',
    iconSpin: false,
    badgeBox: 'border-cyan-400/25 bg-cyan-400/[0.08] text-cyan-200',
  },
  unknown: {
    label: 'Checking route…',
    hint: 'Reading the live WebRTC connection path.',
    Icon: Loader2,
    iconBox: 'border-slate-400/20 bg-slate-400/10 text-slate-300',
    iconSpin: true,
    badgeBox: 'border-white/10 bg-white/[0.04] text-slate-300',
  },
};

export function RouteBadge({
  route,
  candidateType,
  localIp,
  speedBps,
  transferring,
}: RouteBadgeProps) {
  const style = ROUTE_STYLES[route];
  const Icon = style.Icon;
  const slow = transferring && speedBps > 0 && speedBps < SLOW_SPEED_BPS;

  return (
    <section aria-label="Connection route" className="glass-card p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${style.iconBox}`}
          >
            <Icon
              className={`h-4 w-4 ${style.iconSpin ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
              Connection route
            </p>
            <p className="mt-0.5 text-[13px] font-medium text-slate-100">{style.hint}</p>
            <p className="mt-1 text-[11px] text-slate-400">
              ICE candidate: {candidateType} · Local IP:{' '}
              {localIp ?? 'unknown'}
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[10px] font-semibold tracking-wide sm:text-[11px] ${style.badgeBox}`}
          role="status"
          aria-live="polite"
        >
          <Zap className="h-3.5 w-3.5" aria-hidden="true" />
          {style.label}
        </span>
      </div>

      {slow && (
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2 text-[11px] leading-relaxed text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Speed is {formatSpeed(speedBps)}, below 5 MB/s. Switch both devices to a
            5 GHz hotspot for much faster transfers.
          </span>
        </p>
      )}
    </section>
  );
}
