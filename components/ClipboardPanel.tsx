'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  ClipboardPaste,
  Copy,
  Link2,
  Send,
  Trash2,
} from 'lucide-react';

import { formatClock } from '@/lib/format';
import type { TextItem } from '@/lib/types';

interface ClipboardPanelProps {
  connected: boolean;
  texts: TextItem[];
  onSendText: (text: string) => boolean;
  onCopy: (text: string, label: string) => Promise<boolean>;
  onClear: () => void;
}

export function ClipboardPanel({
  connected,
  texts,
  onSendText,
  onCopy,
  onClear,
}: ClipboardPanelProps) {
  const [value, setValue] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  function submitText(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = value.trim();
    if (!connected || text.length === 0) return;
    if (onSendText(text)) setValue('');
  }

  async function handleCopy(item: TextItem) {
    const label = /^https?:\/\//i.test(item.text) ? 'Link' : 'Text';
    const ok = await onCopy(item.text, label);
    if (!ok) return;
    setCopiedId(item.id);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedId(null);
      copyTimerRef.current = null;
    }, 2000);
  }

  return (
    <section aria-label="Quick text and link share" className="glass-card p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-cyan-400/20 bg-cyan-400/10 text-cyan-200">
          <ClipboardPaste className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold tracking-tight text-white">
            Quick text / link
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
            Paste a URL or note on one device. Copy it on the other in one click.
          </p>
        </div>
      </div>

      <form onSubmit={submitText} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
        <div
          className={`flex min-w-0 flex-1 items-center gap-2 rounded-xl border bg-[#060a12]/70 px-3 transition focus-within:border-cyan-400/50 focus-within:ring-2 focus-within:ring-cyan-400/15 ${
            connected ? 'border-white/10' : 'border-white/[0.07]'
          }`}
        >
          <Link2 className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          <input
            type="text"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            disabled={!connected}
            maxLength={10_000}
            autoComplete="off"
            spellCheck={false}
            aria-label="Text or link to send"
            placeholder={connected ? 'Paste a URL or type a note…' : 'Connect a device to share text'}
            className="w-full min-w-0 bg-transparent py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus-visible:outline-none disabled:cursor-not-allowed disabled:text-slate-500"
          />
        </div>
        <button
          type="submit"
          disabled={!connected || value.trim().length === 0}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-cyan-300/25 bg-cyan-400/10 px-4 py-2.5 text-sm font-semibold text-cyan-100 transition hover:border-cyan-300/40 hover:bg-cyan-400/15 active:scale-[0.98] disabled:cursor-not-allowed disabled:border-white/[0.07] disabled:bg-white/[0.02] disabled:text-slate-600"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          Send
        </button>
      </form>

      {texts.length > 0 && (
        <div className="mt-4 border-t border-white/[0.06] pt-3">
          <div className="flex items-center justify-between gap-2">
            <span className="panel-label">Shared this session</span>
            <button
              type="button"
              onClick={() => {
                setCopiedId(null);
                onClear();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 transition hover:bg-white/[0.04] hover:text-slate-300"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              Clear
            </button>
          </div>

          <ul className="custom-scroll mt-2 max-h-60 space-y-2 overflow-y-auto pr-1">
            <AnimatePresence initial={false}>
              {texts.map((item) => {
                const received = item.direction === 'receive';
                const copied = copiedId === item.id;
                return (
                  <motion.li
                    key={item.id}
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ duration: 0.2 }}
                    className="flex items-start gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2.5"
                  >
                    <span
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
                        received
                          ? 'bg-emerald-400/10 text-emerald-300'
                          : 'bg-cyan-400/10 text-cyan-300'
                      }`}
                    >
                      {received ? (
                        <ArrowDownLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </span>

                    <div className="min-w-0 flex-1">
                      <p
                        className="line-clamp-2 whitespace-pre-wrap break-all text-[13px] leading-relaxed text-slate-200"
                        title={item.text}
                      >
                        {item.text}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10px] text-slate-500">
                        <span className="font-semibold uppercase tracking-[0.14em]">
                          {received ? 'Received' : 'Sent'}
                        </span>
                        <span>{formatClock(item.createdAt)}</span>
                        {item.autoCopied && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/10 px-1.5 py-0.5 font-medium text-emerald-300">
                            <Check className="h-2.5 w-2.5" aria-hidden="true" />
                            Auto-copied
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleCopy(item)}
                      aria-label={
                        copied
                          ? 'Copied to clipboard'
                          : `Copy shared text: ${item.text.slice(0, 48)}`
                      }
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition active:scale-[0.97] ${
                        copied
                          ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
                          : 'border-white/10 bg-white/[0.035] text-slate-200 hover:border-cyan-300/35 hover:bg-cyan-400/10 hover:text-cyan-100'
                      }`}
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          Copy
                        </>
                      )}
                    </button>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        </div>
      )}
    </section>
  );
}
