import { describe, expect, it } from 'vitest';
import { compare, turns, type Word } from '../../../../../src/app/measure/bench/compare';
import { contention } from '../../../../../src/app/measure/frame/contention';
import { madeUpChip, type Machine } from './chip';

const words = (m: Machine, runs: number, groups = 8, contended = false) => { const n: Record<Word, number> = { faster: 0, slower: 0, 'cannot tell': 0 };
  for (let s = 0; s < runs; s++) n[compare(madeUpChip(m, 100 + s).run(groups).blocks, { stepMs: m.step, contended }).typical.word]++; return n; };

describe('order', () => {
  it('has two of each version in every four, mirrored, by lot, and the same for the same seed', () => {
    const t = turns(40, 3), fours = Array.from({ length: 40 }, (_, g) => t.filter(x => x.group === g).map(x => x.arm).join(''));
    expect(new Set(fours)).toEqual(new Set(['ABBA', 'BAAB'])); expect(turns(40, 3)).toEqual(t); expect(turns(40, 4)).not.toEqual(t);
  });
});
describe('one version against itself', () => {
  // 0.05 by the interval, less by the floor: 400 runs, allowed up to 7 %.
  for (const [name, m] of Object.entries({ quiet: { noise: .03 }, noisy: { noise: .3, blockNoise: .05 }, drifting: { drift: .5, noise: .03 }, 'shared chip': { other: { every: 1700, holds: 900 } } } satisfies Record<string, Machine>))
    it(`is no change on a ${name} machine`, () => { const w = words(m, 400); expect(w.faster + w.slower).toBeLessThanOrEqual(28); });
});
describe('a planted change of 5 %', () => {
  it('is found, with the right sign and size, on a quiet and on a drifting machine', () => {
    for (const m of [{ b: 1.05 }, { b: 1.05, drift: .5 }]) expect(words(m, 40).slower).toBe(40);
    const noisy = words({ b: 1.05, noise: .2 }, 40); expect(noisy.slower).toBeGreaterThan(28); expect(noisy.faster).toBe(0);
    expect(words({ b: 1 / 1.05 }, 40).faster).toBe(40);
    const v = compare(madeUpChip({ b: 1.05 }, 1).run(8).blocks).typical; expect(v.lo!).toBeLessThan(5); expect(v.hi!).toBeGreaterThan(5); expect(v.percent!).toBeCloseTo(5, 0);
  });
  it('is not called where blocks differ by more than that, and the groups it would take are told', () => {
    const w = words({ b: 1.05, blockNoise: .15 }, 100); expect(w['cannot tell']).toBeGreaterThan(75); expect(w.faster).toBeLessThanOrEqual(3);
    expect(compare(madeUpChip({ b: 1.05, blockNoise: .15 }, 5).run(8).blocks).typical.groupsFor5!).toBeGreaterThan(20);
  });
  it('keeps its sign on a shared chip, and the slow frames are never called there', () => {
    const m = { b: 1.05, other: { every: 1700, holds: 700 } }, w = words(m, 100, 8, true); expect(w.faster).toBeLessThanOrEqual(3); expect(w.slower).toBeGreaterThan(50);
    expect(compare(madeUpChip(m, 2).run(8).blocks, { contended: true }).tail.word).toBe('cannot tell');
  });
});
describe('cannot tell', () => {
  const quiet = madeUpChip({ b: 1.5 }, 1).run(8).blocks;
  it('with too few groups, and with groups that were cut short', () => {
    expect(compare(quiet.filter(b => b.group < 4)).typical.word).toBe('cannot tell');
    expect(compare(quiet.filter((_, i) => i % 4 !== 3)).typical).toMatchObject({ word: 'cannot tell', groups: 0, percent: null });
    expect(compare(quiet.map(b => ({ ...b, costs: b.costs.map((c, i) => i % 3 && b.arm === 'B' ? NaN : c) }))).typical.groups).toBe(0);
    expect(compare(quiet.map(b => ({ ...b, costs: b.costs.map((c, i) => i > 15 ? NaN : c) }))).typical.word, 'at rest: neither draws on').toBe('slower');
  });
  it('where the clock is too coarse for the frames', () => expect(compare(madeUpChip({ b: 1.5, frame: .4, step: .1 }, 1).run(8).blocks, { stepMs: .1 }).typical.word).toBe('cannot tell'));
  it('is asked for more certainty when the result is looked at as it grows', () => expect(compare(quiet, { looks: 5 }).typical.level).toBeCloseTo(.99));
});
describe('is the chip shared', () => {
  const state = (m: Machine, e = {}) => contention({ probes: madeUpChip(m, 9).run(6).probes, ...e }).state;
  const history = { bestMs: 1.92 };
  it('says clean, contended, or that it cannot know', () => {
    expect(state({}, { history })).toBe('clean'); expect(state({}, { useBefore: 2 })).toBe('clean'); expect(state({})).toBe('unknown');
    expect(state({ other: { every: 1700, holds: 1500 } })).toBe('contended'); expect(state({ other: { every: 20, holds: 12 } })).toBe('contended');
    expect(state({ load: 2 }, { history })).toBe('contended'); expect(state({ load: 2 })).toBe('unknown');
    expect(state({}, { history, useBefore: 94 })).toBe('contended'); expect(contention({ probes: [] }).state).toBe('unknown');
  });
  it('shows heat as drift, not as company', () => { const c = contention({ probes: madeUpChip({ drift: .15 }, 4).run(20).probes, history }); expect(c.state).toBe('clean'); expect(c.driftPercent!).toBeGreaterThan(3); });
});
