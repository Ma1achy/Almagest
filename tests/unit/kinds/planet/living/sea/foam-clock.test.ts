import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AGES, FoamClock, foamRows, levelsOf, WINDOW_S, type FoamStep, type FoamWant } from '../../../../../../src/kinds/planet/living/sea/foam';
import { waterShares } from '../../../../../../src/kinds/planet/living/air/earth';
import { EYE_WAVELENGTHS_UM } from '../../../../../../src/makers/galaxy/physics/cones';
import { half, whole } from '../../../../../../src/kinds/planet/data';
import { answer, seaCore } from '../../../../../../src/makers/sea/core';
import { sheet, SHEET_SQUARES } from '../../../../../../src/makers/sea/plan';

const want = (seconds: number, more: Partial<FoamWant> = {}): FoamWant => ({ at: [3, 4], high: 12, ahead: [1, 0], seconds, waves: 'a', ...more });
/** Frames until foam is shown, with every step on the way. */
function until(c: FoamClock, w: (frame: number) => FoamWant, most = 60) { const all: FoamStep[] = []; for (let i = 0; i < most; i++) { c.ask(w(i)); const s = c.steps(); all.push(...s); if (c.shown) return { frames: i + 1, all }; } return { frames: Infinity, all }; }

describe('the clock of the foam', () => {
  it('shows foam only when its eleven seconds are whole', () => {
    const c = new FoamClock(), { all, frames } = until(c, () => want(100)); expect(frames).toBe(Math.ceil(AGES.length / 3));
    expect(all[0]!.first).toBe(true); expect(all.slice(1).some(s => s.first)).toBe(false); expect(all.filter(s => s.show)).toHaveLength(1); expect(all.at(-1)!.show).toBe(true); expect(all.at(-1)!.seconds).toBe(100);
    expect(100 - all[0]!.seconds).toBeGreaterThan(WINDOW_S - 0.5); expect(all.reduce((s, x) => s + x.dt, 0)).toBeCloseTo(100 - all[0]!.seconds, 9); expect(all.every(s => s.dt < 0.46)).toBe(true);
    c.ask(want(100)); expect(c.steps()).toEqual([]);       // at rest there is nothing to do
  });
  it('catches up with a clock that runs, and then goes with it', () => {
    const c = new FoamClock(), { all, frames } = until(c, i => want(100 + i / 60)); expect(frames).toBeLessThan(40); for (let i = 1; i < all.length; i++) expect(all[i]!.seconds).toBeGreaterThan(all[i - 1]!.seconds);
    const at = all.at(-1)!.seconds; c.ask(want(at + 0.02)); expect(c.steps()).toEqual([]); c.ask(want(at + 0.06)); const [s] = c.steps(); expect(s).toMatchObject({ first: false, show: true }); expect(s!.dt).toBeCloseTo(0.06, 9);
  });
  it('drops foam at a jump of time or other waves, and never carries it over', () => {
    for (const to of [want(400), want(20), want(100, { waves: 'b' })]) { const c = new FoamClock(); until(c, () => want(100)); c.ask(to); expect(c.shown).toBeNull(); const { all } = until(c, () => to); expect(all[0]!.first).toBe(true); expect(all.at(-1)!.seconds).toBe(to.seconds); }
    const c = new FoamClock(); until(c, () => want(100)); c.ask(null); expect(c.shown).toBeNull(); expect(c.steps()).toEqual([]);
  });
  it('keeps the old pages in sight while the eye moves, and makes the new ones beside them', () => {
    const c = new FoamClock(); until(c, () => want(100)); const old = c.shown!; c.ask(want(100, { at: [3.5, 4] })); expect(c.making).toBe(false);
    c.ask(want(100, { at: [40, 4] })); expect(c.making).toBe(true); expect(c.shown).toBe(old); const s = c.steps(); expect(s.every(x => x.slot !== old.slot && !x.show)).toBe(true); expect(c.shown).toBe(old);
    // Always on the move: new pages come all the same.
    let seen = 0, last = c.shown; for (let i = 0; i < 90; i++) { c.ask(want(100, { at: [40 + 3 * i, 4] })); c.steps(); expect(c.shown).not.toBeNull(); if (c.shown !== last) { seen++; last = c.shown; } } expect(seen).toBeGreaterThan(3);
  });
  it('looks ahead by eighths of a turn, and wider from high up', () => {
    const c = new FoamClock(); until(c, () => want(100)); expect(c.shown!.pages.map(p => p[2])).toEqual([30, 150, 700, 3000]); expect(c.shown!.pages[3]![0]).toBeGreaterThan(1500);
    c.ask(want(100, { ahead: [Math.cos(0.5), Math.sin(0.5)] })); expect(c.making).toBe(false); c.ask(want(100, { ahead: [0, 1] })); expect(c.making).toBe(true);
    const d = new FoamClock(); until(d, () => want(100, { ahead: null, high: 900 })); expect(d.shown!.pages.map(p => p[2])).toEqual([400, 1600, 6400]); expect(d.shown!.pages[2]!.slice(0, 2)).toEqual([0, 0]);
  });
});
it('has the levels of the core for the wind between two of the table', () => {
  const b = readFileSync(new URL('../../../../../../src/makers/sea/worlds/foam-levels.bin', import.meta.url)), l = levelsOf(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), pages = [[0, 0, 30], [1, 2, 150], [0, 0, 700], [0, 0, 3000]] as const;
  const a = foamRows(l, 0.1, 9, [1, 0], 5, pages, 2), m = foamRows(l, 0.1, 9.5, [1, 0], 5, pages, 2), z = foamRows(l, 0.1, 10, [1, 0], 5, pages, 2); expect(a[3]).toBe(2); expect(a[23]).toBe(2); expect(foamRows(l, 0.1, 9, [1, 0], 5, null, 2)[3]).toBe(1);
  for (let i = 24; i < 152; i++) { expect(m[i]).toBeCloseTo((a[i]! + z[i]!) / 2, 5); if ((i - 24) % 32) expect(a[i]!).toBeLessThanOrEqual(a[i - 1]! + 1e-6); }
  expect(a.every(Number.isFinite)).toBe(true); expect(foamRows(l, 0.1, 80, [1, 0], 5, pages, 2).every(Number.isFinite)).toBe(true);
});
it('cuts the lace into squares and finds every cell again', () => {
  const c = seaCore.own(), s = sheet(c); expect(s.squares.length).toBe(7); expect(SHEET_SQUARES).toBe(17); c.lace(); const map = answer(c).subarray(891);
  for (const [x, y] of [[0, 0], [255, 256], [777, 130], [1023, 1023]] as const) {
    const q = 4 * (y >> 8) + (x >> 8), at = 4 * ((q * 256 + (y & 255)) * 256 + (x & 255)), o = s.squares[0]!, u = whole(o[at]!) + whole(o[at + 3]!), i = 3 * (y * 1024 + x);
    expect(Math.abs(u - map[i]!)).toBeLessThan(1e-6); expect(Math.abs(whole(o[at + 1]!) + u * u - map[i + 1]!)).toBeLessThan(2e-6); expect(whole(o[at + 2]!)).toBeCloseTo(map[i + 2]!, 2);
  }
  const mean = (d: Uint16Array, from: number, side: number, wide: number) => { let t = 0; for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) { const at = 4 * (y * wide + x + from); t += whole(d[at]!) + whole(d[at + 3]!); } return t / side ** 2; };
  for (const [from, side] of [[0, 16], [16, 8], [24, 4]] as const) expect(mean(s.squares[6]!, from, side, 256)).toBeCloseTo(0.5, 4);
}, 60000);
it('gives each channel its whole share of the bands of the water', () => {
  for (const s of waterShares({ channels: EYE_WAVELENGTHS_UM.map((um): [number, number][] => [[um, 1]]), z: 0 })) { expect(s).toHaveLength(31); expect(s.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9); expect(s.filter(x => x > 1e-3).length).toBeGreaterThan(8); }
  for (const x of [1, 0.333, -2.5, 6e-6, 0]) expect(whole(half(x))).toBeCloseTo(x, 3);
});
