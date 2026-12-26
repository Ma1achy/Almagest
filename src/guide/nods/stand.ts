/**
 * Where the small finds stand in the made universe: the old rule (rule.ts) asked with a system's seed and a body's name, and the body's own facts. The same world has the same find for everybody.
 * A find becomes one laid record on its world; where on the ground is sought by the kind that makes it, which knows the heights (`site`).
 */
import type { LaidRecord } from '../../engine/body/scene';
import homes from './homes.json';
import { orbitWay } from '../../engine/way';
import { makeSystem } from '../../universe/systems/make';
import { gravity, type Body, type StarSystem } from '../../universe/systems/record';
import type { Planet } from '../../kinds/planet/living/record';
import { PICTURES, TOO_LARGE } from '../../makers/made/pictures';
import type { GroundPoint } from '../../engine/fields/index';
import { SECOND, type Moment } from '../../universe/clock';
import { all, draw, home, nodAt, spot, type Host, type Nod } from './rule';

type V3 = [number, number, number];
/** Which can stand on any world: those of land, shore and what is underfoot. Not among them, and open by address alone: what takes a whole world or goes round an empty point, what stands on a small body, what a vanished people left, and one too large for a page. */
const SCALES = new Set(['land', 'shore', 'hand', 'under a stone']);
const LINES = new Map(PICTURES.flatMap(([, line]) => { const w = line.split(' '); return w[0] === 'finds' ? [[w[1]!, line] as const] : []; }));
let some: Nod[] | null = null;
const standing = (): Nod[] => some ??= all().filter(n => !n.one && SCALES.has(n.scale) && LINES.has(n.id) && !TOO_LARGE.includes(n.id));
/** Seed of the one universe's finds: a system's own seed tells universes apart. */
const SEED = 1;

/** The ones of a kind that have a home: the system that opens as `system:` and its number, and there a world, or a way of their own round its sun. homes.json is written by tests/unit/nods/stand.test.ts (NOD_HOMES=1) from the old rule's walk. */
interface Home { seed: number; /** A world of it; none: it goes round the sun. */ body?: string }
const HOMES = homes as Readonly<Record<string, Home>>;
export const LONE = ['ladder', 'bead', 'teapot', 'far-garden', 'three-hearths'] as const;
/** The system that opens by a number (ui/engine.ts loadScene). */
export const numbered = (seed: number): StarSystem => makeSystem({ seed, mass: 1, age: 4.6, metals: 0 });
/** The first in the old rule's row of candidates that fits: a system by its number, and one of its worlds. */
export function walk(id: (typeof LONE)[number], planetOf: (s: StarSystem, b: Body) => Planet | null): Home | null {
  const n = all().find(x => x.id === id)!; let found: Home | null = null;
  // A little rock that one walks round in a minute needs no more than a sun.
  home(SEED, n, (_, r) => {
    const seed = Math.floor(r('system') * 1e9), s = numbered(seed), l = s.bodies.filter(b => b.kind === 'planet'), b = l[Math.floor(r('body') * l.length)];
    if (!n.on.includes('world')) { found = { seed }; return { address: `${seed}`, kind: n.on[0]!, facts: { planets: l.length } }; }
    if (!b) return null; found = { seed, body: b.id }; return hostOf(s, b, planetOf(s, b));
  });
  return found;
}
const AU_M = 1.495978707e11;
/** What goes round the sun of a system by itself: the pot in the gap after the third planet, the garden past the last, the rock with the hearths where it is warm. Seen from the system's own frame. */
export function lonely(s: StarSystem, near: string, flip: (v: readonly number[]) => readonly [number, number, number]): LaidRecord[] {
  return LONE.flatMap((id): LaidRecord[] => {
    const h = HOMES[id]; if (!h || h.body || h.seed !== s.spec.seed) return [];
    const l = s.bodies.filter(b => b.kind === 'planet' && b.orbit).sort((x, y) => x.orbit!.a - y.orbit!.a), about = l[0]?.about ?? s.bodies[0]!.id, u = (q: string) => draw(SEED, q, id, String(s.spec.seed));
    const a = id === 'teapot' && l.length > 3 ? Math.sqrt(l[2]!.orbit!.a * l[3]!.orbit!.a) : id === 'far-garden' && l.length ? 1.6 * l.at(-1)!.orbit!.a : 1.3 * AU_M;
    return [{ kind: 'made-thing', line: LINES.get(id)!, body: near, alone: true, offset: [0, 0, 0], turn: [0, 0, 0, 1], way: orbitWay(s, about, { a, e: 0, inc: 0.05 * u('tilt'), node: 2 * Math.PI * u('node'), peri: 0, phase: u('phase') }, flip, 'stars') }];
  });
}

/** Facts of a body in the words of the records: bars, C, share under sea. `planet`: as the engine draws it, where it is a living one. */
export function hostOf(s: StarSystem, b: Body, planet: Planet | null): Host {
  const suns = s.bodies.filter(x => x.kind === 'star'), main = suns[0], T = b.warmth - 273.15, bar = b.air / 1e5, sea = planet ? planet.water : 0, alive = !!planet && !planet.giant && sea > 0 && T > -5 && T < 50;
  return { address: `${s.spec.seed}/${b.id}`, kind: 'world', facts: { T, air: bar, g: gravity(b), sea, airless: bar < 1e-3, ice: b.make === 'ice' || !!planet && T < -8 && sea > 0, sand: !!planet && T > 10 && sea < 0.1, life: alive ? 'plants' : 'none', suns: suns.length, moons: s.bodies.filter(x => x.kind === 'moon' && x.about === b.id).length,
    ...main && main.radius > 5 * 6.957e8 && main.temperature < 5300 ? { star_type: 'red giant' } : {} } };
}
const kept = new WeakMap<Body, Nod | null>();
/** The find of a world with ground, or null. */
export function nodOn(s: StarSystem, b: Body, planet: Planet | null): Nod | null {
  let n = kept.get(b); if (n === undefined) { const own = LONE.find(id => HOMES[id]?.body === b.id && HOMES[id]!.seed === s.spec.seed); kept.set(b, n = own ? all().find(x => x.id === own)! : b.make === 'rock' || b.make === 'ice' || b.make === 'sea' ? nodAt(SEED, hostOf(s, b, planet), standing()) : null); }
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
  // In the open sea, with its foot at the water.
  if (n.scale === 'sea') { const d = spot(SEED, n, find.address, d => !dry([...d]), 48); return d && { dir: d, height: g.water(at(d))!, heading }; }
  if (n.scale !== 'shore') { const d = spot(SEED, n, find.address, d => even([...d]), 48); return d && { dir: d, height: g.height(at(d)), heading }; }
  let wet: V3 | null = null, land: V3 | null = null; spot(SEED, n, find.address, d => { if (dry([...d])) land ??= [...d]; else wet ??= [...d]; return !!wet && !!land; }, 32);
  if (!wet || !land) return null;
  let a: V3 = wet, b: V3 = land; while (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * radiusM > 1) { const m = unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]]); if (dry(m)) b = m; else a = m; }
  return { dir: b, height: g.height(at(b)), heading };
}

/** Stones that come nearer: a step each night at one second of it, by the clock alone, so that waiting, jumping and going back agree. After so many nights the lake has been wet again and they lie as at first (OURS). */
const NIGHTS = 48n, DAY = 86400n * SECOND;
/** What the maker is asked at a moment: the line of a find that changes with the days has their number. */
export function lineAt(l: Pick<LaidRecord, 'line' | 'find'>, t: Moment): string {
  if (!l.line.startsWith('finds slow-stones')) return l.line;
  const x = t - BigInt(Math.floor(draw(SEED, 'phase', 'slow-stones', l.find?.address ?? '') * 86400)) * SECOND, n = (x - ((x % DAY) + DAY) % DAY) / DAY, days = ((n % NIGHTS) + NIGHTS) % NIGHTS;
  return days ? `${l.line} days=${days}` : l.line;
}
