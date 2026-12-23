'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'info';

export interface ToastMessage {
  id: number;
  message: string;
  tone: ToastTone;
}

const TONE_STYLES: Record<ToastTone, { box: string; icon: string }> = {
  success: {
    box: 'border-emerald-400/25 bg-[#0a1a1a]/95 text-emerald-50',
    icon: 'text-emerald-300',
  },
  error: {
    box: 'border-rose-400/25 bg-[#1a0d12]/95 text-rose-50',
    icon: 'text-rose-300',
  },
  info: {
    box: 'border-cyan-400/25 bg-[#0a1420]/95 text-cyan-50',
    icon: 'text-cyan-300',
  },
};

export function Toasts({ toasts }: { toasts: ToastMessage[] }) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 bottom-5 z-50 flex flex-col items-center gap-2 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:items-end"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const styles = TONE_STYLES[toast.tone];
          const Icon =
            toast.tone === 'success'
              ? CheckCircle2
              : toast.tone === 'error'
                ? AlertCircle
                : Info;
          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.97 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className={`pointer-events-auto flex max-w-sm items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed shadow-2xl backdrop-blur-xl ${styles.box}`}
            >
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${styles.icon}`} aria-hidden="true" />
              <span>{toast.message}</span>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
