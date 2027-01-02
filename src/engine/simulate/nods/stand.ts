import { astronomicalUnitM, solarRadiusM } from '../../../core/physics/constants';
import type { LaidRecord } from '../../../makers/shared/records/things';
import homes from './homes.json';
import { orbitWay } from '../../../makers/built/ways/way';
import { makeSystem } from '../../../universe/systems/make';
import { gravity, worldSeed, type Body, type StarSystem } from '../../../universe/systems/record';
import type { Planet } from '../../../makers/land/planet-sites/living/record';
import { planetFacts } from '../../../makers/land/planet-sites/living/of-body';
import { PICTURES, TOO_LARGE } from '../../../makers/built/made/pictures';
import type { GroundPoint } from '../../run/fields/index';
import { SECOND, type Moment } from '../../../universe/time/clock';
import { USUAL_UNIVERSE } from '../../../core/random/universe';
import { all, draw, home, nodAt, spot, type Host, type Nod } from './rule';

type V3 = [number, number, number];
const SCALES = new Set(['land', 'shore', 'hand', 'under a stone']);
const LINES = new Map(PICTURES.flatMap(([, line]) => { const w = line.split(' '); return w[0] === 'finds' ? [[w[1]!, line] as const] : []; }));
let some: Nod[] | null = null;
const standing = (): Nod[] => some ??= all().filter(n => !n.one && SCALES.has(n.scale) && LINES.has(n.id) && !TOO_LARGE.includes(n.id));
const seedIn = (address: string): number => Number(address.split('/')[0]);

interface Home { seed: number; body?: string }
const HOMES = homes as Readonly<Record<string, Home>>;
export const LONE = ['ladder', 'bead', 'teapot', 'far-garden', 'three-hearths'] as const;
type HostPlanet = Pick<Planet, 'water' | 'giant'>;
export const numbered = (seed: number): StarSystem => makeSystem({ seed, mass: 1, age: 4.6, metals: 0 });
export function walk(id: (typeof LONE)[number], planetOf: (s: StarSystem, b: Body) => HostPlanet | null, universe = USUAL_UNIVERSE): Home | null {
  const n = all().find(x => x.id === id)!; let found: Home | null = null;
  home(universe, n, (_, r) => {
    const seed = Math.floor(r('system') * 1e9), s = numbered(seed), l = s.bodies.filter(b => b.kind === 'planet'), b = l[Math.floor(r('body') * l.length)];
    if (!n.on.includes('world')) { found = { seed }; return { address: `${seed}`, kind: n.on[0]!, facts: { planets: l.length } }; }
    if (!b) return null; found = { seed, body: b.id }; return hostOf(s, b, planetOf(s, b));
  });
  return found;
}
const bare = (s: StarSystem, b: Body): HostPlanet | null => b.make === 'sea' ? planetFacts(s, b) : null;
const AU_M = astronomicalUnitM;
const walked = new Map<string, Home | null>();
export function homeOf(universe: number, id: (typeof LONE)[number], planetOf: (s: StarSystem, b: Body) => HostPlanet | null): Home | null {
  if (universe === USUAL_UNIVERSE) return HOMES[id] ?? null;
  const key = `${universe}/${id}`;
  if (!walked.has(key)) walked.set(key, walk(id, planetOf, universe));
  return walked.get(key)!;
}
export function lonely(s: StarSystem, near: string, flip: (v: readonly number[]) => readonly [number, number, number], universe = USUAL_UNIVERSE): LaidRecord[] {
  return LONE.flatMap((id): LaidRecord[] => {
    const h = homeOf(universe, id, bare); if (!h || h.body || h.seed !== s.spec.seed) return [];
    const l = s.bodies.filter(b => b.kind === 'planet' && b.orbit).sort((x, y) => x.orbit!.a - y.orbit!.a),
      about = l[0]?.about ?? s.bodies[0]!.id,
      u = (q: string) => draw(universe, q, id, String(s.spec.seed));
    const a = id === 'teapot' && l.length > 3 ? Math.sqrt(l[2]!.orbit!.a * l[3]!.orbit!.a) : id === 'far-garden' && l.length ? 1.6 * l.at(-1)!.orbit!.a : 1.3 * AU_M;
    return [{
      kind: 'made-thing',
      line: LINES.get(id)!,
      body: near,
      alone: true,
      offset: [0, 0, 0],
      turn: [0, 0, 0, 1],
      way: orbitWay(s, about, { a, e: 0, inc: 0.05 * u('tilt'), node: 2 * Math.PI * u('node'), peri: 0, phase: u('phase') }, flip, 'stars') }];
  });
}

export function hostOf(s: StarSystem, b: Body, planet: HostPlanet | null): Host {
  const suns = s.bodies.filter(x => x.kind === 'star'),
    main = suns[0],
    T = b.warmth - 273.15,
    bar = b.air / 1e5,
    sea = planet ? planet.water : 0,
    alive = !!planet && !planet.giant && sea > 0 && T > -5 && T < 50;
  return { address: `${s.spec.seed}/${b.id}`, kind: 'world', facts: { T, air: bar, g: gravity(b), sea, airless: bar < 1e-3,
    ice: b.make === 'ice' || !!planet && T < -8 && sea > 0, sand: !!planet && T > 10 && sea < 0.1, life: alive
      ? 'plants' : 'none', suns: suns.length, moons: s.bodies.filter(x => x.kind === 'moon' && x.about === b.id).length,
    ...main && main.radius > 5 * solarRadiusM && main.temperature < 5300 ? { star_type: 'red giant' } : {} } };
}
const kept = new WeakMap<Body, { universe: number; nod: Nod | null }>();
export function nodOn(s: StarSystem, b: Body, planet: HostPlanet | null, universe = USUAL_UNIVERSE): Nod | null {
  let n = kept.get(b);
  if (n === undefined || n.universe !== universe) {
    const own = LONE.find(id => HOMES[id] && homeOf(universe, id, bare)?.body === b.id && homeOf(universe, id, bare)!.seed === s.spec.seed);
    kept.set(b, n = { universe, nod: own ? all().find(x => x.id === own)! : b.make === 'rock' || b.make === 'ice' || b.make === 'sea' ? nodAt(worldSeed(s, b), hostOf(s, b, planet), standing()) : null });
  }
  return n.nod;
}
export const laidOn = (s: StarSystem, b: Body, n: Nod): LaidRecord => ({
  kind: 'made-thing',
  line: LINES.get(n.id)!,
  body: b.id,
  offset: [b.radius, 0, 0],
  turn: [0, 0, 0, 1],
  find: { id: n.id, address: `${s.spec.seed}/${b.id}` } });

export interface Ground { height(p: GroundPoint): number; water(p: GroundPoint): number | null }
const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };
const LEVEL = 0.06;
export function site(find: { id: string; address: string }, body: string, radiusM: number, g: Ground): { dir: V3; height: number; heading: number } | null {
  const n = all().find(x => x.id === find.id); if (!n) return null;
  const at = (dir: V3): GroundPoint => ({ body, dir, radiusM }),
    wide = Math.min(60, Math.max(2, n.size_m)),
    heading = draw(seedIn(find.address), 'heading', n.id, find.address) * 2 * Math.PI,
    dry = (d: V3) => g.water(at(d)) === null;
  const even = (d: V3): boolean => {
    if (!dry(d)) return false;
    const e = unit(Math.abs(d[2]) < 0.9 ? [-d[1], d[0], 0] : [0, -d[2], d[1]]),
      f: V3 = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]],
      z = g.height(at(d)),
      k = wide / radiusM;
    return ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).every(([a, b]) => Math.abs(g.height(at(unit([
      d[0] + k * (a * e[0] + b * f[0]),
      d[1] + k * (a * e[1] + b * f[1]),
      d[2] + k * (a * e[2] + b * f[2])
    ]))) - z) < LEVEL * wide);
  };
  if (n.scale === 'sea') { const d = spot(seedIn(find.address), n, find.address, d => !dry([...d]), 48); return d && { dir: d, height: g.water(at(d))!, heading }; }
  if (n.scale !== 'shore') { const d = spot(seedIn(find.address), n, find.address, d => even([...d]), 48); return d && { dir: d, height: g.height(at(d)), heading }; }
  let wet: V3 | null = null, land: V3 | null = null;
  spot(seedIn(find.address), n, find.address, d => { if (dry([...d])) land ??= [...d]; else wet ??= [...d];
  return !!wet && !!land; }, 32);
  if (!wet || !land) return null;
  let a: V3 = wet, b: V3 = land;
  while (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * radiusM > 1) { const m = unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]]);
  if (dry(m)) b = m; else a = m; }
  return { dir: b, height: g.height(at(b)), heading };
}

// source: ESTIMATE, nightly step cycle
const NIGHTS = 48n, DAY = 86400n * SECOND;
export function lineAt(l: Pick<LaidRecord, 'line' | 'find'>, t: Moment): string {
  if (!l.line.startsWith('finds slow-stones')) return l.line;
  const x = t - BigInt(Math.floor(draw(seedIn(l.find?.address ?? ''), 'phase', 'slow-stones', l.find?.address ?? '') * 86400)) * SECOND, n = (x - ((x % DAY) + DAY) % DAY) / DAY, days = ((n % NIGHTS) + NIGHTS) % NIGHTS;
  return days ? `${l.line} days=${days}` : l.line;
}
