'use client';

import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Clock,
  Code2,
  Download,
  File,
  FileArchive,
  FileText,
  Film,
  Gauge,
  Image as ImageIcon,
  Inbox,
  Music,
  Timer,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react';

import {
  formatBytes,
  formatDuration,
  formatEta,
  formatSpeed,
} from '@/lib/format';
import type { TransferItem } from '@/lib/types';

interface TransferListProps {
  transfers: TransferItem[];
  onCancel: (id: string) => void;
  onSave: (item: TransferItem) => void;
  onClear: () => void;
}

interface FileVisual {
  Icon: LucideIcon;
  tone: string;
}

const VIDEO_EXT = new Set(['mp4', 'mkv', 'mov', 'avi', 'webm', 'm4v', '3gp', 'ts', 'flv', 'wmv']);
const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic', 'heif', 'bmp', 'svg', 'avif', 'raw']);
const AUDIO_EXT = new Set(['mp3', 'wav', 'flac', 'aac', 'ogg', 'm4a', 'opus']);
const ARCHIVE_EXT = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'iso']);
const DOC_EXT = new Set(['pdf', 'doc', 'docx', 'txt', 'md', 'xls', 'xlsx', 'ppt', 'pptx', 'csv', 'epub']);
const CODE_EXT = new Set(['js', 'ts', 'tsx', 'jsx', 'html', 'css', 'json', 'py', 'java', 'kt', 'swift', 'go', 'rs', 'sh', 'xml', 'yml', 'yaml']);

function getFileVisual(name: string, mime: string): FileVisual {
  const ext = name.includes('.') ? name.split('.').pop()?.toLowerCase() ?? '' : '';
  if (mime.startsWith('video/') || VIDEO_EXT.has(ext)) {
    return {
      Icon: Film,
      tone: 'border-fuchsia-400/20 bg-fuchsia-500/10 text-fuchsia-300',
    };
  }
  if (mime.startsWith('image/') || IMAGE_EXT.has(ext)) {
    return {
      Icon: ImageIcon,
      tone: 'border-cyan-400/20 bg-cyan-500/10 text-cyan-300',
    };
  }
  if (mime.startsWith('audio/') || AUDIO_EXT.has(ext)) {
    return {
      Icon: Music,
      tone: 'border-amber-400/20 bg-amber-500/10 text-amber-300',
    };
  }
  if (ARCHIVE_EXT.has(ext)) {
    return {
      Icon: FileArchive,
      tone: 'border-orange-400/20 bg-orange-500/10 text-orange-300',
    };
  }
  if (
    DOC_EXT.has(ext) ||
    mime === 'application/pdf' ||
    mime.startsWith('text/') ||
    mime.includes('document') ||
    mime.includes('spreadsheet')
  ) {
    return {
      Icon: FileText,
      tone: 'border-emerald-400/20 bg-emerald-500/10 text-emerald-300',
    };
  }
  if (CODE_EXT.has(ext) || mime.includes('javascript') || mime.includes('json')) {
    return {
      Icon: Code2,
      tone: 'border-sky-400/20 bg-sky-500/10 text-sky-300',
    };
  }
  return {
    Icon: File,
    tone: 'border-slate-400/20 bg-slate-400/10 text-slate-300',
  };
}

function statusPill(item: TransferItem) {
  switch (item.status) {
    case 'queued':
      return (
        <span className="mt-0.5 rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
          Queued
        </span>
      );
    case 'completed':
      return (
        <span className="mt-0.5 inline-flex items-center gap-1 rounded-full border border-emerald-400/20 bg-emerald-400/[0.07] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-emerald-300">
          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          Done
        </span>
      );
    case 'error':
      return (
        <span className="mt-0.5 inline-flex items-center gap-1 rounded-full border border-rose-400/20 bg-rose-400/[0.07] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-rose-300">
          <AlertCircle className="h-3 w-3" aria-hidden="true" />
          Failed
        </span>
      );
    case 'cancelled':
      return (
        <span className="mt-0.5 inline-flex items-center gap-1 rounded-full border border-amber-400/20 bg-amber-400/[0.07] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-amber-300">
          <Ban className="h-3 w-3" aria-hidden="true" />
          Stopped
        </span>
      );
    default:
      return null;
  }
}

function TransferRow({
  item,
  onCancel,
  onSave,
}: {
  item: TransferItem;
  onCancel: (id: string) => void;
  onSave: (item: TransferItem) => void;
}) {
  const isSend = item.direction === 'send';
  const { Icon, tone } = getFileVisual(item.name, item.mime);

  const percent =
    item.status === 'completed'
      ? 100
      : item.size > 0
        ? Math.min(100, Math.max(0, (item.transferred / item.size) * 100))
        : item.status === 'transferring'
          ? 100
          : 0;
  const roundedPercent = Math.round(percent);
  const transferring = item.status === 'transferring';
  const canCancel =
    item.status === 'queued' ||
    (transferring && item.size > 0 && item.transferred < item.size);

  const barTone =
    item.status === 'completed'
      ? 'bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-300'
      : item.status === 'error'
        ? 'bg-gradient-to-r from-rose-500 to-rose-400'
        : item.status === 'cancelled'
          ? 'bg-gradient-to-r from-amber-500 to-amber-300'
          : 'bg-gradient-to-r from-cyan-500 via-cyan-400 to-emerald-400';

  return (
    <motion.li
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: 10 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      className="relative overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.022] p-3.5 transition-colors hover:border-white/[0.12] sm:p-4"
    >
      <div className="flex items-start gap-3">
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border sm:h-11 sm:w-11 ${tone}`}
        >
          <Icon className="h-[18px] w-[18px] sm:h-5 sm:w-5" aria-hidden="true" />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p
                className="truncate text-[13px] font-medium text-slate-100 sm:text-sm"
                title={item.name}
              >
                {item.name}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                <span
                  className={`text-[10px] font-semibold uppercase tracking-[0.14em] ${
                    isSend ? 'text-cyan-300/80' : 'text-emerald-300/80'
                  }`}
                >
                  {isSend ? 'Send' : 'Receive'}
                </span>
                <span className="h-1 w-1 rounded-full bg-slate-600" aria-hidden="true" />
                <span>{formatBytes(item.size)}</span>
              </div>
            </div>

            <div className="flex shrink-0 items-start gap-1.5">
              {transferring ? (
                <span className="mt-1 font-mono text-xs font-semibold tabular-nums text-cyan-200">
                  {roundedPercent}%
                </span>
              ) : (
                statusPill(item)
              )}
              {canCancel && (
                <button
                  type="button"
                  onClick={() => onCancel(item.id)}
                  aria-label={`Cancel transfer of ${item.name}`}
                  title="Cancel transfer"
                  className="rounded-lg border border-white/10 bg-white/[0.03] p-1 text-slate-400 transition hover:border-rose-400/30 hover:bg-rose-400/10 hover:text-rose-200 active:scale-95"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div
            role="progressbar"
            aria-label={`${item.name} transfer progress`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={roundedPercent}
            className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/[0.06]"
          >
            <div
              className={`relative h-full overflow-hidden rounded-full transition-[width] duration-200 ease-out ${barTone}`}
              style={{ width: `${percent}%` }}
            >
              {transferring && percent < 100 && (
                <span
                  aria-hidden="true"
                  className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/45 to-transparent motion-reduce:animate-none"
                />
              )}
            </div>
          </div>

          {transferring && (
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5 text-slate-300">
                <Gauge className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
                {formatSpeed(item.speedBps)}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Timer className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                {percent >= 100
                  ? 'Finalizing on receiver…'
                  : item.etaSeconds === null
                    ? 'Calculating ETA…'
                    : `ETA ${formatEta(item.etaSeconds)}`}
              </span>
              <span className="ml-auto font-mono text-[10px] tabular-nums text-slate-500">
                {formatBytes(item.transferred)} / {formatBytes(item.size)}
              </span>
            </div>
          )}

          {item.status === 'queued' && (
            <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-slate-400">
              <Clock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              Waiting for the current transfer to finish…
            </div>
          )}

          {item.status === 'completed' && (
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 text-[11px] text-slate-400">
              {item.size > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <Gauge className="h-3.5 w-3.5 text-emerald-400/80" aria-hidden="true" />
                  {formatSpeed(item.speedBps)} avg
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Timer className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                {formatDuration(item.durationMs)}
              </span>
              <span className="inline-flex items-center gap-1 text-emerald-300/90">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {isSend
                  ? 'Delivered & confirmed'
                  : item.autoDownloaded
                    ? 'Auto-download started'
                    : 'Ready to save'}
              </span>
              {!isSend && item.url && (
                <button
                  type="button"
                  onClick={() => onSave(item)}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 transition hover:border-emerald-300/40 hover:bg-emerald-400/15 active:scale-[0.98]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Save File
                </button>
              )}
            </div>
          )}

          {item.status === 'error' && (
            <div className="mt-2.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-rose-300/90">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{item.error ?? 'The transfer failed.'}</span>
            </div>
          )}

          {item.status === 'cancelled' && (
            <div className="mt-2.5 flex items-center gap-1.5 text-[11px] text-amber-300/80">
              <Ban className="h-3.5 w-3.5" aria-hidden="true" />
              Transfer cancelled.
            </div>
          )}
        </div>
      </div>
    </motion.li>
  );
}

export function TransferList({
  transfers,
  onCancel,
  onSave,
  onClear,
}: TransferListProps) {
  const active = transfers
    .filter((item) => item.status === 'transferring' || item.status === 'queued')
    .sort((a, b) => a.createdAt - b.createdAt);
  const finished = transfers
    .filter((item) => item.status !== 'transferring' && item.status !== 'queued')
    .sort((a, b) => (b.completedAt ?? b.createdAt) - (a.completedAt ?? a.createdAt));
  const ordered = [...active, ...finished];

  const hasLive = transfers.some((item) => item.status === 'transferring');
  const hasFinished = finished.length > 0;

  return (
    <section aria-label="Transfer dashboard" className="glass-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold tracking-tight text-white">
            Transfer dashboard
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Live progress, speed and time remaining.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {hasLive && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/20 bg-cyan-400/[0.06] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-cyan-200">
              <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-400 opacity-70 motion-reduce:animate-none" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-cyan-300" />
              </span>
              Live
            </span>
          )}
          {hasFinished && (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-slate-400 transition hover:border-white/15 hover:bg-white/[0.06] hover:text-slate-200 active:scale-[0.98]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clear history
            </button>
          )}
        </div>
      </div>

      {ordered.length === 0 ? (
        <div className="mt-4 flex flex-col items-center rounded-2xl border border-dashed border-white/[0.08] bg-white/[0.012] px-4 py-8 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] text-slate-500">
            <Inbox className="h-5 w-5" aria-hidden="true" />
          </span>
          <p className="mt-3 text-sm font-medium text-slate-200">No transfers yet</p>
          <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">
            Files you send or receive appear here with a live progress bar, transfer
            speed and ETA. Completed files stay available for the session.
          </p>
        </div>
      ) : (
        <ul className="mt-4 space-y-2.5">
          <AnimatePresence initial={false}>
            {ordered.map((item) => (
              <TransferRow
                key={item.id}
                item={item}
                onCancel={onCancel}
                onSave={onSave}
              />
            ))}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}
