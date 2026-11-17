import type { Pace } from './pace';

/** Cells on each side of the center line. */
export const HALF_CELLS = 5;

const TRACK = '━';
const MARKER = '●';
const IDLE = '┄';

/**
 * Which cell the marker sits in, from 0 (far left) to `2 * HALF_CELLS - 1`
 * (far right). The left half covers 0-100% projected usage and the right half
 * 100-200%; anything beyond is pinned to the end.
 */
export function markerCell(projected: number): number {
  if (projected <= 100) {
    const cell = Math.floor((Math.max(0, projected) / 100) * HALF_CELLS);
    return Math.min(cell, HALF_CELLS - 1);
  }
  const cell = Math.floor(((projected - 100) / 100) * HALF_CELLS);
  return HALF_CELLS + Math.min(cell, HALF_CELLS - 1);
}

export interface BarHalves {
  left: string;
  right: string;
}

/**
 * Draws the bar as two halves so each can get its own color: the left half
 * (left over at reset) and the right half (runs out before reset).
 */
export function renderBar(pace: Pace): BarHalves {
  if (pace.state === 'early' || pace.state === 'expired') {
    const idle = IDLE.repeat(HALF_CELLS);
    return { left: idle, right: idle };
  }
  const cells = Array.from({ length: HALF_CELLS * 2 }, () => TRACK);
  cells[markerCell(pace.projected)] = MARKER;
  return { left: cells.slice(0, HALF_CELLS).join(''), right: cells.slice(HALF_CELLS).join('') };
}
