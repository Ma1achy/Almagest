/** Rings hold the numbers of the old maker (cloud/ringed-giants, ringmodel.py, slab.py, scene.py), written down in tests/giants/old.json. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bodyTraceCode } from '../../../src/photometric/body/pass';
import { ACROSS, heights, ringPart, ROOM, RUNGS_HELD, rungsFor, SHEETS } from '../../../src/photometric/body/ring';
import { sumsOf, pastIce } from '../../../src/photometric/body/rings/bands';
import { ringsOf } from '../../../src/photometric/body/rings/record';
import { dustLaw, eclipse, EDGE, HOURS, planetShine, RADII, stones, stoneScale } from '../../../src/photometric/body/rings/shade';
import { slabs } from '../../../src/photometric/body/rings/slab';
import { LAM, neptune, rock, saturn, uranus, young, type Rings } from '../../../src/photometric/body/rings/systems';
import { common, COMMON, look, LOOK, ready, rung, RUNGS, rungOf, type Sums } from '../../../src/photometric/body/rings/table';
import { LAYER_TEXELS } from '../../../src/photometric/body/tables';
import { atOnce } from '../../../src/photometric/slices';
import type { V3 } from '../../../src/photometric/body/light';
import XYZ from '../../giants/xyz.json';

interface Old { r0: number; dr: number; n: number; sum: number[]; i: number[]; tau: number[]; dust: number[]; w: number[][]; wake: number[] | null }
const old = JSON.parse(readFileSync(new URL('../../giants/old.json', import.meta.url), 'utf8')) as { sheets: Record<string, Old>; look: { mu0: number; mus: number[]; look: number[][][][]; T0: number[]; ps: number[][] } };
const sums: Sums = { channels: XYZ, bright: XYZ[1]!, white: XYZ.map(r => r.reduce((a, b) => a + b, 0)) }, all = (a: Float64Array) => a.reduce((x, y) => x + y, 0), S = saturn();

describe('rings', () => {
  it.each(Object.entries({ saturn: () => S, uranus, neptune, rock, young } as Record<string, () => Rings>))('of %s have the old depth, stones and dust at every radius', (name, make) => {
    make().sheets.forEach((q, k) => {
      const o = old.sheets[`${name}${k}`]!; expect(q.r0).toBeCloseTo(o.r0, 8); expect(q.dr / o.dr).toBeCloseTo(1, 7); expect(q.tau.length).toBe(o.n);
      expect(all(q.tau) / o.sum[0]!).toBeCloseTo(1, 8); expect(all(q.w) / o.sum[1]!).toBeCloseTo(1, 8);
      o.i.forEach((i, j) => { expect(Math.abs(q.tau[i]! - o.tau[j]!)).toBeLessThan(1e-7 * o.tau[j]! + 1e-14); expect(q.dust[i]).toBeCloseTo(o.dust[j]!, 8); [0, 3, 7].forEach((l, m) => expect(q.w[i * 8 + l]).toBeCloseTo(o.w[j]![m]!, 8)); if (o.wake) expect(q.wake![i]).toBeCloseTo(o.wake[j]!, 8); });
    });
  });
  it('show the old light on both faces, and pass the old share of it', () => {
    const r = ready(S.sheets[0]!, sums, 8192), layers = atOnce(slabs(old.look.mu0)), c = common(r, [old.look.mu0]);
    for (const face of [0, 1] as const) old.look.mus.forEach((mu, m) => { const t = look(r, sums, layers, old.look.mu0, mu, face); old.look.look[face]![m]!.forEach((v, k) => v.forEach((x, n) => expect(Math.abs(t[(1000 + 630 * k) * LOOK + n]! - x)).toBeLessThan(2e-6))); });
    old.look.T0.forEach((x, k) => { const at = (1000 + 630 * k) * COMMON; expect(c[at + 4]).toBeCloseTo(x, 5); for (let n = 0; n < 3; n++) expect(c[at + n]).toBeCloseTo(old.look.ps[k]![n]!, 5); });
    // The row of halves is the mean of what passes and shines, not of the depth.
    expect(c[(8192 + 700) * COMMON + 4]).toBeCloseTo((c[1400 * COMMON + 4]! + c[1401 * COMMON + 4]!) / 2, 6);
  });
  it('keep all light: laws of stones and of dust have a mean of one', () => {
    const scale = stoneScale(3.09), mean = (f: (c: number) => number) => { let s = 0; for (let i = 0; i < 20000; i++) { const a = (i + .5) / 20000 * Math.PI; s += f(Math.cos(a)) * Math.sin(a) * Math.PI / 20000 / 2; } return s; };
    expect(mean(c => stones(c, { ...S, surge: 0 }, scale))).toBeLessThan(1.05); expect(Math.abs(mean(dustLaw) - 1)).toBeLessThan(.02);
  });
  it('lie in a shadow with an edge as soft as the air and the star make it', () => {
    const f = (y: number, d: number) => eclipse([-d, 1 + y, 0], [1, 0, 0], 1, 5e-4, 1e-3); expect(f(0, -2)).toBe(1); expect(f(.08, 2)).toBeGreaterThan(.97); expect(f(-.2, 2)).toBeLessThan(1e-3);
    let was = 0; for (let y = -.03; y < .03; y += 3e-4) { const v = f(y, 2); expect(v).toBeGreaterThanOrEqual(was - 1e-9); expect(v - was).toBeLessThan(.06); was = v; }
    expect(eclipse([-4000, 0, 0], [1, 0, 0], 1, 1e-3, 1e-3)).toBeGreaterThan(.9);
  });
  it('take light from the planet: most at noon, on the side the star lights', () => {
    const e = atOnce(planetShine((m: number) => [Math.max(m, 0), 0, 0] as V3, .4, 1.1, 1.3, 2.2)), at = (face: number, i: number, h: number) => e[4 * ((face * RADII + i) * HOURS + h)]!;
    expect(at(0, 2, 0)).toBeGreaterThan(at(1, 2, 0)); expect(at(0, 2, 0)).toBeGreaterThan(at(0, 2, HOURS - 1)); expect(at(0, 2, 0)).toBeGreaterThan(at(0, 9, 0));
  });
  it('of any record have its edges, its depth and their own ringlets', () => {
    const R = 5e7, mk = (seed: number, depth = 1) => ringsOf({ inner: 1.3 * R, outer: 2.1 * R, depth, ice: .9, seed }, R).sheets[0]!, a = mk(3), b = mk(4), mean = all(a.tau) / a.tau.length;
    expect(a.r0).toBeCloseTo(1.3, 9); expect(a.r0 + a.dr * (a.tau.length - 1)).toBeCloseTo(2.1, 9); expect(mean).toBeGreaterThan(.4); expect(mean).toBeLessThan(2.5); expect(a.tau[0]!).toBeLessThan(.02); expect(a.tau[4000]).not.toBe(b.tau[4000]);
    expect(ringsOf({ inner: 1, outer: 2, depth: 1, ice: 1, seed: 1, like: 'uranus' }, R).name).toBe('uranus');
  });
});
describe('their rows in the tables of the trace', () => {
  it('lie one after another and are read where they lie', () => {
    const code = bodyTraceCode([ringPart]); ROOM.forEach((r, i) => { expect(r.looks[1] + RUNGS_HELD[1] * r.each).toBe(r.end); expect(r.each * LAYER_TEXELS).toBeGreaterThanOrEqual(4 * ACROSS[i]!); if (i) expect(r.own).toBe(ROOM[i - 1]!.end); });
    expect(ringPart.tables).toBe(ROOM[SHEETS - 1]!.end); expect(ringPart.tables!).toBeLessThanOrEqual(256 - 33);
    expect(code).toContain(`RING_RUNGS = ${RUNGS - 1}.0`); expect(code).toContain(`RING_LOW = ${rung(0)}`); expect(code).toContain(`/ 100.0 * ${EDGE - 1}.0`); expect(code).toContain(`* ${HOURS - 1 - .001}`); expect(code).toContain(`select(${RADII * HOURS}u, 0u, north)`);
    expect(code).toContain(`array<Ring, ${SHEETS}>`);
  });
  it('hold the rungs that the picture needs, and change them no sooner', () => {
    const near = rungsFor(.2, .28, 6); expect(rung(near.rung)).toBeLessThanOrEqual(.2); expect(rung(near.rung + 5 * near.each)).toBeGreaterThanOrEqual(.28); expect(near.each).toBe(1);
    expect(rungsFor(.21, .29, 6, near)).toBe(near); const wide = rungsFor(.004, 1, 6); expect(wide.rung).toBe(0); expect(wide.rung + 5 * wide.each).toBeGreaterThanOrEqual(RUNGS - 1);
    for (const mu of [.004, .05, .7, 1]) expect(rung(rungOf(mu))).toBeCloseTo(mu, 9);
    const f = { width: 1600, height: 1000, focal: 4400 }, [low, high] = heights(f, [0, Math.cos(.35), -Math.sin(.35)] as unknown as V3); expect(low).toBeLessThan(Math.sin(.35)); expect(high).toBeGreaterThan(Math.sin(.35)); expect(heights(f, [0, 1, 0])[0]).toBe(.004);
  });
  it('sum to white in every band of the visible, and to less where ice is dark', () => {
    const b = (um: number) => sumsOf({ channels: [[[um, 1]], [[um, 1]], [[um, 1]]], z: 0 }, 5772, pastIce).white[0]!; for (const l of LAM) expect(b(l)).toBeCloseTo(1, 9); expect(b(.5)).toBeCloseTo(1, 9); expect(b(3)).toBeLessThan(.1);
  });
});
