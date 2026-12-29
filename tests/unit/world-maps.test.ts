/** Maps of a world: they read the numbers that the ground, the air and the water are drawn from, and nothing else. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { beforeAll, expect, it } from 'vitest';
import { oklabLightness } from '../../src/photometric/observe/dark-matter-look';
import { groundHeight, world, type Land } from '../../src/photometric/body/land/relief';
import { A, lapse, readAt } from '../../src/photometric/body/living/globe';
import { globeOf } from '../../src/photometric/body/living/relief';
import { WORLDS, landOf } from '../../src/photometric/body/living/record';
import { arrows, coloursOf, flat, placeOf, pointOf, stepOf, stepsOf, toward, underPoint, valueAt } from '../../src/photometric/body/maps/flat';
import { FINE, canMap, groundOf } from '../../src/photometric/body/maps/ground';
import { addMaps, mapsOf, type Known, type WorldMap } from '../../src/photometric/body/maps/record';
import '../../src/photometric/body/maps/worlds';

const known = (land: Land, radiusM: number, more: Partial<Known> = {}): Known => ({ land, planet: land.planet, radiusM, ...groundOf(land, radiusM), ...more });
let wet: Known, dry: Known, icy: Known;
beforeAll(() => { wet = known(landOf(WORLDS.wet)!, 6.2e6); dry = known({ seed: 4, gravity: 3.71, oldestGyr: 3.85 }, 3.39e6); icy = known({ seed: 9, gravity: 1.31, oldestGyr: 3, made: 'ice' }, 1.56e6); }, 300000);
const ids = (w: Known) => mapsOf(w).map(m => m.id), of = (w: Known, id: string) => mapsOf(w).find(m => m.id === id)!;
const places = Array.from({ length: 200 }, (_, i) => toward(Math.asin(1 - (2 * i + 1) / 200) * 180 / Math.PI, i * 137.5 % 360 - 180));
function picture(name: string, map: WorldMap, w: Known) {
  if (!process.env.SHEETS) return; const W = 840, H = 420, sea = wetSea(w), px = flat(map, W, H, sea), raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = px[y * W + x]!; for (let i = 0; i < 3; i++) raw[y * (W * 3 + 1) + 1 + 3 * x + i] = c >>> 8 * i & 255; }
  const crc = (b: Buffer) => { let c = ~0; for (const v of b) { c ^= v; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; }, part = (t: string, b: Buffer) => { const x = Buffer.concat([Buffer.from(t), b]), o = Buffer.alloc(8 + x.length); o.writeUInt32BE(b.length); x.copy(o, 4); o.writeUInt32BE(crc(x), 4 + x.length); return o; }, head = Buffer.alloc(13); head.writeUInt32BE(W); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 2;
  mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/world-${name}-${map.id}.png`, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))]));
}
const wetSea = (w: Known) => mapsOf(w).some(m => m.id === 'rain') ? (d: readonly [number, number, number]) => readAt(w.ground!.heights, FINE, [...d]) < 0 : undefined;

it('lists only what is computed for a world', () => {
  expect(ids(wet)).toEqual(['height', 'temperature', 'rain', 'moisture', 'wind', 'currents', 'waters', 'heaped-cloud', 'layered-cloud', 'high-cloud', 'soil', 'plants', 'snow']); expect(ids(dry)).toEqual(['height', 'soil']); expect(ids(icy)).toEqual(['height', 'soil']);
  expect(ids({ ...dry, icy: true })).toEqual(['height']); expect(ids({ planet: WORLDS.giant, radiusM: 6e7 })).toEqual([]);
  for (const [name, w] of [['wet', wet], ['dry', dry], ['icy', icy]] as const) for (const m of mapsOf(w)) picture(name, m, w);
});
it('reads the very numbers of the ground, the air and the sea', () => {
  const g = globeOf(WORLDS.wet, 6.2e6), high = groundHeight(world(wet.land!, 6.2e6), 1), p = WORLDS.wet; expect(wet.globe).toBe(g);
  for (const d of places) {
    const h = of(wet, 'height').read(d); expect(Math.abs(h - high(d))).toBeLessThan(1); expect(of(wet, 'temperature').read(d)).toBeCloseTo(readAt(g.warmth, A, d) - lapse(p) * Math.max(h, 0), 6); expect(of(wet, 'rain').read(d)).toBeCloseTo(1000 * readAt(g.rain, A, d), 6);
    expect(of(wet, 'wind').way!(d)).toEqual([readAt(g.east, A, d), readAt(g.north, A, d)]); expect(Number.isNaN(of(wet, 'currents').read(d))).toBe(h >= 0); expect(Number.isNaN(of(wet, 'soil').read(d)) && Number.isNaN(of(wet, 'snow').read(d))).toBe(h < 0);
  }
  const o = 0, r = g.rivers, mid = toward(...(q => [q.lat, q.lon] as const)(placeOf([(r[o]! + r[o + 3]!) / 2, (r[o + 1]! + r[o + 4]!) / 2, (r[o + 2]! + r[o + 5]!) / 2]))); expect(of(wet, 'waters').read(mid)).toBeGreaterThan(50); expect([...of(wet, 'waters').courses!()]).toHaveLength(r.length / 10);
  if (g.lakes.length) expect(of(wet, 'waters').says!([g.lakes[0]!, g.lakes[1]!, g.lakes[2]!])).toMatch(/^Lake, \d+ km across$/);
});
it('has colours in even steps of lightness, two-sided only for signed numbers', () => {
  for (const w of [wet, dry, icy]) for (const m of mapsOf(w)) {
    if (m.scale.of === 'kinds') { expect(new Set(coloursOf(m.scale).map(String)).size).toBe(m.scale.names.length); continue; }
    const l = coloursOf(m.scale).map(c => oklabLightness([...c])), step = l.map((v, i) => i ? v - l[i - 1]! : 0).slice(1); const n = stepsOf(m.scale), half = n / 2; expect(l).toHaveLength(n);
    if (m.scale.of === 'shore') { expect(Math.min(...step.slice(0, 9), ...step.slice(10))).toBeGreaterThan(.03); expect(step[9]!).toBeLessThan(-.35); expect([stepOf(m.scale, -1), stepOf(m.scale, 1)]).toEqual([9, 10]); const h = wet.ground!.heights; expect([m.scale.low, m.scale.high]).toEqual([h.reduce((a, b) => Math.min(a, b)), h.reduce((a, b) => Math.max(a, b))]); }
    else if (m.scale.of === 'signed') { expect(step.slice(0, half - 1).every(s => s < -.3 / n)).toBe(true); expect(step.slice(half).every(s => s > .3 / n)).toBe(true); expect(Math.abs(l[0]! - l[n - 1]!)).toBeLessThan(.03); }
    else { expect(Math.min(...step), m.id).toBeGreaterThan(.3 / n); expect(Math.max(...step) / Math.min(...step), m.id).toBeLessThan(1.6); }
    expect(stepOf(m.scale, valueAt(m.scale, 0) - 1)).toBe(0); expect(stepOf(m.scale, valueAt(m.scale, 1) + 1)).toBe(n - 1); expect(stepOf(m.scale, valueAt(m.scale, .55))).toBe(Math.floor(.55 * n)); expect(stepOf(m.scale, NaN)).toBe(-1);
  }
});
it('lays north up and east to the right, and finds a place again', () => {
  for (const [lat, lon] of [[0, 0], [45, 90], [-70, -170], [89, 12]] as const) { const p = placeOf(toward(lat, lon)); expect(p.lat).toBeCloseTo(lat, 9); expect(p.lon).toBeCloseTo(lon, 9); const u = underPoint(...pointOf(lat, lon)); expect(u.lat).toBeCloseTo(lat, 9); expect(u.lon).toBeCloseTo(lon, 9); }
  const m: WorldMap = { id: 'x', name: 'X', unit: '', scale: { of: 'amount', low: 0, high: 10 }, read: d => placeOf(d).lat > 0 ? 9.9 : placeOf(d).lon > 0 ? 5 : NaN }, px = flat(m, 40, 20); expect(px[2]).toBe(px[38]); expect(px[15 * 40 + 35]).not.toBe(px[15 * 40 + 5]);
  const wind = arrows(of(wet, 'wind'), 20, .04); expect(wind.length).toBeGreaterThan(150); for (const a of wind.slice(0, 40)) { const u = underPoint((a.from[0] + a.to[0]) / 2, (a.from[1] + a.to[1]) / 2), [e, n] = of(wet, 'wind').way!(toward(u.lat, u.lon)); expect(Math.sign(a.to[0] - a.from[0])).toBe(Math.sign(e)); expect(Math.sign(a.from[1] - a.to[1])).toBe(Math.sign(n)); }
});
it('takes the maps of other parts, each under a name of its own', () => {
  let on = true; addMaps(w => on && w.planet?.giant ? [{ id: 'bands', name: 'Bands', unit: 'm/s', scale: { of: 'signed', most: 100 }, read: d => 100 * d[2] }] : []); expect(ids({ planet: WORLDS.giant, radiusM: 6e7 })).toEqual(['bands']); expect(ids(dry)).toEqual(['height', 'soil']); on = false;
  let twice = true; addMaps(w => twice && w === dry ? [{ id: 'height', name: 'Again', unit: 'm', scale: { of: 'signed', most: 1 }, read: () => 0 }] : []); expect(() => mapsOf(dry)).toThrow('Two maps are called height'); twice = false;
  expect(canMap(dry.land!)).toBe(true); expect(canMap({ ...dry.land!, made: { site: 'valley' } as never })).toBe(false);
});
