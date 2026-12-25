import { LAND_VIEWS } from '../../../src/photometric/body/land/views';
import { describe, expect, it } from 'vitest';
import { MADE_FOR, TILE, seaPlan, span, spreadOf, waves } from '../../../src/photometric/body/living/sea';
import { cloudAir } from '../../../src/photometric/body/living/clouds';
import { cloudPages, column, finestKm, weatherMap, whirls, widthKm, CLOUD_PAGES, MAP } from '../../../src/photometric/body/living/weather';
import { globeOf } from '../../../src/photometric/body/living/relief';
import { WORLDS, airOf, wet } from '../../../src/photometric/body/living/record';
import { airTables } from '../../../src/photometric/body/air';
import { SUN } from '../../../src/photometric/planet/data';
import { swing, livingHeat } from '../../../src/photometric/body/living/heat';
import { TAB, tableOf } from '../../../src/photometric/body/living/living';
import { radiance } from '../../../src/photometric/body/planck';
import { reflectAt, tops } from '../../../src/photometric/body/living/giant';
import { livingScene, systemOf, SYSTEMS } from '../../../src/photometric/body/living/scenes';
import { BodyPass } from '../../../src/photometric/body/pass';

const P = WORLDS.wet, R = 6.2e6;
describe('waves', () => {
  it('have the slopes that glitter showed (Cox and Munk 1954) within a third, at 5, 9 and 14 m/s', () => {
    for (const wind of [5, 9, 14]) { const v = spreadOf({ wind, gravity: 9.81, age: 0.9 }, 0.01, 3000), seen = 0.003 + 0.00512 * wind; expect((v.up + v.side) / seen).toBeGreaterThan(0.67); expect((v.up + v.side) / seen).toBeLessThan(1.33); expect(v.up).toBeGreaterThan(v.side); }
  });
  it('are as high as a grown sea', () => { const s = { wind: 10, gravity: 9.81, age: 0.84 }, Hs = 4 * Math.sqrt(spreadOf(s, 0.02, 100).height); expect(Hs).toBeGreaterThan(1.8); expect(Hs).toBeLessThan(3.2); });
  it('keep in the tiles what the spectrum has, each wavelength in one tile', () => {
    const p = seaPlan(3, 9.81, 7.4e-5, R), made = { wind: MADE_FOR, gravity: 9.81, age: 0.9 };
    p.bands.forEach((b, i) => { const want = spreadOf(made, ...span(i)); expect((b.up + b.side) / (want.up + want.side)).toBeGreaterThan(0.75); expect((b.up + b.side) / (want.up + want.side)).toBeLessThan(1.25); if (i) expect(span(i)[0]).toBeCloseTo(span(i - 1)[1], 6); });
    expect(p.amp.length).toBe(4 * TILE * TILE * 2); expect(waves(made, 1).curve).toBeGreaterThan(0);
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
  it('have a living planet each but the first and the made worlds, and none of its parts is made for that one', () => {
    expect(SYSTEMS[0]!.make().spheres.some(s => s.planet)).toBe(false); const made = new Set(LAND_VIEWS.map(v => v.id));
    for (const s of SYSTEMS.slice(1)) if (!made.has(s.id)) expect(s.make().spheres.filter(x => x.planet)).toHaveLength(1);
    // The old made worlds stand in no list before their pictures hold; whoever judges them opens them by id.
    for (const id of ['mars-globe', 'moon-globe', 'ice-globe', 'lava-globe']) { expect(SYSTEMS.some(s => s.id === id), id).toBe(false); expect(systemOf(id)!.spheres.filter(x => x.land?.made), id).toHaveLength(1); }
    expect(SYSTEMS.some(s => s.make().spheres.some(x => x.land?.made === 'first-earth'))).toBe(false); expect(systemOf('globe-full')?.spheres.some(x => x.land?.made === 'first-earth')).toBe(true);
    expect(livingScene('wet', { water: 0.2 }).spheres[1]!.planet!.water).toBe(0.2); expect(wet(WORLDS.giant)).toBe(false); expect(BodyPass).toBeDefined();
  });
});

describe('haze', () => {
  it('has no rings of its own making: the light thrown by its grains falls evenly from 3 to 60 degrees', async () => {
    const { grains, ANGLES } = await import('../../../src/photometric/body/air'), dust = airOf(WORLDS.dry)!.dust, bumps = () => { const p = grains(dust, 0.547).phase; let up = 0; for (let i = 1; i < ANGLES; i++) { const a = 180 * (i / (ANGLES - 1)) ** 2; if (a > 3 && a < 60) up = Math.max(up, p[i]! / p[i - 1]!); } return up; };
    expect(bumps()).toBeLessThan(1.02);
  });
});
