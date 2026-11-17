import type { UsageWindow } from './usage-data';

/**
 * - `early`: too little of the window has passed to project anything useful
 * - `under`: at this pace some of the limit is left when the window resets
 * - `over`: at this pace the limit runs out before the window resets
 * - `expired`: the window has already reset, so the numbers are out of date
 */
export type PaceState = 'early' | 'under' | 'over' | 'expired';

export interface Pace {
  state: PaceState;
  /** Share of the window that has passed, 0-1. */
  elapsed: number;
  /** Projected usage when the window resets, in percent (100 means exactly used up). */
  projected: number;
  /** When the limit is projected to run out, in epoch milliseconds; only set for `over`. */
  runsOutAt?: number;
}

/** Below this share of elapsed time the projection swings too much to show. */
export const MIN_ELAPSED = 0.05;

export function computePace(window: UsageWindow, now: number): Pace {
  if (now >= window.resetsAt) {
    return { state: 'expired', elapsed: 1, projected: window.percent };
  }
  const startsAt = window.resetsAt - window.lengthMs;
  const elapsed = Math.min(1, Math.max(0, (now - startsAt) / window.lengthMs));

  if (window.percent >= 100) {
    return { state: 'over', elapsed, projected: window.percent, runsOutAt: now };
  }
  if (elapsed < MIN_ELAPSED) {
    return { state: 'early', elapsed, projected: window.percent };
  }

  const projected = window.percent / elapsed;
  if (projected <= 100) {
    return { state: 'under', elapsed, projected };
  }
  // Usage grows linearly from the window start, so 100% is reached at start + length * (100 / projected).
  const runsOutAt = startsAt + window.lengthMs * (100 / projected);
  return { state: 'over', elapsed, projected, runsOutAt };
}
