import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { boil, FLARES, flaresAt, granule, HEATS, heatRow, SPOTS, spotLight, spotsAt, spotted, STAR_ROWS, StarLayer, starRows, STARS, type StarLook } from '../../src/photometric/body/star';
import { twoSuns } from '../../src/photometric/body/scene';
import { placed, systemFrame } from '../../src/photometric/body/system';
import { sceneFrame } from '../../src/photometric/scene/frames';
import { makeSystem } from '../../src/universe/systems/make';
import { steps } from '../../src/universe/clock';

const DAY = 86400, HOUR = 3600, look = (more: Partial<StarLook> = {}): StarLook => ({ seed: 7, gravity: 274, day: 25 * DAY, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1], ...more });
const bands = { channels: [[[.62, 1]], [[.54, 1]], [[.45, 1]]] as [number, number][][], z: 0 }, view = (v: readonly number[]) => [v[0]!, v[1]!, v[2]!] as [number, number, number];
const area = (s: { radius: number }[]) => s.reduce((a, p) => a + (1 - Math.cos(p.radius)) / 2, 0);

describe('what covers a star', () => {
  it('follows from its heat, pull and turning', () => {
    expect(granule(5772, 274, 6.957e8)).toBeCloseTo(1.34 / 695.7, 6);
    expect(granule(3900, .025, 120 * 6.957e8)).toBeGreaterThan(.05);
    expect(boil(5772)).toBeCloseTo(.15, 6); expect(boil(10000)).toBe(0);
    const sun = spotted(5772, 25 * DAY); expect(sun).toBeGreaterThan(5e-4); expect(sun).toBeLessThan(3e-3);
    expect(spotted(3200, DAY)).toBeCloseTo(.3, 6); expect(spotted(9000, DAY)).toBe(0);
    for (const T of [2600, 3200, 4500, 5772]) { const [u, p] = spotLight(T); expect(u).toBeGreaterThan(0); expect(u).toBeLessThan(p); expect(p).toBeLessThan(1); }
  });
  it('is the same at a moment however one comes there, and changes without a jump', () => {
    const l = look({ day: 1.4 * DAY }), t = steps(1000 * HOUR);
    expect(spotsAt(l, 5300, t)).toEqual(spotsAt(l, 5300, t));
    let last = area(spotsAt(l, 5300, t)), most = 0;
    for (let h = 1; h < 400; h++) { const a = area(spotsAt(l, 5300, t + steps(h * HOUR))); most = Math.max(most, Math.abs(a - last)); last = a; }
    expect(most).toBeLessThan(.02);
  });
  it('covers about the share its law says, over many moments', () => {
    const l = look({ day: 3 * DAY }), want = spotted(5300, 3 * DAY); let sum = 0; const n = 200;
    for (let i = 0; i < n; i++) sum += area(spotsAt(l, 5300, steps(i * 40 * DAY)));
    expect(sum / n / want).toBeGreaterThan(.5); expect(sum / n / want).toBeLessThan(2);
  });
  it('flares often on a young red dwarf and hardly ever on the Sun', () => {
    const count = (l: StarLook, T: number) => { let k = 0; for (let i = 0; i < 1500; i++) { const t = steps(i * 1800); k += Number(flaresAt(l, T, spotsAt(l, T, t), t).length > 0); } return k; };
    expect(count(look({ day: DAY }), 3200)).toBeGreaterThan(20 * Math.max(count(look(), 5772), 1));
  });
  it('gives the shader whole rows: numbers only, unit directions, a surface at its own heat unchanged', () => {
    const r = starRows({ id: 'a', position: [0, 0, 0], radiusM: 6.957e8, temperatureK: 5300 }, look({ day: DAY }), 3, view, bands, steps(1e6));
    expect(r.length).toBe(STAR_ROWS * 4); expect(r.every(Number.isFinite)).toBe(true); expect(r[3]).toBe(3); expect(r[7]).toBeLessThanOrEqual(SPOTS);
    for (let i = 0; i < r[7]!; i++) expect(Math.hypot(r[24 + 4 * i]!, r[25 + 4 * i]!, r[26 + 4 * i]!)).toBeCloseTo(1, 5);
    const x = -Math.log(1 / 3) / Math.log(12) * (HEATS - 1), i = Math.floor(x), a = heatRow(5300, bands, i), b = heatRow(5300, bands, i + 1);
    for (let c = 0; c < 3; c++) expect(Math.exp(a[c]! + (b[c]! - a[c]!) * (x - i))).toBeCloseTo(1, 2);
  });
  it('agrees with the shader on how many of each there are', () => {
    const w = readFileSync('src/shaders/photometric/body/star.wgsl', 'utf8');
    for (const [n, v] of [['STARS', STARS], ['STAR_SPOTS', SPOTS], ['STAR_FLARES', FLARES], ['STAR_HEATS', HEATS]] as const) expect(w).toContain(`const ${n} = ${v}u;`);
    expect(STARS * STAR_ROWS * 16).toBeLessThan(65536);
  });
  it('is asked for by the stars of a system from a seed, and not by the old two suns', () => {
    expect(StarLayer.wanted(twoSuns())).toBe(false);
    const s = makeSystem({ seed: 5, mass: 1, age: 4.6, metals: 0 }), scene = placed(s, systemFrame(s, sceneFrame(3), [1, 2, .1]), 0n, null);
    expect(StarLayer.wanted(scene)).toBe(true); expect(scene.spheres.filter(x => x.star).every(x => x.albedo === undefined)).toBe(true);
  });
});
