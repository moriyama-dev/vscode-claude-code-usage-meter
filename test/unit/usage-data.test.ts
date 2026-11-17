import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FIVE_HOURS_MS, WEEK_MS, parseResetTime, parseUsageCache, parseUsageText } from '../../src/core/usage-data';

const RESET = '2026-11-19T17:00:00.338662+00:00';

/** Shape seen in ~/.claude.json with Claude Code 2.1.325 on a plan without a 5-hour limit. */
function weeklyOnlyConfig(): unknown {
  return {
    cachedUsageUtilization: {
      fetchedAtMs: 1794934102216,
      accountUuid: 'abc',
      utilization: {
        five_hour: null,
        seven_day: { utilization: 20, resets_at: RESET, limit_dollars: null },
        seven_day_opus: null,
        limits: [
          { kind: 'weekly_all', group: 'weekly', percent: 21, resets_at: RESET, scope: null, is_active: true },
          {
            kind: 'weekly_scoped',
            group: 'weekly',
            percent: 7,
            resets_at: '2026-11-19T16:59:59.869307+00:00',
            scope: { model: { id: null, display_name: 'Fable' }, surface: null },
            is_active: false,
          },
        ],
      },
    },
  };
}

describe('parseUsageCache', () => {
  it('reads the weekly limit and model-specific limits', () => {
    const snapshot = parseUsageCache(weeklyOnlyConfig());
    assert.ok(snapshot);
    assert.equal(snapshot.fetchedAt, 1794934102216);
    assert.deepEqual(
      snapshot.windows.map((w) => [w.id, w.kind, w.model, w.percent, w.lengthMs]),
      [
        ['weekly', 'weekly', '', 21, WEEK_MS],
        ['model:fable', 'model', 'Fable', 7, WEEK_MS],
      ],
    );
    assert.equal(snapshot.windows[0].resetsAt, Date.parse(RESET));
  });

  it('prefers the limits list over seven_day for the weekly limit', () => {
    const weekly = parseUsageCache(weeklyOnlyConfig())?.windows.find((w) => w.id === 'weekly');
    assert.equal(weekly?.percent, 21);
  });

  it('falls back to seven_day when the limits list is missing', () => {
    const config = weeklyOnlyConfig() as { cachedUsageUtilization: { utilization: Record<string, unknown> } };
    delete config.cachedUsageUtilization.utilization.limits;
    const snapshot = parseUsageCache(config);
    assert.deepEqual(
      snapshot?.windows.map((w) => [w.id, w.percent]),
      [['weekly', 20]],
    );
  });

  it('adds the 5-hour limit first when the plan has one', () => {
    const config = weeklyOnlyConfig() as { cachedUsageUtilization: { utilization: Record<string, unknown> } };
    config.cachedUsageUtilization.utilization.five_hour = { utilization: 42, resets_at: '2026-11-17T20:00:00+00:00' };
    const snapshot = parseUsageCache(config);
    assert.deepEqual(
      snapshot?.windows.map((w) => w.id),
      ['session', 'weekly', 'model:fable'],
    );
    const session = snapshot?.windows[0];
    assert.equal(session?.percent, 42);
    assert.equal(session?.lengthMs, FIVE_HOURS_MS);
  });

  it('returns undefined when the cache is missing or malformed', () => {
    assert.equal(parseUsageCache(undefined), undefined);
    assert.equal(parseUsageCache({}), undefined);
    assert.equal(parseUsageCache({ cachedUsageUtilization: { fetchedAtMs: 'x', utilization: {} } }), undefined);
    assert.equal(parseUsageCache({ cachedUsageUtilization: { fetchedAtMs: 1 } }), undefined);
  });

  it('returns no windows when nothing usable is cached', () => {
    const snapshot = parseUsageCache({ cachedUsageUtilization: { fetchedAtMs: 1, utilization: { five_hour: null } } });
    assert.deepEqual(snapshot, { fetchedAt: 1, windows: [] });
  });

  it('skips model limits without a model name and entries with bad numbers', () => {
    const snapshot = parseUsageCache({
      cachedUsageUtilization: {
        fetchedAtMs: 1,
        utilization: {
          limits: [
            { kind: 'weekly_scoped', percent: 3, resets_at: RESET, scope: { model: { display_name: '' } } },
            { kind: 'weekly_all', percent: 'high', resets_at: RESET },
            { kind: 'weekly_all', percent: 5, resets_at: 'not a date' },
          ],
        },
      },
    });
    assert.deepEqual(snapshot?.windows, []);
  });
});

describe('parseResetTime', () => {
  const now = Date.parse('2026-11-17T16:50:00Z');

  it('reads a date with an hour', () => {
    assert.equal(parseResetTime('Nov 19, 5pm (UTC)', now), Date.parse('2026-11-19T17:00:00Z'));
  });

  it('reads a date with minutes', () => {
    assert.equal(parseResetTime('Nov 19, 4:59pm (UTC)', now), Date.parse('2026-11-19T16:59:00Z'));
  });

  it('takes a time without a date as the next occurrence', () => {
    assert.equal(parseResetTime('8pm (UTC)', now), Date.parse('2026-11-17T20:00:00Z'));
    assert.equal(parseResetTime('3am (UTC)', now), Date.parse('2026-11-18T03:00:00Z'));
    assert.equal(parseResetTime('12am (UTC)', now), Date.parse('2026-11-18T00:00:00Z'));
  });

  it('moves a date that looks past into next year', () => {
    assert.equal(parseResetTime('Jan 2, 5pm (UTC)', now), Date.parse('2027-01-02T17:00:00Z'));
  });

  it('rejects other formats', () => {
    assert.equal(parseResetTime('tomorrow', now), undefined);
    assert.equal(parseResetTime('Nov 19, 5pm', now), undefined);
  });
});

describe('parseUsageText', () => {
  const now = Date.parse('2026-11-17T16:50:00Z');
  const text = [
    'You are currently using your subscription to power your Claude Code usage',
    '',
    'Current session: 42% used · resets 8pm (UTC)',
    'Current week (all models): 21% used · resets Nov 19, 5pm (UTC)',
    'Current week (Fable): 7% used · resets Nov 19, 4:59pm (UTC)',
    'Current week (Sonnet only): 3% used · resets Nov 19, 5pm (UTC)',
    '',
    "What's contributing to your usage?",
    '  46%  Start fresh when you switch tasks · run /clear',
  ].join('\n');

  it('reads every window that /usage prints', () => {
    const snapshot = parseUsageText(text, now);
    assert.ok(snapshot);
    assert.equal(snapshot.fetchedAt, now);
    assert.deepEqual(
      snapshot.windows.map((w) => [w.id, w.model, w.percent, w.resetsAt]),
      [
        ['session', '', 42, Date.parse('2026-11-17T20:00:00Z')],
        ['weekly', '', 21, Date.parse('2026-11-19T17:00:00Z')],
        ['model:fable', 'Fable', 7, Date.parse('2026-11-19T16:59:00Z')],
        ['model:sonnet', 'Sonnet', 3, Date.parse('2026-11-19T17:00:00Z')],
      ],
    );
  });

  it('returns undefined when no limit lines are present', () => {
    assert.equal(parseUsageText('You are using an API key.', now), undefined);
  });
});
