export interface SpeedSample {
  speedBps: number;
  etaSeconds: number | null;
}

export interface SpeedTracker {
  sample(bytes: number, total: number, now?: number): SpeedSample;
  readonly speedBps: number;
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * Smoothed throughput tracker. Call sample() at most every ~100 ms with the
 * number of bytes moved so far. The first sample uses the time since creation.
 */
export function createSpeedTracker(): SpeedTracker {
  let lastTime = nowMs();
  let lastBytes = 0;
  let ewma = 0;

  return {
    get speedBps() {
      return ewma;
    },
    sample(bytes: number, total: number, now: number = nowMs()): SpeedSample {
      const elapsed = (now - lastTime) / 1000;
      if (elapsed > 0.001) {
        const instant = Math.max(0, (bytes - lastBytes) / elapsed);
        ewma = ewma === 0 ? instant : ewma * 0.72 + instant * 0.28;
        lastTime = now;
        lastBytes = bytes;
      }
      const remaining = Math.max(0, total - bytes);
      let etaSeconds: number | null = null;
      if (remaining === 0) {
        etaSeconds = 0;
      } else if (ewma > 1024) {
        etaSeconds = remaining / ewma;
      }
      return { speedBps: ewma, etaSeconds };
    },
  };
}
