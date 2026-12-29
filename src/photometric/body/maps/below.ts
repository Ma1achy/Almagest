/** The maps of what lies below a world whose lands come from the history of its crust (living/crust.ts): its plates and their edges, volcanoes, shocks, heat, the age of its sea floor. Every number is the one its heights were made from. */
import { dot } from '../land/noise';
import { eastOf, readAt } from '../living/globe';
import { EDGE_ROW, PLATE_ROW, VENT_ROW, atAge, plateNode } from '../living/crust';
import type { V3 } from '../light';
import { addMaps, type Edge, type Known, type Spot, type WorldMap } from './record';

const EDGES = ['Parting', 'Meeting', 'Sliding'] as const, FIRES = ['Hot spot', 'Over a sinking plate', 'In a rift'] as const;
/** Steps of the slider through the ages, million years. */
const STEP = 10;
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const whole = (x: number) => Math.round(x).toLocaleString('en');

export function belowMaps({ globe, radiusM }: Known): WorldMap[] {
  const c = globe?.crust; if (!c) return [];
  const km = radiusM / 1e3, count = c.plates.length / PLATE_ROW, near = (d: V3) => plateNode(c.n, d), sea = (d: V3) => c.floorAge[near(d)]! >= 0;
  /** mm a year to the east and north. */
  const way = (d: V3): [number, number] => { const o = c.plate[near(d)]! * PLATE_ROW, v = cross([c.plates[o]!, c.plates[o + 1]!, c.plates[o + 2]!], d), e = eastOf(d), n = cross(d, e); return [dot(v, e) * km, dot(v, n) * km]; };
  let fastest = 0; for (let i = 0; i < count; i++) if (c.plates[i * PLATE_ROW + 6]! > 0) fastest = Math.max(fastest, Math.hypot(c.plates[i * PLATE_ROW]!, c.plates[i * PLATE_ROW + 1]!, c.plates[i * PLATE_ROW + 2]!) * km);
  const edges = { names: EDGES, *all(at = 0): Iterable<Edge> { if (at) return; for (let o = 0; o < c.edges.length; o += EDGE_ROW) yield { from: [c.edges[o]!, c.edges[o + 1]!, c.edges[o + 2]!], to: [c.edges[o + 3]!, c.edges[o + 4]!, c.edges[o + 5]!], kind: c.edges[o + 6]! - 1 }; } };
  const spots = { names: FIRES, *all(): Iterable<Spot> { for (let o = 0; o < c.vents.length; o += VENT_ROW) { const v = c.vents, age = v[o + 3]!; if (v[o + 5]! > 1 || age > 5) continue; const at: V3 = [v[o]!, v[o + 1]!, v[o + 2]!]; yield { at, kind: v[o + 5] === 0 ? 0 : c.edge[near(at)] === 1 ? 2 : 1, says: `Volcano, ${age < .1 ? 'active' : `${age.toFixed(1)} million years old`}` }; } } };
  const amount = (id: string, name: string, unit: string, read: (d: V3) => number, high: number, more: Partial<WorldMap> = {}): WorldMap => ({ id, name, group: 'Below', unit, read, scale: { of: 'amount', low: 0, high }, ...more });
  const out: WorldMap[] = [];
  if (count > 1) {
    const oldest = c.ages.list[0]?.ago ?? 0, steps = Math.floor(oldest / STEP), names = ['Now', ...Array.from({ length: steps }, (_, i) => `${(i + 1) * STEP} million years ago`)];
    out.push({ id: 'plates', name: 'Plates', group: 'Below', unit: 'mm a year', scale: { of: 'regions', count }, read: (d, at = 0) => at ? atAge(c, d, at * STEP).plate : c.plate[near(d)]!, way: (d, at = 0) => at ? [0, 0] : way(d), fastest, edges, along: { of: 'age', names, first: 0 },
      says: (d, at = 0) => { if (at) return atAge(c, d, at * STEP).h > -1500 ? 'Land or shelf' : 'Deep sea'; const i = near(d), e = c.edge[i]!; return e && c.edgeKm[i]! < 150 ? `${EDGES[e - 1]} plates, ${whole(c.speed[i]!)} mm a year` : `Moves ${whole(Math.hypot(...way(d)))} mm a year`; } });
    out.push({ id: 'active', name: 'Active regions', group: 'Below', unit: '', scale: { of: 'kinds', names: ['Quiet', 'New sea floor', 'Land pulling apart', 'Sea floor sinking', 'Mountains folding', 'Plates sliding'] }, edges, read: d => { const i = near(d), e = c.edge[i]!; if (!e || c.edgeKm[i]! > (e === 2 ? 250 : 80)) return 0; return e === 1 ? sea(d) ? 1 : 2 : e === 3 ? 5 : c.built[i]! < 10 && !sea(d) ? 4 : 3; } });
    out.push({ ...amount('quakes', 'Earthquakes', 'of magnitude 5 or more a year, in 100 by 100 km', d => readAt(c.quakes, c.n, d), 1), scale: { of: 'amount', low: 1e-4, high: .1, log: true } });
    out.push(amount('floor-age', 'Age of the sea floor', 'million years', d => sea(d) ? readAt(c.floorAge, c.n, d) : NaN, 200));
    out.push(amount('folded', 'Since the land was folded', 'million years', d => sea(d) ? NaN : Math.min(readAt(c.built, c.n, d), 500), 500));
  }
  out.push({ ...amount('fires', 'Volcanoes and hot spots', 'm', d => readAt(c.h, c.n, d), 1), scale: { of: 'shore', low: -6000, high: 6000 }, spots });
  out.push(amount('crust', 'Crust thickness', 'km', d => readAt(c.thickKm, c.n, d) + 7 * Number(sea(d)), 70));
  out.push(amount('heat', 'Heat from below', 'mW/m²', d => 1e3 * readAt(c.heat, c.n, d), 200));
  return out;
}
addMaps(belowMaps);
