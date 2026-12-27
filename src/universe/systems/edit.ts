/**
 * Changes to a system that came from a seed, small enough for a link: {"B1.orbit.e": 0.2, "B1.name": "Home", "-B2": 1}. A path is a body's, pair's or
 * belt's id and a field; "-id" takes a body away with all that goes round it; "+id" puts one there. The record is made again from the seed and these, so the same link gives
 * the same system everywhere. What a person may turn is listed by `values`, with its unit and bounds.
 */
import * as det from '../det';
import { AU, DAY, EARTH_KG, EARTH_M, SUN_KG, SUN_M, bodyOf, pairOf, periodOf, massOf, starsUnder, luminosity, type Body, type StarSystem } from './record';
import { balance, dwarf } from './bodies';
import { DISCS, settleHole } from './stars/hole';

export type Edits = Record<string, number | string>;
export interface UnplacedEdit { path: string; value: number | string; why: string }
export interface Value { path: string; name: string; unit: string; /** as shown: the record's number over `scale` */ value: number | string; scale: number; range?: [number, number]; /** Steps by ratios. */ log?: boolean }

// source: share of sunlight a world of each make sends back, as universe/systems/air/planet.ts draws them.
const REFLECTS = { giant: .34, neptune: .3, cloud: .65, sea: .29, ice: .5, rock: .15, soot: .04, star: 0, hole: 0 } as const;
const DEG = Math.PI / 180, MAKES = ['rock', 'ice', 'sea', 'cloud', 'neptune', 'giant', 'soot'];
type Rule = [name: string, unit: string, scale: number, lo: number, hi: number, log?: boolean];
const ORBIT: Record<string, Rule> = { 'orbit.a': ['Distance', 'AU', AU, 1e-5, 2e4, true], 'orbit.e': ['Ovalness', '', 1, 0, .99], 'orbit.inc': ['Tilt of the orbit', '°', DEG, 0, 180], 'orbit.node': ['Crossing point', '°', DEG, 0, 360], 'orbit.peri': ['Nearest point', '°', DEG, 0, 360], 'orbit.phase': ['Place at zero hour', 'turns', 1, 0, 1] };
const STAR: Record<string, Rule> = { mass: ['Mass', 'Suns', SUN_KG, .05, 100, true], radius: ['Radius', 'Suns', SUN_M, .005, 2000, true], temperature: ['Surface', 'K', 1, 1500, 60000, true] };
const HOLE: Record<string, Rule> = { mass: ['Mass', 'Suns', SUN_KG, 3, 1e11, true], 'fed.eddington': ['Feeding rate', '% of the limit', .01, 1e-4, 1, true] };
const BALL: Record<string, Rule> = { mass: ['Mass', 'Earths', EARTH_KG, 1e-14, 5000, true], radius: ['Radius', 'Earths', EARTH_M, 1e-5, 25, true], air: ['Air', 'bar', 1e5, 0, 1e3] };
const TURNING: Record<string, Rule> = { day: ['Turns in', 'hours', 3600, .5, 1e5, true], tilt: ['Tilt of the pole', '°', DEG, 0, 180], lean: ['Direction of that tilt', '°', DEG, 0, 360] };
const RING: Record<string, Rule> = { 'ring.inner': ['Ring from', 'radii', 0, 1.02, 50], 'ring.outer': ['Ring to', 'radii', 0, 1.05, 60], 'ring.depth': ['Ring depth', '', 1, 0, 10], 'ring.ice': ['Ice in the ring', '', 1, 0, 1] };
const WORDS = new Set(['name', 'make', 'locked', 'fed.disc']);

export const isAddedBodyId = (id: string) => /#[1-9]\d*$/.test(id);
const SUN = '(?:[A-F](?:#[1-9]\\d*(?!\\d))?){1,6}', NUMBER = '(?:[1-9]\\d?|#[1-9]\\d*)';
const PLANET = new RegExp(`^(${SUN})${NUMBER}$`), MOON = new RegExp(`^(${SUN}${NUMBER})-(?:[a-p]|#[1-9]\\d*)$`), BELT = new RegExp(`^(${SUN})~${NUMBER}$`);
export function hangsOn(x: string, a: string): boolean {
  if (x === a) return false;
  if (x.startsWith(a + '-') || x.startsWith(a + '~')) return true;
  return /^B#[1-9]\d*$/.test(a) && new RegExp(a + '(?!\\d)').test(x);
}

export function fieldRefusal(field: string, v: unknown): string | undefined {
  if (field === 'name') return typeof v === 'string' && v.length > 0 && v.length <= 40 && ![...v].some(c => c < ' ') ? undefined : 'not a name';
  if (field === 'make') return typeof v === 'string' && MAKES.includes(v) ? undefined : 'not something a world is made of';
  if (field === 'fed.disc') return typeof v === 'string' && Object.hasOwn(DISCS, v) ? undefined : 'not a sort of disc';
  if (field === 'locked') return v === 'yes' || v === 'no' ? undefined : 'not yes or no';
  const all = [STAR, HOLE, BALL, ORBIT, TURNING, RING].flatMap(t => Object.hasOwn(t, field) ? [t[field]!] : []);
  if (!all.length) return 'no such value';
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'not a number';
  return all.some(([, , scale, lo, hi]) => scale ? v / scale >= lo * (1 - 1e-9) && v / scale <= hi * (1 + 1e-9) : v > 0 && v < 1e12) ? undefined : 'out of its range';
}
function rules(b: Body): Record<string, Rule> {
  if (b.make === 'hole') return { ...HOLE, tilt: TURNING.tilt!, lean: TURNING.lean! };
  const out = { ...(b.kind === 'star' ? STAR : BALL), ...(b.orbit ? ORBIT : {}), ...TURNING };
  if (b.kind === 'planet' || b.kind === 'dwarf') for (const [k, r] of Object.entries(RING)) out[k] = r[2] ? r : [r[0], r[1], b.radius, r[3], r[4]];
  return out;
}
const planetNumber = (p: Body) => /(\d+)$/.exec(p.name)?.[1] ?? /(\d+)$/.exec(p.id)?.[1] ?? '';
function addable(s: StarSystem, id: string, v: unknown): boolean {
  if (bodyOf(s, id) || s.belts.some(b => b.id === id) || s.bodies.length > 80) return false;
  const planet = PLANET.exec(id), moon = MOON.exec(id), belt = BELT.exec(id), sun = (h: string) => !!pairOf(s, h) || bodyOf(s, h)?.kind === 'star';
  if (planet) return v === 'planet' && sun(planet[1]!);
  if (moon) return (v === 'moon' || v === 'twin') && bodyOf(s, moon[1]!)?.kind === 'planet';
  if (belt) return typeof v === 'number' && v > 1e-3 * AU && v < 2e4 * AU && sun(belt[1]!);
  return (id === 'B' || /^B#[1-9]\d*$/.test(id)) && v === 'star' && !s.spec.fed && s.bodies.filter(b => b.kind === 'star').length === 1;
}
/** Puts it there as something plain: a rock like the Earth, a moon of its planet, a star half as heavy. All its numbers can be turned afterwards. */
function add(s: StarSystem, id: string, v: number | string): void {
  const orbit = (a: number, like?: { inc: number; node: number }) => ({ a, e: 0, inc: like?.inc ?? 0, node: like?.node ?? 0, peri: 0, phase: (s.bodies.length + s.belts.length) * .381966 % 1 });
  const body = (b: Partial<Body> & Pick<Body, 'kind' | 'make' | 'mass' | 'radius' | 'name'>): Body => ({ id, about: null, orbit: null, temperature: 0, day: DAY, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 0, air: 0, ...b });
  if (id === 'B' || id.startsWith('B#')) {
    const a = s.bodies.find(b => b.kind === 'star')!, m = Math.max(.08, .5 * a.mass / SUN_KG), d = dwarf(m); if (a.name === 'Star') a.name = 'Star A';
    s.bodies.push(body({ kind: 'star', make: 'star', name: 'Star B', mass: m * SUN_KG, radius: d.radius * SUN_M, temperature: d.temperature, warmth: d.temperature, day: 25 * DAY }));
    s.pairs.push({ id: a.id + id, members: [a.id, id], about: null, orbit: orbit(100 * AU) }); return;
  }
  const about = id.includes('~') ? id.split('~')[0]! : id.includes('-') ? id.split('-')[0]! : id.replace(/(?:#\d+|[1-9]\d?)$/, '');
  if (id.includes('~')) { const a = v as number, cold = a > 10 * AU; s.belts.push({ id, name: cold ? 'Ice belt' : 'Rock belt', about, inner: .86 * a, outer: 1.14 * a, thick: .1, inc: 0, node: 0, mass: 3e21, ice: cold ? .5 : .05 }); return; }
  if (id.includes('-')) {
    const p = bodyOf(s, about)!, share = v === 'twin' ? .6 : .0123, moons = s.bodies.filter(b => b.about === about).length;
    s.bodies.push(body({ kind: 'moon', make: p.warmth < 170 ? 'ice' : 'rock', name: `Moon ${planetNumber(p)}${'abcdefghijklmnopqrstuvwxyz'[moons % 26]}`, about, mass: share * Math.min(p.mass, 20 * EARTH_KG), radius: det.cbrt(share) * Math.min(p.radius, 2.5 * EARTH_M), orbit: orbit(10 * p.radius), warmth: p.warmth, locked: true })); return;
  }
  const kin = s.bodies.find(b => b.about === about && b.kind === 'planet')?.orbit;
  s.bodies.push(body({ kind: 'planet', make: 'rock', name: 'Planet ' + (1 + Math.max(0, ...s.bodies.filter(b => b.kind === 'planet').map(b => Number(planetNumber(b)) || 0))), about, mass: EARTH_KG, radius: EARTH_M, orbit: orbit(AU, kin ?? undefined), tilt: .4, air: 1e5 }));
}
const read = (o: object, path: string): unknown => path.split('.').reduce<unknown>((x, k) => (x as Record<string, unknown> | undefined)?.[k], o);

function addOrder(ids: string[]): string[] {
  const rank = (id: string) => id === 'B' || /^B#\d+$/.test(id) ? 0 : id.includes('-') ? 2 : id.includes('~') ? 3 : 1;
  return ids.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, 'en', { numeric: true }));
}
export function seedValue(from: StarSystem, path: string): number | string | undefined {
  if (!path || path[0] === '+' || path[0] === '-') return undefined;
  const id = path.split('.')[0]!, field = path.slice(id.length + 1), b = bodyOf(from, id), of = b ?? pairOf(from, id);
  if (!of || !field) return undefined;
  if (field === 'name' || field === 'make') return b?.[field];
  if (field === 'locked') return b?.locked ? 'yes' : 'no';
  if (field === 'fed.disc') return b?.fed ? b.fed.disc ?? 'thin' : undefined;
  if (!Object.hasOwn(b ? rules(b) : ORBIT, field)) return undefined;
  return Number(read(of, field) ?? 0);
}
export const withAdds = (from: StarSystem, edits: Edits): StarSystem => applyEdits(from, Object.fromEntries(Object.entries(edits).filter(([k]) => k[0] === '+'))).system;

/** Everything of one body, or of a pair's orbit, that can be changed. */
export function values(s: StarSystem, id: string): Value[] {
  const b = bodyOf(s, id), p = pairOf(s, id), of = b ?? p;
  if (!of) return [];
  const list = Object.entries(b ? rules(b) : ORBIT).map(([path, [name, unit, scale, lo, hi, log]]): Value => ({ path: `${id}.${path}`, name, unit, scale, range: [lo, hi], log, value: Number(read(of, path) ?? 0) / scale }));
  return b ? [{ path: `${id}.name`, name: 'Name', unit: '', scale: 1, value: b.name }, ...(b.kind === 'star' ? [] : [{ path: `${id}.make`, name: 'Made of', unit: '', scale: 1, value: b.make } as Value]), ...(b.fed ? [{ path: `${id}.fed.disc`, name: 'Disc', unit: '', scale: 1, value: b.fed.disc ?? 'thin' } as Value] : []), ...list] : list;
}
/** Is this path and number one that `edited` takes? Links are data from outside. */
export function allowed(s: StarSystem, path: string, v: unknown): boolean {
  const sign = path[0], id = path.replace(/^-/, '').split('.')[0]!, field = path.slice(id.length + 1), b = bodyOf(s, id);
  if (sign === '-') return (!!b && b.kind !== 'star') || s.belts.some(x => x.id === id);
  if (sign === '+') return addable(s, path.slice(1), v);
  if (!b && !pairOf(s, id)) return false;
  if (WORDS.has(field)) return !!b && typeof v === 'string' && (field === 'name' ? v.length > 0 && v.length <= 40 && ![...v].some(c => c < ' ') : field === 'make' ? b.kind !== 'star' && MAKES.includes(v) : field === 'fed.disc' ? !!b.fed && Object.hasOwn(DISCS, v) : v === 'yes' || v === 'no');
  const own = b ? rules(b) : ORBIT, r = Object.hasOwn(own, field) ? own[field] : undefined;
  return !!r && typeof v === 'number' && Number.isFinite(v) && v / r[2] >= r[3] * (1 - 1e-9) && v / r[2] <= r[4] * (1 + 1e-9);
}

function describeUnplaced(s: StarSystem, path: string): string {
  const sign = path[0], id = path.replace(/^[-+]/, '').split('.')[0]!;
  if (sign === '-') return bodyOf(s, id)?.kind === 'star' ? `Star ${id} cannot be removed` : `Body ${id} is no longer in this system`;
  if (sign === '+') return `Cannot place ${id} in this system`;
  if (!bodyOf(s, id) && !pairOf(s, id)) return `Body ${id} is no longer in this system`;
  return `Change ${path} does not fit this body`;
}

export function applyEdits(from: StarSystem, edits: Edits): { system: StarSystem; unplaced: UnplacedEdit[] } {
  if (!Object.keys(edits).length) return { system: from, unplaced: [] };
  let s: StarSystem = structuredClone(from);
  const keys = Object.keys(edits), adds = addOrder(keys.filter(k => k[0] === '+').map(k => k.slice(1))).map(id => '+' + id);
  const paths = [...adds, ...keys.filter(k => k[0] === '-').sort(), ...keys.filter(k => k[0] !== '+' && k[0] !== '-').sort()], taken: string[] = [], takenSet = new Set<string>(), unplaced: UnplacedEdit[] = [];
  const away: string[] = [], isAway = (id: string) => away.some(a => a === id || hangsOn(id, a));
  for (const path of paths) {
    if (path[0] === '-' ? isAway(path.slice(1)) : isAway(path.replace(/^\+/, '').split('.')[0]!)) continue;
    if (!allowed(s, path, edits[path])) {
      unplaced.push({ path, value: edits[path]!, why: describeUnplaced(s, path) });
      continue;
    }
    taken.push(path);
    takenSet.add(path);
    if (path[0] === '-') {
      const id = path.slice(1);
      if (s.belts.some(b => b.id === id)) { away.push(id); s = { ...s, belts: s.belts.filter(b => b.id !== id) }; continue; }
      const gone = new Set([id]);
      for (let grew = true; grew;) { grew = false; for (const b of s.bodies) if (b.about && gone.has(b.about) && !gone.has(b.id)) { gone.add(b.id); grew = true; } }
      away.push(...gone);
      s = { ...s, bodies: s.bodies.filter(b => !gone.has(b.id)) };
      continue;
    }
    if (path[0] === '+') { add(s, path.slice(1), edits[path]!); continue; }
    const id = path.split('.')[0]!, keys = path.slice(id.length + 1).split('.'), of = (bodyOf(s, id) ?? pairOf(s, id)) as unknown as Record<string, unknown>;
    if (keys[0] === 'ring' && !of.ring) of.ring = { inner: 1.3 * (of.radius as number), outer: 2.2 * (of.radius as number), depth: .5, ice: .9, seed: s.spec.seed & 65535 };
    const last = keys.pop()!, to = keys.reduce((x, k) => x[k] as Record<string, unknown>, of);
    to[last] = last === 'locked' ? edits[path] === 'yes' : edits[path];
    // To turn by hand is to turn freely.
    if (last === 'day') of.locked = false;
  }
  let starMassChanged = false;
  for (const b of s.bodies) {
    if (b.kind === 'star' && b.make === 'star' && !b.gone && !b.compact && takenSet.has(b.id + '.mass')) {
      starMassChanged = true;
      const seeded = bodyOf(from, b.id), m0 = (seeded?.mass ?? .5 * SUN_KG) / SUN_KG, was = dwarf(m0), now = dwarf(b.mass / SUN_KG);
      if (!takenSet.has(b.id + '.radius')) b.radius = seeded ? seeded.radius * (now.radius / was.radius) : now.radius * SUN_M;
      if (!takenSet.has(b.id + '.temperature')) b.temperature = b.warmth = seeded ? seeded.temperature * (now.temperature / was.temperature) : now.temperature;
    }
  }
  const warmthChanged = starMassChanged || taken.some(p => p[0] === '+' || /\.(orbit\.a|orbit\.e|temperature|radius|make)$/.test(p));
  for (const b of s.bodies) {
    if (b.fed) settleHole(b);
    if (!b.orbit || !b.about) continue;
    if (b.ring && b.ring.outer <= b.ring.inner) b.ring.outer = 1.01 * b.ring.inner;
    if (b.locked) b.day = periodOf(s, b.id);
    let up: Body = b;
    for (let k = 0; k < 8 && up.about && bodyOf(s, up.about) && bodyOf(s, up.about)!.kind !== 'star'; k++) up = bodyOf(s, up.about)!;
    if (warmthChanged) {
      const lit = (of: StarSystem, world: Body, sun: Body) => balance(starsUnder(of, sun.about!).reduce((a, x) => a + luminosity(x), 0) / 3.828e26, sun.orbit!.a / AU, REFLECTS[world.make], sun.orbit!.e);
      const seeded = bodyOf(from, b.id);
      let top = seeded;
      for (let k = 0; k < 8 && top?.about && bodyOf(from, top.about) && bodyOf(from, top.about)!.kind !== 'star'; k++) top = bodyOf(from, top.about);
      const now = lit(s, b, up);
      b.warmth = seeded && top?.orbit && top.about ? seeded.warmth * (now / lit(from, seeded, top)) : Number(now.toPrecision(4));
    }
  }
  return { system: s, unplaced };
}
export const edited = (from: StarSystem, edits: Edits): StarSystem => applyEdits(from, edits).system;
/** Edits from a link: only plain numbers and short words, at most 400 of them. */
export function readEdits(x: unknown): Edits {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return {};
  return Object.fromEntries(Object.entries(x).filter(([k, v]) => k.length < 48 && (typeof v === 'number' && Number.isFinite(v) || typeof v === 'string' && v.length <= 40)).slice(0, 400)) as Edits;
}
/** Days a body needs to come round: for the lists. */
export const yearOf = (s: StarSystem, id: string) => periodOf(s, id) / DAY;
export const weight = massOf;
