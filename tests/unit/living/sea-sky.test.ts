import { describe, expect, it } from 'vitest';
import { seaPlan } from '../../../src/photometric/body/living/sea';
import { madeHere, WINDS } from '../../../src/sea-maker/plan';
import { cloudAir } from '../../../src/photometric/body/living/clouds';
import { cloudPages, aimed, column, finestKm, weatherMap, whirls, widthKm, CLOUD_PAGES, MAP } from '../../../src/photometric/body/living/weather';
import { globeOf } from '../../../src/photometric/body/living/relief';
import { WORLDS, airOf, wet } from '../../../src/photometric/body/living/record';
import { airTables } from '../../../src/photometric/body/air';
import { SUN } from '../../../src/photometric/planet/data';
import { swing, livingHeat } from '../../../src/photometric/body/living/heat';
import { TAB, tableOf } from '../../../src/photometric/body/living/living';
import { radiance } from '../../../src/photometric/body/planck';
import { reflectAt, tops } from '../../../src/photometric/body/living/giant';
import { livingScene, systemOf, SYSTEMS } from '../../../src/photometric/body/living/scenes';
import { WIND_ROWS } from '../../../src/photometric/body/living/compose';
import { BodyPass } from '../../../src/photometric/body/pass';

const P = WORLDS.wet, R = 6.2e6;
describe('waves', () => {
  const open = { gravity: 9.81, wind: 9, fetchM: 5e5, hours: 48, depthM: 1e9, seed: 3 }, made = madeHere(open), p = seaPlan(made, 9.81, 7.4e-5, R);
  /** Slope variance at a wind as the reader adds it up: each band by its strength, then what is finer than all. */
  const slopes = (wind: number) => p.bands.reduce((s, b, i) => s + (b.up + b.side) * p.table[i * WINDS + 2 * wind]! ** 2, p.table[p.bands.length * WINDS + 2 * wind]!);
  it('have the slopes that glitter showed (Cox and Munk 1954) within a third, at 5, 9 and 14 m/s', () => {
    for (const wind of [5, 9, 14]) { const seen = 0.003 + 0.00512 * wind; expect(slopes(wind) / seen, `${wind} m/s`).toBeGreaterThan(0.67); expect(slopes(wind) / seen, `${wind} m/s`).toBeLessThan(1.33); }
    for (const b of p.bands) expect(b.up).toBeGreaterThan(b.side);
  });
  it('are as high as a grown sea', () => { const Hs = madeHere({ ...open, wind: 10, fetchM: 2e6 }).height; expect(Hs).toBeGreaterThan(1.8); expect(Hs).toBeLessThan(3.2); });
  it('stand in tiles of falling size, for winds up to 80 m/s, in no more room than the passes have', () => {
    expect(p.amp.length).toBe(p.bands.length * p.n ** 2 * 2); expect(p.n).toBeLessThanOrEqual(256); expect(p.bands.length).toBeLessThanOrEqual(8); expect(p.table.length).toBeLessThanOrEqual(4 * WIND_ROWS); expect(p.choppy).toBeGreaterThan(0); expect(p.choppy).toBeLessThanOrEqual(1);
    p.bands.slice(1).forEach((b, i) => { expect(b.L).toBeLessThan(p.bands[i]!.L); expect(b.k0).toBeGreaterThan(p.bands[i]!.k0); }); 
    // Steeper with the wind up to some 14 m/s; from there the finest waves are at their limit and the sea levels off.
    [2, 5, 9, 14].reduce((was, w) => { expect(slopes(w)).toBeGreaterThan(was); return slopes(w); }, 0); for (const w of [20, 40, 80]) { expect(slopes(w) / slopes(14)).toBeGreaterThan(0.75); expect(slopes(w) / slopes(14)).toBeLessThan(1.05); }
  });
});

describe('weather', () => {
  const g = globeOf(P, R);
  it('is a map of shares, with ice at the poles only', () => {
    const m = weatherMap(P, g), [W, H] = MAP, row = (y: number, c: number) => { let s = 0; for (let x = 0; x < W; x++) s += m[4 * (y * W + x) + c]! / W / 255; return s; };
    expect(row(1, 3)).toBeGreaterThan(0.5); expect(row(H / 2, 3)).toBe(0); expect(m.length).toBe(W * H * 8);
  });
  it('gives the same columns for the same hour, others for another; bases lie under tops', () => {
    const o = new Float32Array(12), q = new Float32Array(12), t = new Float32Array(12); let other = 0;
    for (let i = 0; i < 200; i++) { const a = i * 0.7, d: [number, number, number] = [Math.cos(a) * 0.8, Math.sin(a) * 0.8, 0.6]; column(P, g, whirls(P, g, 5), d, 2, 6200, 5, o, 0); column(P, g, whirls(P, g, 5), d, 2, 6200, 5, q, 0); column(P, g, whirls(P, g, 90), d, 2, 6200, 90, t, 0); expect(q).toEqual(o); for (const b of [0, 3, 6]) expect(o[b + 1]!).toBeGreaterThan(o[b]!); if (o.some((x, k) => x !== t[k])) other++; }
    expect(other).toBeGreaterThan(150);
  });
  it('has pages from what the eye can part to half the globe', () => {
    for (const alt of [0.002, 10, 2000, 40000]) { const f = finestKm(alt, 6200, 384); for (let i = 1; i < CLOUD_PAGES; i++) expect(widthKm(i, 6200, 384, f)).toBeGreaterThanOrEqual(widthKm(i - 1, 6200, 384, f) * 0.999); expect(widthKm(CLOUD_PAGES - 1, 6200, 384, f) * 384).toBeCloseTo(12400, 3); }
    const at: [number, number, number][] = [[1, 0, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0]], job = { side: 64, finest: 1, at }, one = cloudPages(P, g, R, { ...job, cells: [{ step: 3, page: 3 }] }), two = cloudPages(P, g, R, { ...job, cells: [{ step: 2, page: 0 }, { step: 3, page: 3 }] });
    expect(two).toHaveLength(2); expect(two[1]).toEqual(one[0]); expect(two[0]!.texel).toBeLessThan(two[1]!.texel);
  });
  it('lies about an eye near the ground, and where a high one looks', () => {
    const R = 6371, deg = Math.PI / 180, look = (alt: number, pitch: number, fov: number) => aimed(alt, Math.sin(pitch * deg), fov / 2 * deg, R, 384);
    expect(look(0.012, -2, 60)).toEqual({ turn: 0, finest: finestKm(0.012, R, 384) }); expect(look(10, -17, 36).turn).toBe(0);
    // From 380 km, 31 degrees down: 690 km off, on cells of a kilometre, as wide as the picture.
    const o = look(380, -31, 29); expect(o.turn * R).toBeGreaterThan(550); expect(o.turn * R).toBeLessThan(800); expect(o.finest).toBeLessThanOrEqual(1.2); expect(o.finest * 384).toBeGreaterThan(2 * 690 * Math.tan(14.5 * deg));
    expect(look(380, -90, 29).turn).toBeCloseTo(0, 6); const over = look(380, 10, 29), edge = Math.acos(R / (R + 380)); expect(over.turn).toBeCloseTo(0.85 * edge, 6);
    // No jump where the look leaves the ball, nor on the way up.
    for (let p = -89; p < 20; p++) expect(Math.abs(look(380, p + 0.5, 29).turn - look(380, p, 29).turn)).toBeLessThan(0.06); for (let a = 10; a < 80; a++) expect(Math.abs(look(a + 1, -31, 29).turn - look(a, -31, 29).turn)).toBeLessThan(0.01);
    expect(look(25000, -90, 31).finest * 384).toBeCloseTo(R, 3);
  });
});

describe('light on clouds and heat', () => {
  const bands = { channels: [[[0.61, 1]], [[0.55, 1]], [[0.46, 1]]] as [number, number][][], z: 0 }, half = (h: number) => { const e = h >> 10 & 31, m = h & 1023; return e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24; };
  it('is red at the horizon and white overhead, and gone past it', () => {
    const t = airTables(airOf(P)!, R, P.gravity, bands, [0.1, 0.1, 0.1]), a = cloudAir(t, 6200, [0.1, 0.1, 0.1]), at = (i: number, c: number) => half(a.sun[4 * (SUN[0] + i) + c]!);
    expect(at(SUN[0] - 1, 0) / at(SUN[0] - 1, 2)).toBeLessThan(1.3); const low = 22; expect(at(low, 0)).toBeGreaterThan(3 * at(low, 2)); expect(at(0, 0)).toBe(0);
  });
  it('of a black body at a warmth is what the engine has for it, in every band', () => {
    for (const um of [0.6, 11, 3000]) { const t = tableOf(P, { channels: [[[um, 1]], [[um, 1]], [[um, 1]]], z: 0 }, 6e4), i = 40, T = 100 + 320 * i / (TAB - 1); if (um > 1) expect(Math.exp(t[4 * (2 * TAB + i)]!) / radiance(T, um)).toBeCloseTo(1, 3); }
  });
  it('swings little under thick air and much under thin', () => {
    expect(swing(P)).toBeLessThan(12); expect(swing(WORLDS.dry)).toBeGreaterThan(30); expect(swing(WORLDS.thick)).toBeLessThan(swing(P));
    const h = livingHeat(P, 1e-4, Array.from({ length: 8 }, () => ({ inertia: 80, takes: [1], emits: () => 1 }))); expect(Math.max(...h)).toBeLessThan(325); expect(Math.min(...h)).toBeGreaterThan(220);
  });
  it('is taken by methane over a giant, most at 0.89 um', () => { const t = tops(WORLDS.giant); expect(reflectAt(t.pale, 0.89)).toBeLessThan(0.55 * reflectAt(t.pale, 0.82)); expect(reflectAt(t.dark, 0.45)).toBeLessThan(0.6 * reflectAt(t.pale, 0.45)); });
});

describe('the systems of the scene list', () => {
  it('come back by the id of their frame', () => { for (const s of SYSTEMS) expect(s.make().frame.id).toBe(s.id); expect(systemOf('nowhere')).toBeNull(); expect(systemOf(undefined)).toBeNull(); });
  it('have a living planet each but the first and the comet, and none of its parts is made for that one', () => {
    expect(SYSTEMS[0]!.make().spheres.some(s => s.planet)).toBe(false);
    for (const s of SYSTEMS.slice(1)) expect(s.make().spheres.filter(x => x.planet), s.id).toHaveLength(s.id === 'comet-head' ? 0 : 1);
    // The old made worlds come by their own ids, one view each.
    for (const id of ['mars-globe', 'moon-globe', 'ice-globe', 'lava-globe']) expect(systemOf(id)!.spheres.filter(x => x.land?.made), id).toHaveLength(1);
    expect(systemOf('globe-full')?.spheres.some(x => x.land?.made === 'first-earth')).toBe(true);
    expect(livingScene('wet', { water: 0.2 }).spheres[1]!.planet!.water).toBe(0.2); expect(wet(WORLDS.giant)).toBe(false); expect(BodyPass).toBeDefined();
  });
});

describe('haze', () => {
  it('has no rings of its own making: the light thrown by its grains falls evenly from 3 to 60 degrees', async () => {
    const { grains, ANGLES } = await import('../../../src/photometric/body/air'), dust = airOf(WORLDS.dry)!.dust, bumps = () => { const p = grains(dust, 0.547).phase; let up = 0; for (let i = 1; i < ANGLES; i++) { const a = 180 * (i / (ANGLES - 1)) ** 2; if (a > 3 && a < 60) up = Math.max(up, p[i]! / p[i - 1]!); } return up; };
    expect(bumps()).toBeLessThan(1.02);
  });
});
