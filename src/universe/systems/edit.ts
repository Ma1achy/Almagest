/**
 * Changes to a system that came from a seed, small enough for a link: {"B1.orbit.e": 0.2, "B1.name": "Home", "-B2": 1}. A path is a body's, pair's or
 * belt's id and a field; "-id" takes a body away with all that goes round it; "+id" puts one there. The record is made again from the seed and these, so the same link gives
 * the same system everywhere. What a person may turn is listed by `values`, with its unit and bounds.
 */
import { AU, DAY, EARTH_KG, EARTH_M, SUN_KG, SUN_M, bodyOf, pairOf, periodOf, massOf, starsUnder, luminosity, type Body, type StarSystem } from './record';
import { balance, dwarf } from './bodies';
import { DISCS, settleHole } from './hole';

export type Edits = Record<string, number | string>;
export interface Value { path: string; name: string; unit: string; /** as shown: the record's number over `scale` */ value: number | string; scale: number; range?: [number, number]; /** Steps by ratios. */ log?: boolean }

const DEG = Math.PI / 180, MAKES = ['rock', 'ice', 'sea', 'cloud', 'neptune', 'giant', 'soot'];
type Rule = [name: string, unit: string, scale: number, lo: number, hi: number, log?: boolean];
const ORBIT: Record<string, Rule> = { 'orbit.a': ['Distance', 'AU', AU, 1e-5, 2e4, true], 'orbit.e': ['Ovalness', '', 1, 0, .99], 'orbit.inc': ['Tilt of the orbit', '°', DEG, 0, 180], 'orbit.node': ['Crossing point', '°', DEG, 0, 360], 'orbit.peri': ['Nearest point', '°', DEG, 0, 360], 'orbit.phase': ['Place at zero hour', 'turns', 1, 0, 1] };
const STAR: Record<string, Rule> = { mass: ['Mass', 'Suns', SUN_KG, .05, 100, true], radius: ['Radius', 'Suns', SUN_M, .005, 2000, true], temperature: ['Surface', 'K', 1, 1500, 60000, true] };
const HOLE: Record<string, Rule> = { mass: ['Mass', 'Suns', SUN_KG, 3, 1e11, true], 'fed.eddington': ['Feeding rate', '% of the limit', .01, 1e-4, 1, true] };
const BALL: Record<string, Rule> = { mass: ['Mass', 'Earths', EARTH_KG, 1e-14, 5000, true], radius: ['Radius', 'Earths', EARTH_M, 1e-5, 25, true], air: ['Air', 'bar', 1e5, 0, 1e3] };
const TURNING: Record<string, Rule> = { day: ['Turns in', 'hours', 3600, .5, 1e5, true], tilt: ['Tilt of the pole', '°', DEG, 0, 180], lean: ['Direction of that tilt', '°', DEG, 0, 360] };
const RING: Record<string, Rule> = { 'ring.inner': ['Ring from', 'radii', 0, 1.02, 50], 'ring.outer': ['Ring to', 'radii', 0, 1.05, 60], 'ring.depth': ['Ring depth', '', 1, 0, 10], 'ring.ice': ['Ice in the ring', '', 1, 0, 1] };
const WORDS = new Set(['name', 'make', 'locked', 'fed.disc']);

function rules(b: Body): Record<string, Rule> {
  if (b.make === 'hole') return { ...HOLE, tilt: TURNING.tilt!, lean: TURNING.lean! };
  const out = { ...(b.kind === 'star' ? STAR : BALL), ...(b.orbit ? ORBIT : {}), ...TURNING };
  if (b.kind === 'planet' || b.kind === 'dwarf') for (const [k, r] of Object.entries(RING)) out[k] = r[2] ? r : [r[0], r[1], b.radius, r[3], r[4]];
  return out;
}
/** Can this be put there? "+A7": "planet", "+A7-a": "moon" or "twin" (half of a double planet), "+A~3": a belt at so many m, "+B": "star" beside a single one. */
function addable(s: StarSystem, id: string, v: unknown): boolean {
  if (bodyOf(s, id) || s.belts.some(b => b.id === id) || s.bodies.length > 80) return false;
  const planet = /^([A-F]{1,6})[1-9]\d?$/.exec(id), moon = /^([A-F]{1,6}\d{1,3})-[a-p]$/.exec(id), belt = /^([A-F]{1,6})~[1-9]\d?$/.exec(id), sun = (h: string) => !!pairOf(s, h) || bodyOf(s, h)?.kind === 'star';
  if (planet) return v === 'planet' && sun(planet[1]!);
  if (moon) return (v === 'moon' || v === 'twin') && bodyOf(s, moon[1]!)?.kind === 'planet';
  if (belt) return typeof v === 'number' && v > 1e-3 * AU && v < 2e4 * AU && sun(belt[1]!);
  return id === 'B' && v === 'star' && !s.spec.fed && s.bodies.filter(b => b.kind === 'star').length === 1;
}
/** Puts it there as something plain: a rock like the Earth, a moon of its planet, a star half as heavy. All its numbers can be turned afterwards. */
function add(s: StarSystem, id: string, v: number | string): void {
  const orbit = (a: number, like?: { inc: number; node: number }) => ({ a, e: 0, inc: like?.inc ?? 0, node: like?.node ?? 0, peri: 0, phase: id.charCodeAt(id.length - 1) * .381966 % 1 });
  const body = (b: Partial<Body> & Pick<Body, 'kind' | 'make' | 'mass' | 'radius' | 'name'>): Body => ({ id, about: null, orbit: null, temperature: 0, day: DAY, tilt: 0, lean: 0, turn: 0, locked: false, warmth: 0, air: 0, ...b });
  if (id === 'B') {
    const a = s.bodies.find(b => b.kind === 'star')!, m = Math.max(.08, .5 * a.mass / SUN_KG), d = dwarf(m); if (a.name === 'Star') a.name = 'Star A';
    s.bodies.push(body({ kind: 'star', make: 'star', name: 'Star B', mass: m * SUN_KG, radius: d.radius * SUN_M, temperature: d.temperature, warmth: d.temperature, day: 25 * DAY }));
    s.pairs.push({ id: a.id + 'B', members: [a.id, 'B'], about: null, orbit: orbit(100 * AU) }); return;
  }
  const about = id.includes('~') ? id.split('~')[0]! : id.includes('-') ? id.split('-')[0]! : id.replace(/\d+$/, '');
  if (id.includes('~')) { const a = v as number, cold = a > 10 * AU; s.belts.push({ id, name: cold ? 'Ice belt' : 'Rock belt', about, inner: .86 * a, outer: 1.14 * a, thick: .1, inc: 0, node: 0, mass: 3e21, ice: cold ? .5 : .05 }); return; }
  if (id.includes('-')) {
    const p = bodyOf(s, about)!, share = v === 'twin' ? .6 : .0123;
    s.bodies.push(body({ kind: 'moon', make: p.warmth < 170 ? 'ice' : 'rock', name: `Moon ${about.replace(/^\D+/, '')}${id.slice(about.length + 1)}`, about, mass: share * Math.min(p.mass, 20 * EARTH_KG), radius: Math.cbrt(share) * Math.min(p.radius, 2.5 * EARTH_M), orbit: orbit(10 * p.radius), warmth: p.warmth, locked: true })); return;
  }
  const kin = s.bodies.find(b => b.about === about && b.kind === 'planet')?.orbit;
  s.bodies.push(body({ kind: 'planet', make: 'rock', name: 'Planet ' + id.replace(/^\D+/, ''), about, mass: EARTH_KG, radius: EARTH_M, orbit: orbit(AU, kin ?? undefined), tilt: .4, air: 1e5 }));
}
const read = (o: object, path: string): unknown => path.split('.').reduce<unknown>((x, k) => (x as Record<string, unknown> | undefined)?.[k], o);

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
  if (sign === '-') return !!b && b.kind !== 'star';
  if (sign === '+') return addable(s, path.slice(1), v);
  if (!b && !pairOf(s, id)) return false;
  if (WORDS.has(field)) return !!b && typeof v === 'string' && (field === 'name' ? v.length > 0 && v.length <= 40 && ![...v].some(c => c < ' ') : field === 'make' ? b.kind !== 'star' && MAKES.includes(v) : field === 'fed.disc' ? !!b.fed && Object.hasOwn(DISCS, v) : v === 'yes' || v === 'no');
  const own = b ? rules(b) : ORBIT, r = Object.hasOwn(own, field) ? own[field] : undefined;
  return !!r && typeof v === 'number' && Number.isFinite(v) && v / r[2] >= r[3] * (1 - 1e-9) && v / r[2] <= r[4] * (1 + 1e-9);
}

/** The system with these changes; what is not allowed is passed over. What follows from a changed number follows: warmth from the distance, a locked body's day from its orbit. */
export function edited(from: StarSystem, edits: Edits): StarSystem {
  if (!Object.keys(edits).length) return from;
  let s: StarSystem = structuredClone(from);
  const paths = Object.keys(edits).sort(), taken: string[] = [];
  for (const path of paths) {
    if (!allowed(s, path, edits[path])) continue;
    taken.push(path);
    if (path[0] === '-') {
      const gone = new Set([path.slice(1)]);
      for (let grew = true; grew;) { grew = false; for (const b of s.bodies) if (b.about && gone.has(b.about) && !gone.has(b.id)) { gone.add(b.id); grew = true; } }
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
  for (const b of s.bodies) {
    if (b.fed) settleHole(b);
    if (!b.orbit || !b.about) continue;
    if (b.ring && b.ring.outer <= b.ring.inner) b.ring.outer = 1.01 * b.ring.inner;
    if (b.locked) b.day = periodOf(s, b.id);
    let up: Body = b;
    for (let k = 0; k < 8 && up.about && bodyOf(s, up.about) && bodyOf(s, up.about)!.kind !== 'star'; k++) up = bodyOf(s, up.about)!;
    if (taken.some(p => p[0] === '+' || /\.(orbit\.a|orbit\.e|temperature|radius|make)$/.test(p))) {
      const back = { giant: .34, neptune: .3, cloud: .65, sea: .29, ice: .5, rock: .15, soot: .04, star: 0, hole: 0 }[b.make];
      b.warmth = Number(balance(starsUnder(s, up.about!).reduce((a, x) => a + luminosity(x), 0) / 3.828e26, up.orbit!.a / AU, back, up.orbit!.e).toPrecision(4));
    }
  }
  return s;
}
/** Edits from a link: only plain numbers and short words, at most 400 of them. */
export function readEdits(x: unknown): Edits {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return {};
  return Object.fromEntries(Object.entries(x).filter(([k, v]) => k.length < 48 && (typeof v === 'number' && Number.isFinite(v) || typeof v === 'string' && v.length <= 40)).slice(0, 400)) as Edits;
}
/** Days a body needs to come round: for the lists. */
export const yearOf = (s: StarSystem, id: string) => periodOf(s, id) / DAY;
export const weight = massOf;
