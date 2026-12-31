import { linearRgb } from '../../../../../src/core/physics/light/colour/crossing';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LAM, sumsOf, type Sums } from '../../../../../src/engine/simulate/light/visible-bands';
import { pastIce } from '../../../../../src/kinds/cosmos/ring/bands';
import { ringsOf } from '../../../../../src/kinds/cosmos/ring/record';
import { dustLaw, eclipse, HOURS, planetShine, RADII, stones, stoneScale } from '../../../../../src/kinds/cosmos/ring/shade';
import { slabs } from '../../../../../src/kinds/cosmos/ring/slab';
import { laplaceTilt, reflects, SATURN, streamLife, TILT_ROWS, TILTED, tiltRows, WARM } from '../../../../../src/kinds/cosmos/ring/tilted';
import { neptune, rock, saturn, uranus, wide, young, type Rings } from '../../../../../src/kinds/cosmos/ring/systems';
import { common, COMMON, look, LOOK, ready, rung, rungOf } from '../../../../../src/kinds/cosmos/ring/table';
import { atOnce } from '../../../../../src/makers/cosmos/galaxy/slices';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';
import XYZ from '../../../../giants/xyz.json';
import { makeSystem } from '../../../../../src/universe/systems/make';
import { causalRingsOf } from '../../../../../src/universe/births/satellites/rings';
import type { Body } from '../../../../../src/universe/systems/record';

interface Old { r0: number; dr: number; n: number; sum: number[]; i: number[]; tau: number[]; dust: number[]; w: number[][]; wake: number[] | null }
const old = JSON.parse(readFileSync(new URL('../../../../giants/old.json', import.meta.url), 'utf8')) as { sheets: Record<string, Old>; look: { mu0: number; mus: number[]; look: number[][][][]; T0: number[]; ps: number[][] } };
const OLD = (JSON.parse(readFileSync(new URL('../../../../giants/old.json', import.meta.url), 'utf8')) as { tilted: { tilt: number[][]; life: number[][]; rows: Record<string, number[][][]> } }).tilted;
const sums: Sums = { channels: XYZ, bright: XYZ[1]!, white: XYZ.map(r => r.reduce((a, b) => a + b, 0)) }, all = (a: Float64Array) => a.reduce((x, y) => x + y, 0), S = saturn();

describe('rings', () => {
  it.each(Object.entries({ saturn: () => S, uranus, neptune, rock, young, wide } as Record<string, () => Rings>))('of %s have the old depth, stones and dust at every radius', (name, make) => {
    make().sheets.forEach((q, k) => {
      const o = old.sheets[`${name}${k}`]!; expect(q.r0).toBeCloseTo(o.r0, 8); expect(q.dr / o.dr).toBeCloseTo(1, 7); expect(q.tau.length).toBe(o.n);
      expect(all(q.tau) / o.sum[0]!).toBeCloseTo(1, 7); expect(all(q.w) / o.sum[1]!).toBeCloseTo(1, 7);
      o.i.forEach((i, j) => { expect(Math.abs(q.tau[i]! - o.tau[j]!)).toBeLessThan(1e-7 * o.tau[j]! + 1e-14); expect(q.dust[i]).toBeCloseTo(o.dust[j]!, 8); [0, 3, 7].forEach((l, m) => expect(q.w[i * 8 + l]).toBeCloseTo(o.w[j]![m]!, 8)); if (o.wake) expect(q.wake![i]).toBeCloseTo(o.wake[j]!, 8); });
    });
  });
  it('show the old light on both faces, and pass the old share of it', () => {
    const r = ready(S.sheets[0]!, sums, 8192), layers = atOnce(slabs(old.look.mu0)), c = common(r, [old.look.mu0]);
    for (const face of [0, 1] as const) old.look.mus.forEach((mu, m) => { const t = look(r, sums, layers, old.look.mu0, mu, face); old.look.look[face]![m]!.forEach((v, k) => v.forEach((x, n) => expect(Math.abs(t[(1000 + 630 * k) * LOOK + n]! - x)).toBeLessThan(2e-6))); });
    old.look.T0.forEach((x, k) => { const at = (1000 + 630 * k) * COMMON; expect(c[at + 4]).toBeCloseTo(x, 5); for (let n = 0; n < 3; n++) expect(c[at + n]).toBeCloseTo(old.look.ps[k]![n]!, 5); });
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
    const e = atOnce(planetShine((m: number) => [Math.max(m, 0), 0, 0] as Vector3, .4, 1.1, 1.3, 2.2)), at = (face: number, i: number, h: number) => e[4 * ((face * RADII + i) * HOURS + h)]!;
    expect(at(0, 2, 0)).toBeGreaterThan(at(1, 2, 0)); expect(at(0, 2, 0)).toBeGreaterThan(at(0, 2, HOURS - 1)); expect(at(0, 2, 0)).toBeGreaterThan(at(0, 9, 0));
  });
  it('of any record have its edges, its depth and their own ringlets', () => {
    const R = 5e7, mk = (seed: number, depth = 1) => ringsOf({ inner: 1.3 * R, outer: 2.1 * R, depth, ice: .9, seed }, R).sheets[0]!, a = mk(3), b = mk(4), mean = all(a.tau) / a.tau.length;
    expect(a.r0).toBeCloseTo(1.3, 9); expect(a.r0 + a.dr * (a.tau.length - 1)).toBeCloseTo(2.1, 9); expect(mean).toBeGreaterThan(.4); expect(mean).toBeLessThan(2.5); expect(a.tau[0]!).toBeLessThan(.02); expect(a.tau[4000]).not.toBe(b.tau[4000]);
    expect(ringsOf({ inner: 1, outer: 2, depth: 1, ice: 1, seed: 1, like: 'uranus' }, R).name).toBe('uranus');
  });
  it('puts a causal gap at the moon resonance radius in the optical profile', () => {
    const system = makeSystem({ seed: 17, mass: 1, age: 4.6, metals: 0.05 });
    const planet = system.bodies.find(b => b.id === 'A3')!, ring = planet.ring!;
    const middleM = (ring.inner + ring.outer) / 2;
    const moon: Body = {
      ...planet, id: 'A3-test', about: planet.id, kind: 'moon', make: 'ice', ring: undefined,
      mass: 1e-6 * planet.mass, orbit: { a: middleM * 2 ** (2 / 3), e: 0, inc: 0, peri: 0, node: 0, phase: 0 },
    };
    const derived = causalRingsOf({ ...system, bodies: [...system.bodies, moon] }, 0n, 4600).find(r => r.hostBodyId === planet.id)!;
    const gap = derived.features.find(feature => feature.moonId === moon.id && feature.kind === 'gap' && feature.resonance === '2:1')!;
    const unbroken = ringsOf(ring, planet.radius, { ...derived, features: [] }).sheets[0]!;
    const gapped = ringsOf(ring, planet.radius, { ...derived, features: [gap] }).sheets[0]!;
    const at = Math.round((middleM / planet.radius - gapped.r0) / gapped.dr);
    expect(gapped.tau[at]! / unbroken.tau[at]!).toBeCloseTo(1 - gap.amplitude, 2);
    expect(gapped.tau[1200]).toBe(unbroken.tau[1200]);
  });
});
describe('their bands and rungs', () => {
  it('invert their own rung scale', () => {
    for (const mu of [.004, .05, .7, 1]) expect(rung(rungOf(mu))).toBeCloseTo(mu, 9);
  });
  it('sum to white in every band of the visible, and to less where ice is dark', () => {
    const b = (um: number) => sumsOf({ channels: [[[um, 1]], [[um, 1]], [[um, 1]]], z: 0 }, 5772, pastIce).white[0]!; for (const l of LAM) expect(b(l)).toBeCloseTo(1, 9); expect(b(.5)).toBeCloseTo(1, 9); expect(b(3)).toBeLessThan(.1);
  });
});
describe('tilted rings', () => {
  it('takes the stellar plane when there is no planetary quadrupole, even when the planes coincide', () => {
    expect(laplaceTilt({ ...WARM, j2: 0, tilt: 0 }, 2)).toBe(0);
    expect(laplaceTilt({ ...WARM, j2: 0 }, 2)).toBeCloseTo(WARM.tilt, 10);
  });
  it('lie where the pull of planet and star lets them, as the old laws have it', () => { OLD.tilt.forEach(([a, i]) => expect(laplaceTilt(WARM, a!) / i!).toBeCloseTo(1, 4)); OLD.life.forEach(([a, tau, angle, half, t, v]) => { const [T, V] = streamLife(SATURN, a!, tau!, angle, half); expect(T / t!).toBeCloseTo(1, 4); expect(V / v!).toBeCloseTo(1, 4); }); });
  it('have the old rows: axis, depth, dust, oval and bunches', () => {
    for (const [name, rows] of Object.entries(OLD.rows)) TILTED[name as 'two-ways'].forEach((r, k) => { const t = tiltRows(name === 'retro-warped' ? WARM : SATURN, r, sums); expect(t).toHaveLength(12 * TILT_ROWS); rows[k]!.forEach((o, j) => { const i = 12 * 57 * j; for (const c of [0, 1, 2, 3, 7, 8, 9, 10, 11]) expect(Math.abs(t[i + c]! - o[c]!), `${name} ${k} ${j} ${c}`).toBeLessThan(2e-6 + 4e-5 * Math.abs(o[c]!)); reflects(linearRgb(o[4]!, o[5]!, o[6]!), sums).forEach((x, c) => expect(t[i + 4 + c]).toBeCloseTo(x, 6)); }); });
  });
  it('show white as white', () => reflects(linearRgb(1, 1, 1), sums).forEach((x, c) => expect(x / sums.white[c]!).toBeCloseTo(1, 3)));
});
