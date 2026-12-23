import { Waves } from 'lucide-react';

export function BrandMark({ className = '' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-cyan-300/25 bg-gradient-to-br from-cyan-400/25 via-[#0d1a2c] to-emerald-400/15 shadow-glow-cyan ${className}`}
    >
      <Waves className="h-6 w-6 text-cyan-200" strokeWidth={2.2} />
      <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_12px_2px_rgba(52,211,153,0.75)]" />
    </div>
  );
}
