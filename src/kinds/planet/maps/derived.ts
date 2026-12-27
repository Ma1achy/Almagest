import { exposure } from '../../../makers/worlds/land/craters';
import { add, cross, dot, scale, unit } from '../../../makers/land/noise';
import { world } from '../../../makers/worlds/land/ground/relief';
import type { Vector3 } from '../../../core/light/sunlight';
import { CLIMATE_SIDE, REACH, eastOf, lapse, readAt } from '../../../makers/worlds/living/globe';
import { FINE } from './ground';
import type { Known, Scale, Spot, WorldMap } from './record';

const DEG = Math.PI / 180, asin = (x: number) => Math.asin(Math.max(-1, Math.min(1, x)));
/** Water of the sea freezes at this, K. */
export const FREEZES = 271.35;

export const halfDay = (lat: number, dec: number) => Math.acos(Math.max(-1, Math.min(1, -Math.tan(lat) * Math.tan(dec))));
export function yearly(lat: number, tilt: number): number {
  let all = 0; const n = 48;
  for (let i = 0; i < n; i++) { const dec = Math.asin(Math.sin(tilt) * Math.sin(2 * Math.PI * (i + .5) / n)), h = halfDay(lat, dec); all += (h * Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.sin(h)) / Math.PI; }
  return Math.max(0, all / n);
}

/**
 * Zones of life by Holdridge (1967, Life Zone Ecology): by the warmth that plants use (the mean held between 0 and 30 C), the rain of a year, and the share of it that the air could
 * take back, 58.93 mm for each of those degrees. His thirty-odd zones are put together by belt and dampness to ten. The engine has no months yet, so the mean of the year stands for theirs.
 */
export const ZONES = ['Ice', 'Tundra', 'Cold desert', 'Boreal forest', 'Steppe', 'Temperate forest', 'Temperate rainforest', 'Desert', 'Dry tropical forest', 'Tropical rainforest'] as const;
const ZONE_COLOURS = [[.92, .95, .97], [.62, .7, .72], [.72, .66, .58], [.2, .42, .42], [.82, .76, .42], [.38, .62, .28], [.12, .46, .3], [.93, .62, .3], [.6, .55, .12], [.04, .32, .12]] as const;
const used = (kelvin: number) => Math.max(0, Math.min(30, kelvin - 273.15));
/** mm a year that the air could take back. */
export const takes = (kelvin: number) => 58.93 * used(kelvin);
export function zoneOf(kelvin: number, rainMm: number): number {
  const t = used(kelvin), dry = takes(kelvin) / Math.max(rainMm, 1);
  if (t < 1.5) return 0;
  if (t < 3) return 1;
  if (t < 6) return dry > 2 ? 2 : 3;
  if (t < 18) return dry > 4 ? 2 : dry > 1 ? 4 : dry > .5 ? 5 : 6;
  return dry > 4 ? 7 : dry > 1 ? 8 : 9;
}

function basins(R: Float32Array, high: (d: Vector3) => number): WorldMap | null {
  const n = R.length / REACH; if (!n) return null;
  const key = (o: number) => `${R[o]},${R[o + 1]},${R[o + 2]}`, starts = new Map<string, number>(); for (let i = 0; i < n; i++) starts.set(key(i * REACH), i);
  const next = Int32Array.from({ length: n }, (_, i) => starts.get(key(i * REACH + 3)) ?? -1), mouth = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) { let k = i; const way: number[] = []; while (mouth[k]! < 0 && next[k]! >= 0 && way.length <= n) { way.push(k); k = next[k]!; } const m = mouth[k]! < 0 ? k : mouth[k]!; mouth[k] = m; for (const j of way) mouth[j] = m; }
  const flow = (m: number) => R[m * REACH + 9]!, order = [...new Set(mouth)].sort((a, b) => flow(b) - flow(a)), number = new Map(order.map((m, i) => [m, i]));
  const ROWS = 60, cells = new Map<number, number[]>(), cell = (d: Vector3) => Math.min(ROWS - 1, Math.floor((asin(d[2]) / Math.PI + .5) * ROWS)) * 2 * ROWS + Math.floor((Math.atan2(d[1], d[0]) / (2 * Math.PI) + .5) * 2 * ROWS) % (2 * ROWS), from = (i: number): Vector3 => [R[i * REACH]!, R[i * REACH + 1]!, R[i * REACH + 2]!];
  for (let i = 0; i < n; i++) { const c = cell(from(i)), l = cells.get(c); if (l) l.push(i); else cells.set(c, [i]); }
  const FAR_RAD = .09;
  const read = (d: Vector3) => {
    if (high(d) < 0) return NaN;
    let best = -1, near = Math.cos(FAR_RAD); const e = eastOf(d), m = cross(d, e), seen = new Set<number>();
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const c = cell(unit(add(d, add(scale(e, a * FAR_RAD / 3), scale(m, b * FAR_RAD / 3))))); if (seen.has(c)) continue; seen.add(c); for (const i of cells.get(c) ?? []) { const v = dot(d, from(i)); if (v > near) { near = v; best = i; } } }
    return best < 0 ? NaN : number.get(mouth[best]!)!;
  };
  return { id: 'basins', name: 'River basins', group: 'Water', unit: '', scale: { of: 'regions', count: order.length }, read, says: d => { const k = read(d); return Number.isNaN(k) ? undefined : `${Math.round(flow(order[k]!)).toLocaleString('en-GB')} m³/s at its mouth`; } };
}

export function derived(w: Known, high: (d: Vector3) => number, sea: boolean, heights: Scale): WorldMap[] {
  const out: WorldMap[] = [], { globe: g, planet: p } = w, step = Math.PI / 2 / FINE;
  const slope = (d: Vector3) => { if (sea && high(d) < 0) return NaN; const e = eastOf(d), m = cross(d, e), at = (v: Vector3, s: number) => high(unit(add(d, scale(v, s)))); return 1000 * Math.hypot(at(e, step) - at(e, -step), at(m, step) - at(m, -step)) / (2 * step * w.radiusM); };
  const all: number[] = []; for (let i = 0; i < 3000; i++) { const z = 1 - (2 * i + 1) / 3000, a = i * 2.399963, r = Math.sqrt(1 - z * z), v = slope([r * Math.cos(a), r * Math.sin(a), z]); if (v >= 0) all.push(v); }
  all.sort((a, b) => a - b); const steep = Number((all[Math.floor(.99 * all.length)] ?? 0).toPrecision(1));
  if (steep > 0) out.push({ id: 'slope', name: 'Slope', group: 'Ground', unit: 'm in a km', read: slope, scale: { of: 'amount', low: 0, high: steep, ramp: 'grey' } });
  if (w.land && !w.land.made && !p) {
    const old = exposure(w.land.oldestGyr) / 3, spots: (Spot & { wide: number })[] = world(w.land, w.radiusM).basins.filter(k => k.left > .15).map(k => ({ at: unit(k.c), wide: k.R / w.radiusM, kind: k.n1 < old ? 0 : 1, says: `Crater, ${Math.round(2 * k.R / 1e3)} km across` })).sort((a, b) => a.wide - b.wide);
    if (spots.length) out.push({ id: 'craters', name: 'Large craters', group: 'Ground', unit: 'm', read: high, scale: heights, spots: { names: ['Younger', 'Older'], all: () => spots }, says: d => spots.find(s => dot(s.at, d) > Math.cos(s.wide))?.says });
  }
  if (!p || !g || !sea) return out;
  const warm = (d: Vector3) => readAt(g.warmth, CLIMATE_SIDE, d), land = (f: (d: Vector3) => number) => (d: Vector3) => high(d) < 0 ? NaN : f(d), water = (f: (d: Vector3) => number) => (d: Vector3) => high(d) < 0 ? f(d) : NaN, air = (d: Vector3) => warm(d) - lapse(p) * Math.max(high(d), 0), rain = (d: Vector3) => 1000 * readAt(g.rain, CLIMATE_SIDE, d);
  out.push({ id: 'dryness', name: 'Dryness', group: 'Climate', unit: 'times the rain', read: land(d => takes(air(d)) / Math.max(rain(d), 1)), scale: { of: 'amount', low: .2, high: 10, log: true, ramp: 'embers' } });
  out.push({ id: 'zones', name: 'Climate zones', group: 'Climate', unit: '', read: land(d => zoneOf(air(d), rain(d))), scale: { of: 'kinds', names: ZONES, colours: ZONE_COLOURS } });
  const deep = w.ground!.heights.reduce((a, b) => Math.min(a, b), 0); if (deep < 0) out.push({ id: 'depth', name: 'Depth', group: 'Water', unit: 'm', read: water(d => -high(d)), scale: { of: 'amount', low: 0, high: -deep, ramp: 'sea' } });
  const top = g.warmth.reduce((a, b) => Math.max(a, b), 0), foot = g.warmth.reduce((a, b) => Math.min(a, b), Infinity); if (top > FREEZES + 1) out.push({ id: 'sea-warmth', name: 'Sea temperature', group: 'Water', unit: 'K', read: water(d => Math.max(FREEZES, warm(d))), scale: { of: 'amount', low: Math.max(FREEZES, Math.floor(foot)), high: Math.ceil(top) } });
  const b = basins(g.rivers, high); if (b) out.push(b);
  return out;
}

export function sunny(w: Known): WorldMap[] {
  const s = w.suns; if (!s?.now.length) return [];
  const lead = s.now.reduce((a, b) => b.flux > a.flux ? b : a), flux = s.now.reduce((a, x) => a + x.flux, 0);
  const rows = s.noonS ? Float64Array.from({ length: 91 }, (_, i) => flux * yearly(Math.min(i, 89.99) * DEG, s.tilt)) : null;
  const mean = (d: Vector3) => { if (!rows) return s.now.reduce((a, x) => a + x.flux * Math.max(0, dot(x.to, d)), 0); const l = Math.min(89.999, Math.abs(asin(d[2])) / DEG), i = Math.floor(l); return rows[i]! + (rows[i + 1]! - rows[i]!) * (l - i); };
  const out: WorldMap[] = [{ id: 'sunlight', name: 'Sunlight', group: 'Climate', unit: 'W/m²', read: mean, scale: { of: 'amount', low: 0, high: rows ? Math.max(...rows) : flux } },
    { id: 'day', name: 'Day and night now', group: 'Body', unit: '° sun height',
      read: d => Math.max(...s.now.map(x => asin(dot(x.to, d)))) / DEG, scale: { of: 'amount', low: -90, high: 90, ramp: 'sea' } }];
  if (s.noonS) { const dec = asin(lead.to[2]), hours = s.noonS / 3600; out.push({ id: 'day-length', name: 'Length of day', group: 'Body', unit: 'hours of sun', read: d => hours * halfDay(asin(d[2]), dec) / Math.PI, scale: { of: 'amount', low: 0, high: hours, ramp: 'grey' } }); }
  return out;
}
