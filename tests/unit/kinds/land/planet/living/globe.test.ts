import { describe, expect, it } from 'vitest';
import { CLIMATE_SIDE, BIN_SIDE, GLOBE_SIDE, REACH, broad, globe, large, level, readAt } from '../../../../../../src/makers/land/planet-sites/living/globe';
import { WORLDS, fromBody, molar, wet, type Planet } from '../../../../../../src/makers/land/planet-sites/living/record';
import { hold, globeOf, livingSheet } from '../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { keyOf } from '../../../../../../src/makers/land/planet-sites/living/globe';
import { livingMatter, type LivingMatter } from '../../../../../../src/makers/land/planet-sites/living/ground/soils';
import { world } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { makePage } from '../../../../../../src/kinds/land/planet/land/page/index';
import { landOf } from '../../../../../../src/makers/land/planet-sites/living/record';
import type { Vector3 } from '../../../../../../src/core/physics/light/sunlight';

const R = 6.2e6, P: Planet = WORLDS.wet, g = globeOf(P, R);
const spread = (n: number): Vector3[] => Array.from({ length: n }, (_, i) => { const z = 1 - (2 * i + 1) / n, a = 2.399963 * i, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; });

describe('the slow map', () => {
  it('is the same for the same record, and another for another seed', () => {
    const a = globe(P, R), b = globe({ ...P, seed: 12 }, R);
    expect(a.rivers).toEqual(g.rivers); expect(a.rain).toEqual(g.rain);
    expect(b.rain).not.toEqual(g.rain);
  });
  it('has the wanted share of sea', () => {
    const at = spread(4000), sea = at.filter(d => broad(large(P, d), g.shore, P) < 0).length / at.length;
    expect(sea).toBeGreaterThan(P.water - 0.04); expect(sea).toBeLessThan(P.water + 0.04);
  });
  it('is warmest at the equator, driest at the edge of the cells, and every number is one', () => {
    expect(level(P, 0)).toBeGreaterThan(level(P, 0.9) + 20);
    const rain = (lat: number) => { let s = 0; for (let k = 0; k < 90; k++) for (const q of [1, -1]) { const a = k * Math.PI / 45, l = q * lat * Math.PI / 180; s += readAt(g.rain, CLIMATE_SIDE, [Math.cos(l) * Math.cos(a), Math.cos(l) * Math.sin(a), Math.sin(l)]) / 180; } return s; };
    expect(rain(2)).toBeGreaterThan(1.4 * rain(27));
    for (const t of [g.warmth, g.rain, g.heaps, g.decks, g.high, g.east, g.north, g.rivers, g.lakes]) expect(t.every(Number.isFinite)).toBe(true);
  });
  it('lets every river run down, and grow on its way', () => {
    expect(g.rivers.length / REACH).toBeGreaterThan(1000);
    for (let o = 0; o < g.rivers.length; o += REACH) { expect(g.rivers[o + 7]!).toBeLessThanOrEqual(g.rivers[o + 6]!); expect(g.rivers[o + 9]!).toBeGreaterThanOrEqual(g.rivers[o + 8]! * 0.999); }
    expect(g.start.length).toBe(6 * BIN_SIDE * BIN_SIDE + 1); expect(GLOBE_SIDE).toBeGreaterThan(CLIMATE_SIDE);
  });
  it('makes nothing wet of a dry record', () => {
    expect(wet(WORLDS.dry)).toBe(false); expect(landOf(WORLDS.dry)!.planet).toBeUndefined(); expect(landOf(WORLDS.giant)).toBeUndefined();
  });
});

describe('wet ground', () => {
  const w = world(landOf(P)!, R);
  it('is one surface over the edges of its pages', () => {
    const l = 9, i = 200, j = 311, a = makePage(w, 2, l, i, j), b = makePage(w, 2, l, i + 1, j);
    for (let y = 0; y < 65; y += 8) { const p = 2 * ((y + 1) * 68 + 65), q = 2 * ((y + 1) * 68 + 1); expect(a.height[p]! + a.midM).toBeCloseTo(b.height[q]! + b.midM, 1); }
  });
  it('puts no leaves under rivers, no sand on peaks, and its shares add up to one', () => {
    const s = livingSheet(w.living!, 0, 7, 3000, 3000, 24, 24), o: LivingMatter = { share: new Float64Array(8), loose: 0, cover: [0, 0, 0, 0] };
    for (let i = 0; i < 24 * 24; i++) { livingMatter(w.living!, [1, 0, 0], s, i, [0, 0, 0.1], 100, o); expect(o.share.reduce((a, b) => a + b)).toBeCloseTo(1, 9); expect(Math.min(...o.share)).toBeGreaterThanOrEqual(0); expect(o.wet!).toBeLessThanOrEqual(1); }
  });
  it('keeps two maps and no more', () => { hold(keyOf({ ...P, seed: 90 }, R), g); hold(keyOf({ ...P, seed: 91 }, R), g); hold(keyOf(P, R), g); expect(globeOf(P, R)).toBe(g); });
});

describe('the record', () => {
  it('weighs its air rightly', () => { expect(molar({ o2: 0.21 })).toBeCloseTo(0.02885, 4); expect(molar({ co2: 1 })).toBeCloseTo(0.04401, 5); });
  it('is read from a body of a star system by its fields', () => {
    const p = fromBody({ make: 'sea', mass: 5.97e24, radius: 6.37e6, warmth: 288, air: 1e5, day: 86164, tilt: 0.4 }, 3, 4.5);
    expect(p.gravity).toBeCloseTo(9.82, 1); expect(wet(p)).toBe(true);
    expect(fromBody({ make: 'giant', mass: 1.9e27, radius: 7e7, warmth: 120, air: 0, day: 36000, tilt: 0 }, 3, 4.5).giant).toBe(true);
  });
});
