import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { add, dot, scale, unit } from '../../../../makers/land/terrain/noise';
import { CLIMATE_SIDE, LAKE, REACH, cellOf, lapse, readAt, rainAt } from '../../../../makers/land/planet-sites/living/globe';
import { holdsSea } from '../../../../makers/land/planet-sites/wet';
import { atAge } from '../../../../makers/land/planet-sites/living/crust';
import { crustAgesMyr } from './below';
import { derived } from './derived';
import { FINE } from './ground';
import { addMaps, type Course, type Known, type WorldMap } from './record';

export function round(v: number, up = true): number {
  if (!(Math.abs(v) > 0)) return 0;
  const a = Math.abs(v), p = 10 ** Math.floor(Math.log10(a)), steps = [1, 2, 2.5, 5, 10], out = v > 0 === up; const k = a / p;
  return Math.sign(v) * p * (out ? steps.find(s => s >= k - 1e-9)! : [...steps].reverse().find(s => s <= k + 1e-9)!);
}
const ends = (t: ArrayLike<number>, share = 0): [number, number] => { const l = Float32Array.from(t).sort(), k = Math.floor(share * l.length); return [l[k]!, l[l.length - 1 - k]!]; };
const OVER = new Set(['leaves', 'snow', 'shade']);
const BESIDE_RAD = .012;

export function worldMaps(w: Known): WorldMap[] {
  const { planet: p, globe: g, ground } = w, out: WorldMap[] = [], sea = !!p && !!g && holdsSea(p);
  if (!ground) return out;
  const high = (d: Vector3) => readAt(ground.heights, FINE, d), air = (t: Float32Array) => (d: Vector3) => readAt(t, CLIMATE_SIDE, d), dry = (f: (d: Vector3) => number) => (d: Vector3) => sea && high(d) < 0 ? NaN : f(d);
  const [low, top] = ends(ground.heights), least = Math.max((top - low) / 20, 1e-3), p10 = 10 ** Math.floor(Math.log10(least)), steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(s => s * p10), step = steps.find(s => Math.floor(low / s) * s + 20 * s >= top) ?? 20 * p10, foot = Math.floor(low / step) * step;
  const crust = w.crust ?? g?.crust;
  out.push({ id: 'height', group: 'Ground', name: 'Height', unit: 'm', read: high, scale: sea ? { of: 'shore', low, high: top } : { of: 'amount', low: foot, high: foot + 20 * step, steps: 20, ramp: 'grey' },
    ...crust && crustAgesMyr(crust).length > 1 && { history: { crust, agesMyr: crustAgesMyr(crust), read: (d, ago) => atAge(crust, d, ago).h } },
  });
  if (p && g) {
    const warm = (d: Vector3) => air(g.warmth)(d) - lapse(p) * Math.max(high(d), 0), all: number[] = []; for (let i = 0; i < 4000; i++) { const z = 1 - (2 * i + 1) / 4000, a = i * 2.399963, r = Math.sqrt(1 - z * z); all.push(warm([r * Math.cos(a), r * Math.sin(a), z])); }
    const [a, b] = ends(all, .002);
    out.push({ id: 'temperature', group: 'Climate', name: 'Temperature', unit: 'K', read: warm, scale: { of: 'amount', low: 10 * Math.floor(a / 10), high: 10 * Math.ceil(b / 10) } });
    const speeds = g.east.map((e, i) => Math.hypot(e, g.north[i]!)), way = (d: Vector3): [number, number] => [air(g.east)(d), air(g.north)(d)];
    if (sea) {
      out.push({ id: 'rain', group: 'Climate', name: 'Rain', unit: 'mm a year', read: d => 1000 * rainAt(g, d), scale: { of: 'amount', low: 0, high: round(1000 * ends(g.rain, .02)[1]), ramp: 'sea' } });
      out.push({ id: 'moisture', group: 'Air', name: 'Moisture of the air', unit: '%', read: d => 100 * air(g.moist)(d), scale: { of: 'amount', low: 0, high: 100, ramp: 'sea' } });
    }
    if (p.pressure > 0) out.push({ id: 'wind', group: 'Air', name: 'Wind', unit: 'm/s', read: d => Math.hypot(...way(d)), way, scale: { of: 'amount', low: 0, high: round(ends(speeds, .002)[1]), ramp: 'violet' } });
    if (sea && g.flows.some(v => v)) out.push({ id: 'currents', group: 'Water', name: 'Currents', unit: '°C from currents', read: d => high(d) < 0 ? air(g.flows)(d) : NaN, scale: { of: 'signed', most: round(Math.max(...ends(g.flows, .005).map(Math.abs))) } });
    if (sea && g.rivers.length) out.push(waters(w));
    const cloud = (id: string, name: string, t: Float32Array) => { if (t.some(v => v)) out.push({ id, name, group: 'Air', unit: '% of the sky', read: d => 100 * air(t)(d), scale: { of: 'amount', low: 0, high: round(100 * ends(t, .002)[1]), ramp: 'grey' } }); };
    if (p.clouds !== 'off') { cloud('heaped-cloud', 'Heaped cloud', g.heaps); cloud('layered-cloud', 'Layered cloud', g.decks); cloud('high-cloud', 'High cloud', g.high); }
  }
  out.push(...derived(w, high, sea, out[0]!.scale));
  const s = ground.soils; if (!s) return out;
  const share = (name: string) => { const t = s.shares[s.names.indexOf(name)]; return t && t.some(v => v > .004) ? dry(d => 100 * readAt(t, FINE, d)) : null; };
  const rows = s.names.map((name, k) => ({ name, k })).filter(x => !OVER.has(x.name) && s.shares[x.k]!.some(v => v > 0));
  if (!w.icy && rows.length > 1) out.push({ id: 'soil', group: 'Ground', name: 'Soil', unit: '', scale: { of: 'kinds', names: rows.map(x => x.name[0]!.toUpperCase() + x.name.slice(1)) }, read: dry(d => { let best = NaN, most = 0; rows.forEach((x, i) => { const v = readAt(s.shares[x.k]!, FINE, d); if (v > most) { most = v; best = i; } }); return best; }) });
  const leaves = share('leaves'), snow = share('snow');
  if (leaves) out.push({ id: 'plants', group: 'Life', name: 'Plants', unit: '% of the ground', read: leaves, scale: { of: 'amount', low: 0, high: 100, ramp: 'sea' } });
  if (snow) out.push({ id: 'snow', group: 'Climate', name: 'Snow', unit: '% of the ground', read: snow, scale: { of: 'amount', low: 0, high: 100, ramp: 'grey' } });
  return out;
}

function waters({ globe, radiusM }: Known): WorldMap {
  const g = globe!, R = g.rivers, L = g.lakes, count = R.length / REACH, at = (t: Float32Array, o: number): Vector3 => [t[o]!, t[o + 1]!, t[o + 2]!];
  let most = 0; for (let o = 0; o < R.length; o += REACH) most = Math.max(most, R[o + 9]!);
  const here = (d: Vector3): { river?: number; lake?: number } => {
    let river: number | undefined, near = BESIDE_RAD; const c = cellOf(d);
    for (let i = g.start[c]!; i < g.start[c + 1]!; i++) {
      const id = g.list[i]!;
      if (id >= count) { const o = (id - count) * LAKE; if (Math.acos(Math.min(1, dot(d, at(L, o)))) < Math.max(L[o + 3]! / radiusM, BESIDE_RAD / 2)) return { lake: o }; continue; }
      const a = at(R, id * REACH), b = at(R, id * REACH + 3), ab = add(b, scale(a, -1)), t = Math.min(1, Math.max(0, dot(add(d, scale(a, -1)), ab) / Math.max(dot(ab, ab), 1e-12))), far = Math.acos(Math.min(1, dot(d, unit(add(a, scale(ab, t))))));
      if (far < near) { near = far; river = R[id * REACH + 8]! + t * (R[id * REACH + 9]! - R[id * REACH + 8]!); }
    }
    return river === undefined ? {} : { river };
  };
  return { id: 'waters', group: 'Water', name: 'Rivers and lakes', unit: 'm³/s', scale: { of: 'amount', low: 50, high: round(most), log: true, ramp: 'sea' }, read: d => here(d).river ?? NaN,
    says: d => { const o = here(d).lake; return o === undefined ? undefined : `Lake, ${Math.max(1, Math.round(2 * L[o + 3]! / 1000))} km across`; },
    *courses(): Iterable<Course> { for (let o = 0; o < R.length; o += REACH) yield { from: at(R, o), to: at(R, o + 3), value: R[o + 9]! }; } };
}
addMaps(worldMaps);
