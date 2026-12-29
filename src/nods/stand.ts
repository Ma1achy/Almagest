/**
 * Where the small finds stand in the made universe: the old rule (rule.ts) asked with a system's seed and a body's name, and the body's own facts. The same world has the same find for everybody.
 * A find becomes one laid record on its world; where on the ground is sought by the kind that makes it, which knows the heights (`site`).
 */
import type { LaidRecord } from '../photometric/body/scene';
import { gravity, type Body, type StarSystem } from '../universe/systems/record';
import type { Planet } from '../photometric/body/living/record';
import { PICTURES } from '../made/pictures';
import type { GroundPoint } from '../engine/fields/index';
import { all, draw, nodAt, spot, type Host, type Nod } from './rule';

type V3 = [number, number, number];
/** Which can stand on a world as it is made: those of land, shore and what is underfoot. Not yet: what hangs in space or takes a whole world, what goes round a small body, one of a kind, and one too large for a page. */
const SCALES = new Set(['land', 'shore', 'hand', 'under a stone']), TOO_LARGE = new Set(['two-fell']);
const LINES = new Map(PICTURES.flatMap(([, line]) => { const w = line.split(' '); return w[0] === 'finds' ? [[w[1]!, line] as const] : []; }));
let some: Nod[] | null = null;
const standing = (): Nod[] => some ??= all().filter(n => !n.one && SCALES.has(n.scale) && LINES.has(n.id) && !TOO_LARGE.has(n.id));
/** Seed of the one universe's finds: a system's own seed tells universes apart. */
const SEED = 1;

/** Facts of a body in the words of the records: bars, C, share under sea. `planet`: as the engine draws it, where it is a living one. */
export function hostOf(s: StarSystem, b: Body, planet: Planet | null): Host {
  const suns = s.bodies.filter(x => x.kind === 'star'), main = suns[0], T = b.warmth - 273.15, bar = b.air / 1e5, sea = planet ? planet.water : 0, alive = !!planet && !planet.giant && sea > 0 && T > -5 && T < 50;
  return { address: `${s.spec.seed}/${b.id}`, kind: 'world', facts: { T, air: bar, g: gravity(b), sea, airless: bar < 1e-3, ice: b.make === 'ice' || !!planet && T < -8 && sea > 0, sand: !!planet && T > 10 && sea < 0.1, life: alive ? 'plants' : 'none', suns: suns.length, moons: s.bodies.filter(x => x.kind === 'moon' && x.about === b.id).length,
    ...main && main.radius > 5 * 6.957e8 && main.temperature < 5300 ? { star_type: 'red giant' } : {} } };
}
const kept = new WeakMap<Body, Nod | null>();
/** The find of a world with ground, or null. */
export function nodOn(s: StarSystem, b: Body, planet: Planet | null): Nod | null {
  let n = kept.get(b); if (n === undefined) kept.set(b, n = b.make === 'rock' || b.make === 'ice' || b.make === 'sea' ? nodAt(SEED, hostOf(s, b, planet), standing()) : null);
  return n;
}
/** Its record on the world, to be set down where `site` finds a place. */
export const laidOn = (s: StarSystem, b: Body, n: Nod): LaidRecord => ({ kind: 'made-thing', line: LINES.get(n.id)!, body: b.id, offset: [b.radius, 0, 0], turn: [0, 0, 0, 1], find: { id: n.id, address: `${s.spec.seed}/${b.id}` } });

/** What the ground says: m over the zero of the body, and the level of the water there or null. */
export interface Ground { height(p: GroundPoint): number; water(p: GroundPoint): number | null }
const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
/** Steepest rise, over the width of the find, on which it is set down. */
const LEVEL = 0.06;
/**
 * A place for a find: a direction, m over the zero and the way it is turned, radians. On land: even and dry ground, the first of a fixed row. On a shore: between a wet and a dry direction, halved until the line is found.
 * Null: the world has no such place, and the find stays away.
 */
export function site(find: { id: string; address: string }, body: string, radiusM: number, g: Ground): { dir: V3; height: number; heading: number } | null {
  const n = all().find(x => x.id === find.id); if (!n) return null;
  const at = (dir: V3): GroundPoint => ({ body, dir, radiusM }), wide = Math.min(60, Math.max(2, n.size_m)), heading = draw(SEED, 'heading', n.id, find.address) * 2 * Math.PI, dry = (d: V3) => g.water(at(d)) === null;
  const even = (d: V3): boolean => {
    if (!dry(d)) return false;
    const e = unit(Math.abs(d[2]) < 0.9 ? [-d[1], d[0], 0] : [0, -d[2], d[1]]), f: V3 = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]], z = g.height(at(d)), k = wide / radiusM;
    return ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).every(([a, b]) => Math.abs(g.height(at(unit([d[0] + k * (a * e[0] + b * f[0]), d[1] + k * (a * e[1] + b * f[1]), d[2] + k * (a * e[2] + b * f[2])]))) - z) < LEVEL * wide);
  };
  if (n.scale !== 'shore') { const d = spot(SEED, n, find.address, d => even([...d]), 48); return d && { dir: d, height: g.height(at(d)), heading }; }
  let wet: V3 | null = null, land: V3 | null = null; spot(SEED, n, find.address, d => { if (dry([...d])) land ??= [...d]; else wet ??= [...d]; return !!wet && !!land; }, 32);
  if (!wet || !land) return null;
  let a: V3 = wet, b: V3 = land; while (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * radiusM > 1) { const m = unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]]); if (dry(m)) b = m; else a = m; }
  return { dir: b, height: g.height(at(b)), heading };
}
