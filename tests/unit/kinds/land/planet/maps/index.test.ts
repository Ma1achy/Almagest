import { valueOf } from '../../../../names/value';
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { beforeAll, expect, it } from 'vitest';
import { oklabLightness } from '../../../../../../src/engine/render/camera/observe/dark-matter-look';
import { groundHeight, world, type Land } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { CLIMATE_SIDE, finerClimate, lapse, readAt } from '../../../../../../src/makers/land/planet-sites/living/globe';
import { globeOf } from '../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { WORLDS, landOf } from '../../../../../../src/makers/land/planet-sites/living/record';
import { arrows, coloursOf, flat, placeOf, pointOf, stepOf, stepsOf, toward, underPoint, valueAt } from '../../../../../../src/kinds/land/planet/maps/projection';
import { FINE, canMap, groundOf } from '../../../../../../src/kinds/land/planet/maps/ground';
import { addMaps, mapsOf, type Known, type WorldMap } from '../../../../../../src/kinds/land/planet/maps/record';
import { gasMaps, starMaps } from '../../../../../../src/kinds/land/planet/maps/bodies';
import { halfDay, sunny, yearly, zoneOf, ZONES } from '../../../../../../src/kinds/land/planet/maps/derived';
import '../../../../../../src/kinds/land/planet/maps/worlds';
import { mapSoon } from '../../../../../../src/kinds/land/planet/giants/look';
import { spotsSeen } from '../../../../../../src/kinds/cosmos/star/flares';
import { spotLight } from '../../../../../../src/makers/cosmos/magnetism/star/look';
import { REACH } from '../../../../../../src/makers/land/planet-sites/living/globe';

const known = (land: Land, radiusM: number, more: Partial<Known> = {}): Known => ({ land, planet: land.planet, radiusM, ...groundOf(land, radiusM), ...more });
let wet: Known, dry: Known, icy: Known;
beforeAll(() => { wet = known(landOf(WORLDS.wet)!, 6.2e6); dry = known({ seed: 4, gravity: 3.71, oldestGyr: 3.85 }, 3.39e6); icy = known({ seed: 9, gravity: 1.31, oldestGyr: 3, made: 'ice' }, 1.56e6); });
const ids = (w: Known) => mapsOf(w).map(m => m.id), made = new Map<Known, WorldMap[]>(), once = (w: Known) => made.get(w) ?? made.set(w, mapsOf(w)).get(w)!, of = (w: Known, id: string) => once(w).find(m => m.id === id)!;
const places = Array.from({ length: 200 }, (_, i) => toward(Math.asin(1 - (2 * i + 1) / 200) * 180 / Math.PI, i * 137.5 % 360 - 180));
function picture(name: string, map: WorldMap, w: Known) {
  if (!process.env.SHEETS) return; const W = 840, H = 420, sea = wetSea(w), px = flat(map, W, H, sea), raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = px[y * W + x]!; for (let i = 0; i < 3; i++) raw[y * (W * 3 + 1) + 1 + 3 * x + i] = c >>> 8 * i & 255; }
  const crc = (b: Buffer) => { let c = ~0; for (const v of b) { c ^= v; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; }, part = (t: string, b: Buffer) => { const x = Buffer.concat([Buffer.from(t), b]), o = Buffer.alloc(8 + x.length); o.writeUInt32BE(b.length); x.copy(o, 4); o.writeUInt32BE(crc(x), 4 + x.length); return o; }, head = Buffer.alloc(13); head.writeUInt32BE(W); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 2;
  mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/world-${name}-${map.id}.png`, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))]));
}
const wetSea = (w: Known) => once(w).some(m => m.id === 'rain') ? (d: readonly [number, number, number]) => readAt(w.ground!.heights, FINE, [...d]) < 0 : undefined;

it('lists only what is computed for a world', () => {
  expect(ids(wet)).toEqual(['height', 'slope', 'soil', 'temperature', 'rain', 'dryness', 'zones', 'snow', 'moisture', 'wind', 'heaped-cloud', 'layered-cloud', 'high-cloud', 'currents', 'waters', 'depth', 'sea-warmth', 'basins', 'plants']); expect(ids(dry)).toEqual(['height', 'slope', 'craters', 'soil']); expect(ids(icy)).toEqual(['height', 'slope', 'soil']);
  expect(ids({ ...dry, icy: true })).toEqual(['height', 'slope', 'craters']); expect(ids({ planet: WORLDS.giant, radiusM: 6e7 })).toEqual([]);
  for (const [name, w] of [['wet', wet], ['dry', dry], ['icy', icy]] as const) for (const m of mapsOf(w)) picture(name, m, w);
});
it('reads the very numbers of the ground, the air and the sea', () => {
  const g = globeOf(WORLDS.wet, 6.2e6), high = groundHeight(world(wet.land!, 6.2e6), 1), p = WORLDS.wet; expect(wet.globe).toBe(g);
  for (const d of places) {
    const h = of(wet, 'height').read(d); expect(Math.abs(h - high(d))).toBeLessThan(1); expect(of(wet, 'temperature').read(d)).toBeCloseTo(readAt(g.warmth, CLIMATE_SIDE, d) - lapse(p) * Math.max(h, 0), 6); expect(of(wet, 'rain').read(d)).toBeCloseTo(1000 * finerClimate(g, d).annualRainMYr, 6);
    expect(of(wet, 'wind').way!(d)).toEqual([readAt(g.east, CLIMATE_SIDE, d), readAt(g.north, CLIMATE_SIDE, d)]); expect(Number.isNaN(of(wet, 'currents').read(d))).toBe(h >= 0); expect(Number.isNaN(of(wet, 'soil').read(d)) && Number.isNaN(of(wet, 'snow').read(d))).toBe(h < 0);
  }
  const o = 0, r = g.rivers, mid = toward(...(q => [q.lat, q.lon] as const)(placeOf([(r[o]! + r[o + 3]!) / 2, (r[o + 1]! + r[o + 4]!) / 2, (r[o + 2]! + r[o + 5]!) / 2]))); expect(of(wet, 'waters').read(mid)).toBeGreaterThan(50); expect([...of(wet, 'waters').courses!()]).toHaveLength(r.length / 10);
  if (g.lakes.length) expect(of(wet, 'waters').says!([g.lakes[0]!, g.lakes[1]!, g.lakes[2]!])).toMatch(/^Lake, \d+ km across$/);
});
it('has colours in even steps of lightness, two-sided only for signed numbers', () => {
  for (const w of [wet, dry, icy]) for (const m of mapsOf(w)) {
    if (m.scale.of === 'kinds') { expect(new Set(coloursOf(m.scale).map(String)).size).toBe(m.scale.names.length); continue; }
    if (m.scale.of === 'regions') { const c = coloursOf(m.scale); expect(c).toHaveLength(m.scale.count); for (let i = 1; i < c.length; i++) expect(Math.hypot(...c[i]!.map((v, k) => v - c[i - 1]![k]!))).toBeGreaterThan(.15); continue; }
    const l = coloursOf(m.scale).map(c => oklabLightness([...c])), step = l.map((v, i) => i ? v - l[i - 1]! : 0).slice(1); const n = stepsOf(m.scale), half = n / 2; expect(l).toHaveLength(n);
    if (m.scale.of === 'shore') { expect(Math.min(...step.slice(0, 9), ...step.slice(10))).toBeGreaterThan(.03); expect(step[9]!).toBeLessThan(-.35); expect([stepOf(m.scale, -1), stepOf(m.scale, 1)]).toEqual([9, 10]); const h = wet.ground!.heights; expect([m.scale.low, m.scale.high]).toEqual([h.reduce((a, b) => Math.min(a, b)), h.reduce((a, b) => Math.max(a, b))]); }
    else if (m.scale.of === 'signed') { expect(step.slice(0, half - 1).every(s => s < -.3 / n)).toBe(true); expect(step.slice(half).every(s => s > .3 / n)).toBe(true); expect(Math.abs(l[0]! - l[n - 1]!)).toBeLessThan(.03); }
    else { expect(Math.min(...step), m.id).toBeGreaterThan(.3 / n); expect(Math.max(...step) / Math.min(...step), m.id).toBeLessThan(1.6); }
    expect(stepOf(m.scale, valueAt(m.scale, 0) - 1)).toBe(0); expect(stepOf(m.scale, valueAt(m.scale, 1) + 1)).toBe(n - 1); expect(stepOf(m.scale, valueAt(m.scale, .55))).toBe(Math.floor(.55 * n)); expect(stepOf(m.scale, NaN)).toBe(-1);
  }
});
it('lays north up and east to the right, and finds a place again', () => {
  for (const [lat, lon] of [[0, 0], [45, 90], [-70, -170], [89, 12]] as const) { const p = placeOf(toward(lat, lon)); expect(p.lat).toBeCloseTo(lat, 9); expect(p.lon).toBeCloseTo(lon, 9); const u = underPoint(...pointOf(lat, lon)); expect(u.lat).toBeCloseTo(lat, 9); expect(u.lon).toBeCloseTo(lon, 9); }
  const m: WorldMap = { id: 'x', name: 'X', group: 'Ground', unit: '', scale: { of: 'amount', low: 0, high: 10 }, read: d => placeOf(d).lat > 0 ? 9.9 : placeOf(d).lon > 0 ? 5 : NaN }, px = flat(m, 40, 20); expect(px[2]).toBe(px[38]); expect(px[15 * 40 + 35]).not.toBe(px[15 * 40 + 5]);
  const wind = arrows(of(wet, 'wind'), 20, .04); expect(wind.length).toBeGreaterThan(150); for (const a of wind.slice(0, 40)) { const u = underPoint((a.from[0] + a.to[0]) / 2, (a.from[1] + a.to[1]) / 2), [e, n] = of(wet, 'wind').way!(toward(u.lat, u.lon)); expect(Math.sign(a.to[0] - a.from[0])).toBe(Math.sign(e)); expect(Math.sign(a.from[1] - a.to[1])).toBe(Math.sign(n)); }
});
it('takes the maps of other parts, each under a name of its own', () => {
  let on = true; addMaps(w => on && w.planet?.giant ? [{ id: 'made-up', name: 'Bands', group: 'Air', unit: 'm/s', scale: { of: 'signed', most: 100 }, read: d => 100 * d[2] }] : []); expect(ids({ planet: WORLDS.giant, radiusM: 6e7 })).toEqual(['made-up']); expect(ids(dry)).toEqual(['height', 'slope', 'craters', 'soil']); on = false;
  let twice = true; addMaps(w => twice && w === dry ? [{ id: 'height', name: 'Again', group: 'Ground', unit: 'm', scale: { of: 'signed', most: 1 }, read: () => 0 }] : []); expect(() => mapsOf(dry)).toThrow('Two maps are called height'); twice = false;
  expect(canMap(dry.land!)).toBe(true); expect(canMap({ ...dry.land!, made: { site: 'valley' } as never })).toBe(false);
});

it('derives slope, depth, sea warmth and zones from the same ground and climate', () => {
  const h = of(wet, 'height'), T = of(wet, 'temperature'), rain = of(wet, 'rain'), deep = of(wet, 'depth'), zone = of(wet, 'zones'), dryness = of(wet, 'dryness'), sea = of(wet, 'sea-warmth');
  for (const d of places) {
    const z = h.read(d); if (z < 0) { expect(deep.read(d)).toBeCloseTo(-z, 6); expect(sea.read(d)).toBeGreaterThanOrEqual(271.35); } else { expect(Number.isNaN(deep.read(d))).toBe(true); expect(zone.read(d)).toBe(zoneOf(T.read(d), rain.read(d))); expect(dryness.read(d)).toBeCloseTo(Math.min(100, Math.max(.05, Math.max(50, 58.93 * Math.min(30, T.read(d) - 273.15)) / Math.max(rain.read(d), 5))), 6); }
    expect(Number.isNaN(of(wet, 'slope').read(d))).toBe(z < 0);
  }
  // Places on Earth in Holdridge's own chart: Cairo, London, Manaus, Yakutsk.
  expect([[295, 25], [284, 620], [300, 2300], [277, 240]].map(([k, mm]) => ZONES[zoneOf(k!, mm!)])).toEqual(['Hot desert', 'Temperate forest', 'Tropical rainforest', 'Tundra']);
});
it('gives a whole river one basin, and each place the basin of a river near it', () => {
  const m = of(wet, 'basins'), r = wet.globe!.rivers, n = r.length / REACH; if (m.scale.of !== 'regions') throw new Error('no regions'); expect(m.scale.count).toBeGreaterThan(5);
  const key = (o: number) => [r[o], r[o + 1], r[o + 2]].join(), starts = new Set(Array.from({ length: n }, (_, i) => key(i * REACH))); let all = 0;
  for (let i = 0; i < n; i += 7) { const o = i * REACH; if (!starts.has(key(o + 3))) continue; const a = m.read([r[o]!, r[o + 1]!, r[o + 2]!]), b = m.read([r[o + 3]!, r[o + 4]!, r[o + 5]!]); if (Number.isNaN(a) || Number.isNaN(b)) continue; all++; expect(a).toBe(b); } expect(all).toBeGreaterThan(20);
});
it('shows the great craters where the ground has them', () => {
  const m = of(dry, 'craters'), all = [...m.spots!.all()], w = world(dry.land!, 3.39e6).basins.filter(k => k.left > .15); expect(all).toHaveLength(w.length); expect(m.says!(all[0]!.at)).toMatch(/^Crater, \d+ km across$/);
});
it('knows the suns: day, light of a year and hours', () => {
  const w: Known = { radiusM: 6e6, suns: { now: [{ to: toward(20, 30) as [number, number, number], flux: 1361 }], tilt: 23.44 * Math.PI / 180, noonS: 86400 } }, [light, day, hours] = sunny(w); expect(day!.read(toward(20, 30))).toBeCloseTo(90, 4); expect(day!.read(toward(-20, -150))).toBeCloseTo(-90, 4);
  // Of the Earth: 417 W/m2 at the equator, 173 at the poles, 340 over all (North 1975 and textbooks).
  expect(light!.read(toward(0, 0))).toBeCloseTo(416, -1); expect(light!.read(toward(90, 0))).toBeCloseTo(172, -1); let all = 0; for (let i = 0; i < 400; i++) all += light!.read(toward(Math.asin(1 - (2 * i + 1) / 400) * 180 / Math.PI, 0)) / 400; expect(all / 1361).toBeCloseTo(.25, 2);
  expect(hours!.read(toward(0, 0))).toBeCloseTo(12, 6); expect(hours!.read(toward(80, 0))).toBe(24); expect(hours!.read(toward(-80, 0))).toBe(0); expect(halfDay(0, .4)).toBeCloseTo(Math.PI / 2, 9); expect(yearly(0, 0)).toBeCloseTo(1 / Math.PI, 9);
  expect(sunny({ ...w, suns: { ...w.suns!, noonS: undefined } }).map(m => m.id)).toEqual(['sunlight', 'day']); expect(sunny({ radiusM: 1 })).toEqual([]);
});
it('maps a star by its spots, and a quiet one not at all', () => {
  const look = { seed: 5, gravity: 900, day: 2 * 86400, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1] }, [m] = starMaps({ radiusM: 3e8, star: { look, kelvin: 3400, time: 0n } }), { spots } = spotsSeen(look, 3400, 0n); expect(spots.length).toBeGreaterThan(3);
  expect(m!.read(spots[0]!.at)).toBeCloseTo(3400 * spotLight(3400)[0] ** .25, 6); expect(places.some(d => m!.read(d) === 3400)).toBe(true); expect(starMaps({ radiusM: 3e9, star: { look: { ...look, day: 30 * 86400 }, kelvin: 9500, time: 0n } })).toEqual([]);
  picture('star', m!, { radiusM: 3e8 });
});
it('maps a ball of gas from the weather it is drawn with', async () => {
  const p = WORLDS.giant, map = valueOf(await mapSoon('saturn', 5.8e7)), l = gasMaps({ planet: p, radiusM: 5.8e7, gas: { kind: 'saturn', map } }); expect(l.map(m => m.id)).toEqual(['bands', 'gas-cloud', 'stain']); expect(l[0]!.read(toward(0, 77))).toBeCloseTo(420, 6);
  // The mean of a latitude is the one its light is worked out from.
  const row = 30, lat = ((row + .5) / 45 - .5) * 180; let a = 0; for (let i = 0; i < 360; i++) for (const o of [-1.5, -.5, .5, 1.5]) a += l[1]!.read(toward(lat + o, i - 180)) / 1440; const most = Math.max(...map.mean.filter((_, i) => i % 2 === 0)); expect(most).toBeGreaterThan(0); expect(a).toBeGreaterThan(5); expect(a).toBeLessThan(100);
  for (const m of l) picture('giant', m, { radiusM: 5.8e7 });
});
