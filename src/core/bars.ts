// The status bar glyphs are all in WGL4, the character set that the UI fonts on
// Windows cover, so they do not fall back to a font with different metrics.
const FILLED = '■';
const EMPTY = '□';
const PACE_MARK = '│';

/** Cells in the status bar bar; each one stands for 10%. */
export const PACE_BAR_CELLS = 10;

function cellsFor(percent: number, total: number): number {
  return Math.min(total, Math.max(0, Math.round((percent / 100) * total)));
}

/**
 * Draws usage as filled cells with a line where an even pace would be by now,
 * for example `■■□□□□□│□□□` for 23% used at 71% of the window. Filled cells
 * reaching past the line mean usage is ahead of pace. Leave `pacePercent` out
 * when there is no pace to compare with.
 */
export function paceBar(percent: number, pacePercent?: number): string {
  const filled = cellsFor(percent, PACE_BAR_CELLS);
  const mark = pacePercent === undefined ? -1 : cellsFor(pacePercent, PACE_BAR_CELLS);
  let bar = '';
  for (let cell = 0; cell < PACE_BAR_CELLS; cell++) {
    if (cell === mark) {
      bar += PACE_MARK;
    }
    bar += cell < filled ? FILLED : EMPTY;
  }
  return mark === PACE_BAR_CELLS ? bar + PACE_MARK : bar;
}

/** How many of `total` cells are filled and how many are left for `percent`. */
export function splitCells(percent: number, total: number): { filled: number; rest: number } {
  const filled = cellsFor(percent, total);
  return { filled, rest: total - filled };
}
