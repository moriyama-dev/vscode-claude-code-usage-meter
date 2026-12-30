import * as assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PACE_BAR_CELLS, paceBar, splitCells } from '../../src/core/bars';

describe('paceBar', () => {
  it('fills a cell per 10% and marks the even pace', () => {
    assert.equal(paceBar(23, 71), '■■□□□□□│□□□');
  });

  it('shows usage reaching past the pace mark', () => {
    assert.equal(paceBar(85, 71), '■■■■■■■│■■□');
  });

  it('never draws usage past the mark while usage is below the pace', () => {
    for (let pace = 0; pace <= 100; pace++) {
      for (let used = 0; used <= pace; used++) {
        const afterMark = paceBar(used, pace).split('│')[1];
        assert.ok(!afterMark.includes('■'), `${used}% used at a pace of ${pace}%`);
      }
    }
  });

  it('puts the mark at either end', () => {
    assert.equal(paceBar(0, 0), '│□□□□□□□□□□');
    assert.equal(paceBar(40, 100), '■■■■□□□□□□│');
  });

  it('leaves the mark out when there is no pace', () => {
    assert.equal(paceBar(50), '■■■■■□□□□□');
  });

  it('keeps its length for values outside 0-100', () => {
    assert.equal(paceBar(130, 50), '■■■■■│■■■■■');
    assert.equal(paceBar(-5, 50), '□□□□□│□□□□□');
    assert.equal([...paceBar(130, 250)].length, PACE_BAR_CELLS + 1);
  });
});

describe('splitCells', () => {
  it('splits a bar of any width', () => {
    assert.deepEqual(splitCells(23, 20), { filled: 5, rest: 15 });
    assert.deepEqual(splitCells(0, 20), { filled: 0, rest: 20 });
    assert.deepEqual(splitCells(100, 20), { filled: 20, rest: 0 });
  });

  it('clamps values outside 0-100', () => {
    assert.deepEqual(splitCells(140, 20), { filled: 20, rest: 0 });
    assert.deepEqual(splitCells(-3, 20), { filled: 0, rest: 20 });
  });
});
