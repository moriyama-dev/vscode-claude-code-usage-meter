import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HALF_CELLS, markerCell, renderBar } from '../../src/core/bar';
import { MIN_ELAPSED, computePace } from '../../src/core/pace';
import { FIVE_HOURS_MS, WEEK_MS, type UsageWindow } from '../../src/core/usage-data';

const DAY = 24 * 60 * 60 * 1000;
const resetsAt = Date.parse('2026-11-19T17:00:00Z');
const startsAt = resetsAt - WEEK_MS;

function weekly(percent: number): UsageWindow {
  return { id: 'weekly', kind: 'weekly', model: '', percent, resetsAt, lengthMs: WEEK_MS };
}

describe('computePace', () => {
  it('projects usage at reset from the share of time passed', () => {
    const pace = computePace(weekly(21), startsAt + 5 * DAY);
    assert.equal(pace.state, 'under');
    assert.ok(Math.abs(pace.elapsed - 5 / 7) < 1e-9);
    assert.ok(Math.abs(pace.projected - 21 / (5 / 7)) < 1e-9);
  });

  it('is exactly on pace when usage matches time passed', () => {
    const pace = computePace(weekly(50), startsAt + 3.5 * DAY);
    assert.equal(pace.state, 'under');
    assert.ok(Math.abs(pace.projected - 100) < 1e-9);
  });

  it('reports when the limit runs out at a fast pace', () => {
    const pace = computePace(weekly(60), startsAt + 3 * DAY);
    assert.equal(pace.state, 'over');
    assert.ok(Math.abs(pace.projected - 140) < 1e-9);
    // 60% in 3 days is 20% a day, so 100% is reached after 5 days.
    assert.ok(Math.abs((pace.runsOutAt ?? 0) - (startsAt + 5 * DAY)) < 1);
  });

  it('treats a used-up limit as run out now', () => {
    const now = startsAt + 6 * DAY;
    const pace = computePace(weekly(100), now);
    assert.equal(pace.state, 'over');
    assert.equal(pace.runsOutAt, now);
  });

  it('does not project right after the window starts', () => {
    const pace = computePace(weekly(2), startsAt + WEEK_MS * (MIN_ELAPSED / 2));
    assert.equal(pace.state, 'early');
  });

  it('marks numbers from a window that has already reset', () => {
    assert.equal(computePace(weekly(80), resetsAt + 1).state, 'expired');
  });

  it('uses the window length for the 5-hour limit', () => {
    const session: UsageWindow = {
      id: 'session',
      kind: 'session',
      model: '',
      percent: 30,
      resetsAt,
      lengthMs: FIVE_HOURS_MS,
    };
    const pace = computePace(session, resetsAt - 2.5 * 60 * 60 * 1000);
    assert.ok(Math.abs(pace.elapsed - 0.5) < 1e-9);
    assert.ok(Math.abs(pace.projected - 60) < 1e-9);
  });
});

describe('markerCell', () => {
  it('puts low projections on the far left and on-pace at the center', () => {
    assert.equal(markerCell(0), 0);
    assert.equal(markerCell(29), 1);
    assert.equal(markerCell(99), HALF_CELLS - 1);
    assert.equal(markerCell(100), HALF_CELLS - 1);
    assert.equal(markerCell(101), HALF_CELLS);
  });

  it('pins very high projections to the far right', () => {
    assert.equal(markerCell(199), HALF_CELLS * 2 - 1);
    assert.equal(markerCell(500), HALF_CELLS * 2 - 1);
    assert.equal(markerCell(-5), 0);
  });
});

describe('renderBar', () => {
  it('draws the marker in the left half when there is room to spare', () => {
    const bar = renderBar({ state: 'under', elapsed: 0.7, projected: 29 });
    assert.equal(bar.left, '━●━━━');
    assert.equal(bar.right, '━━━━━');
  });

  it('draws the marker in the right half when the limit will run out', () => {
    const bar = renderBar({ state: 'over', elapsed: 0.5, projected: 140 });
    assert.equal(bar.left, '━━━━━');
    assert.equal(bar.right, '━━●━━');
  });

  it('draws no marker when there is nothing to project', () => {
    for (const state of ['early', 'expired'] as const) {
      const bar = renderBar({ state, elapsed: 0, projected: 0 });
      assert.ok(!bar.left.includes('●') && !bar.right.includes('●'));
    }
  });
});
