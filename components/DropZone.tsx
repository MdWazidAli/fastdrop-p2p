'use client';

import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  FolderOpen,
  LockKeyhole,
  ShieldCheck,
  UploadCloud,
  Wifi,
  Zap,
} from 'lucide-react';

interface DropZoneProps {
  connected: boolean;
  peerName: string | null;
  onFiles: (files: File[]) => void;
}

export function DropZone({ connected, peerName, onFiles }: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dragDepth = useRef(0);
  const [dragActive, setDragActive] = useState(false);

  function openPicker() {
    if (connected) inputRef.current?.click();
  }

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepth.current += 1;
    if (connected) setDragActive(true);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = connected ? 'copy' : 'none';
    }
    if (connected && !dragActive) setDragActive(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragActive(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepth.current = 0;
    setDragActive(false);
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length > 0) onFiles(files);
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (files.length > 0) onFiles(files);
  }

  return (
    <section aria-label="Send files" className="relative">
      <div
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={openPicker}
        className={`glass-card group relative overflow-hidden p-4 transition-all duration-300 sm:p-5 ${
          connected ? 'cursor-pointer' : ''
        } ${
          dragActive
            ? 'border-cyan-400/60 shadow-glow-cyan'
            : 'hover:border-white/[0.18]'
        }`}
      >
        {dragActive && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-cyan-400/[0.07]"
          />
        )}

        <div
          className={`relative flex flex-col items-center rounded-[20px] border border-dashed px-4 py-6 text-center transition-colors duration-300 sm:py-7 ${
            dragActive
              ? 'border-cyan-300/70 bg-cyan-400/[0.05]'
              : connected
                ? 'border-white/[0.12] bg-white/[0.015] group-hover:border-cyan-300/30'
                : 'border-white/[0.08] bg-white/[0.01]'
          }`}
        >
          <div
            className={`flex h-14 w-14 items-center justify-center rounded-2xl border transition-all duration-300 ${
              dragActive
                ? 'scale-110 border-cyan-300/50 bg-cyan-400/15 text-cyan-100 shadow-glow-cyan'
                : connected
                  ? 'border-cyan-400/25 bg-gradient-to-br from-cyan-500/20 to-emerald-500/10 text-cyan-200 shadow-glow-cyan'
                  : 'border-white/10 bg-white/[0.03] text-slate-500'
            }`}
          >
            {connected ? (
              <UploadCloud
                className={`h-7 w-7 transition-transform duration-300 ${
                  dragActive ? '-translate-y-0.5' : ''
                }`}
                aria-hidden="true"
              />
            ) : (
              <LockKeyhole className="h-6 w-6" aria-hidden="true" />
            )}
          </div>

          <h2 className="mt-4 font-display text-lg font-semibold tracking-tight text-white sm:text-xl">
            {dragActive
              ? 'Release to send'
              : connected
                ? 'Drop files here to send'
                : 'Pair a device to start sending'}
          </h2>

          <p className="mt-1.5 max-w-lg text-sm leading-relaxed text-slate-400">
            {connected ? (
              <>
                Videos, photos, archives, docs — any file type. They stream straight to{' '}
                <span className="font-medium text-slate-200">
                  {peerName ?? 'the other device'}
                </span>{' '}
                with no size limit and no cloud.
              </>
            ) : (
              'Waiting for the direct link. Drop files here or pick them once a phone or computer is paired.'
            )}
          </p>

          <button
            type="button"
            disabled={!connected}
            onClick={(event) => {
              event.stopPropagation();
              openPicker();
            }}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-5 py-3 text-sm font-semibold text-[#051018] shadow-[0_12px_36px_-14px_rgba(34,211,238,0.8)] transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:from-slate-700 disabled:to-slate-700 disabled:text-slate-400 disabled:shadow-none sm:w-auto"
          >
            {connected ? (
              <FolderOpen className="h-[18px] w-[18px]" aria-hidden="true" />
            ) : (
              <LockKeyhole className="h-[18px] w-[18px]" aria-hidden="true" />
            )}
            {connected ? 'Select Files / Videos / Photos' : 'Connect a device to send'}
          </button>

          <input
            ref={inputRef}
            type="file"
            multiple
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
            onClick={(event) => event.stopPropagation()}
            onChange={handleInputChange}
          />

          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Wifi className="h-3.5 w-3.5 text-cyan-400/80" aria-hidden="true" />
              Local Wi-Fi speed
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400/80" aria-hidden="true" />
              Direct &amp; encrypted
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5 text-amber-300/80" aria-hidden="true" />
              256 KB chunks
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
