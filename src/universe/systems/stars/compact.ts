/**
 * Neutron stars and white dwarfs as plain numbers of a system's record: field, its lean to the axis they turn about, heat, heated caps, plasma. A kept record holds the numbers of a studied star (cloud/compact-look-4);
 * all others are drawn once from the body's own seed, each within a range its age, field and turning set. Heat, light and shape follow in the picture (kinds/star/neutron/index.ts).
 * Laws from cloud/compact-look-4 (compact-objects: neutron.py, pulsar.py, population.py), where their sources stand. [A]: chosen here.
 */
import { bellDraw, draw } from '../../../core/chain';
import * as det from '../../det';
import { steps, window, words, YEAR_S, type Moment } from '../../time/clock';
import { acos, clamp, ten } from '../chance';
import { SUN_KG, type Body, type Spec, type StarSystem } from '../record';

/** A round spot; with `cut`, what is left of it when a second circle is taken away, a crescent. Directions: colatitude and longitude on the star's own axes, radians, as all angles here. */
export interface Cap { at: [number, number]; radius: number; kelvin: number; edge?: number; /** how much brighter toward its rim */ rim?: number; cut?: { at: [number, number]; radius: number } }
/** Pairs held by closed lines after a giant flare (star3.cpp). */
export interface Plasma { /** largest line, radii of the star */ size: number; /** half its width in longitude */ span: number; /** K, deep inside */ core: number; load: number; soft: number; halo: number; wide: number; thread: number; back: number; twist: number; /** seconds since it began, when the record was made */ age: number }
/** A crust whose field has many buried poles (star2.py): bright islands and long dark lanes in place of an even belt. */
export interface Buried { /** Of the field's own two poles. */ lean: number; leanAt: number; /** Heat where the field lies over that where it stands. */ floor: number; /** The ends of the line along which the crust slips in a glitch, colatitude and longitude. */ slip: [[number, number], [number, number]] }
export interface Compact {
  kind: 'neutron star' | 'white dwarf';
  /** At the pole, gauss. */ field: number;
  /** Of the field to the axis it turns about, and the longitude it leans to. */ lean: number; leanAt: number;
  /** Heat where the field stands upright, and where it lies. */ pole: number; belt: number;
  caps: Cap[]; plasma?: Plasma; buried?: Buried; /** Days since the crust last slipped, when the record was made. */ slipped?: number; /** A burst of a fed star: seconds since it began when the record was made. */ burst?: { age: number; strong: boolean };
}
const YR = 31557600, KEV = 1.160451812e7, C = 299792458;
/** Field and turning, from the seed and the age: born turning .30 +- .15 s, log field 12.65 +- .55, slowed as a turning magnet is (pulsar.py, `spin`). Seconds a turn, gauss. `since`: Gyr. */
export function spinOf(seed: number, since: number): { day: number; field: number } {
  const born = Math.abs(.3 + .15 * bellDraw(seed, 'compact.turn')) + .01, field = Number(ten(clamp(12.65 + .55 * bellDraw(seed, 'compact.field'), 11, 15.2)).toPrecision(4)), k = (field / 3.2e19) ** 2;
  return { day: Number(Math.sqrt(born * born + 2 * k * since * 1e9 * YR).toPrecision(9)), field };
}
/** Heat of the crust at an age, K: a smooth way through 100 eV at ten thousand years and 60 at half a million, then fast down (neutron.py, `cooling_kt_ev`). */
export const crustHeat = (years: number) => { const t = Math.max(years, 1); return KEV * .15 * det.pow(t / 1e3, -.12) / Math.sqrt(1 + det.pow(t / 7e5, 1.4)); };
/** Radius of the patch whose field lines never close (neutron.py, `polar_cap`), radians. */
export const openCap = (radiusM: number, day: number) => { const s = Math.min(1, Math.sqrt(2 * Math.PI * radiusM / (C * day))); return Math.PI / 2 - acos(s); };
/** Light it loses by turning, W: a magnet of 1e38 kg m2. */
export const spinPower = (day: number, field: number) => 4 * Math.PI ** 2 * 1e38 * (field / 3.2e19) ** 2 / det.whole(day, 4);

export function compactOf(b: { kind: 'neutron star' | 'white dwarf'; mass: number; radius: number; /** K, of a white dwarf */ temperature?: number; /** Gyr */ since: number; /** seconds a turn */ day: number; field?: number }, seed: number): Compact {
  const u = (use: string) => draw(seed, `compact.${use}`), lean = acos(1 - 2 * u('lean')) , leanAt = 2 * Math.PI * u('lean-at');
  if (b.kind === 'white dwarf') {
    // One in five is a magnet of 1 to 1000 million gauss (cloud/compact-look-4, compact-objects.md 4); on the others 1000 gauss is a ceiling [A].
    const T = b.temperature ?? 1e4, field = b.field ?? (u('magnet') < .2 ? ten(6 + 3 * u('field')) : ten(3 * u('field')));
    return { kind: b.kind, field, lean: Math.min(lean, Math.PI - lean), leanAt, pole: T, belt: T, caps: [] };
  }
  const field = b.field ?? spinOf(seed, b.since).field, years = b.since * 1e9, T = crustHeat(years) * (1 + .5 * clamp((det.log10(field) - 14) / .5, 0, 1)), patch = openCap(b.radius, b.day), power = spinPower(b.day, field), tilt = Math.min(lean, Math.PI - lean);
  // The stronger the field, the colder its belt: two thirds of the pole for a common one, a third for the strongest [A between the study's stars].
  const cold = clamp(.65 - .16 * (det.log10(field) - 12.5), .3, .85), mean = det.pow((1 + det.pow(cold, 4) * 2) / 3, .25), caps: Cap[] = [];
  // Alive as a pulsar (pulsar.py, `alive`): what falls back on the feet of the open lines, a thousandth of the power, heats them.
  if (field / b.day ** 2 > 1.7e11) for (let i = 0; i < 2; i++) {
    const r = clamp(patch * ten(.18 * bellDraw(seed, 'compact.cap', i)), .012, .4), hot = clamp(det.pow(5e-4 * power / (Math.PI * (r * b.radius) ** 2 * 5.670374e-8), .25), 1.15 * T / mean, 4e6), off = .35 * bellDraw(seed, 'compact.cap-off', i);
    const at: [number, number] = i ? [Math.PI - tilt + off, leanAt + Math.PI + .5 * bellDraw(seed, 'compact.cap-at', i)] : [Math.max(.02, tilt), leanAt], edge = Math.max(.006, .2 * r);
    // Fields with more than two poles draw a foot out into a long crescent, as on the one star mapped so far with such a one [M]; how often: [A], one in three of the fast.
    if (r > .1 && draw(seed, 'compact.crescent', i) < .33) { const wide = 2.2 * r, by = .56 * wide; caps.push({ at, radius: wide, kelvin: hot, edge: .04 * wide, cut: { at: [at[0] - by, at[1]], radius: 1.09 * wide } }); }
    else caps.push({ at, radius: r, kelvin: hot, edge });
  }
  // Where the drift in the crust has wound the field up: young strong ones, and one in three of the other slow ones [A].
  const wound = field > 1e11 && (field > 1e13 && years < 1e6 || u('wound') < 1 / 3), a: [number, number] = [acos(1 - 2 * (.1 + .8 * u('slip'))), 2 * Math.PI * u('slip-at')];
  return { kind: b.kind, field, lean: tilt, leanAt, pole: T / mean, belt: T / mean * cold, caps, ...wound ? { buried: { lean: tilt, leanAt, floor: Math.max(.44, cold * .68), slip: [a, [clamp(a[0] + .8 * (u('slip-to') - .5), .1, 3), a[1] + 1.05]] } } : {} };
}

/** Heat a slip of the crust brings up, of the upright places' own, so many days after: the study shows the tenth day (star2.py, FAULT .55); how it comes and goes is chosen here [A]. */
export const slipHeat = (days: number) => days <= 0 ? 0 : .55 * (1 - det.exp(-days / 5)) * det.exp(-days / 90) / ((1 - det.exp(-2)) * det.exp(-1 / 9));
/** The last glitch of a young pulsar: one in some years; none in old ones. */
export function slipAt(c: Compact, seed: number, day: number, t: Moment): number {
  if (!c.buried || day > 1 || day < .02) return 0;
  const every = YEAR_S * (2 + 6 * draw(seed, 'compact.slips')), w = window(t, steps(every)), [n] = words(w.number); return slipHeat((w.share - draw(seed, 'compact.slipped', n)) * every / 86400);
}

/** What the study's flare left (star3.py, `fire`), eight seconds after it began: size and heat are those of its picture then. */
const FLARE: Plasma = { size: 2.7, span: .62, core: 3.4e8, load: 2.5e5, soft: .085, halo: .6, wide: .26, thread: 1, back: 1.1, twist: .5, age: 8 };
/** Seconds its light lasts (pulsar.py, `giant_flare`). */
export const FLARE_S = 380;
/** The plasma `age` seconds after a flare: it shrinks and cools as its light runs out, (1 - t / 380 s)^1.5; before it there is none, and at the end none. */
export function plasmaAt(p: Plasma, age: number): Plasma | null {
  const left = 1 - age / FLARE_S, then = 1 - p.age / FLARE_S; if (age < 0 || left <= 0) return null;
  // Light goes as the skin, size^2, times heat^4: half of the loss from each [A].
  const x = left / then; return { ...p, age, size: 1 + (p.size - 1) * det.pow(x, .375), core: p.core * det.pow(x, .1875) };
}
/** The flare a magnetar is in at a moment, if any: a field over 1e14 G, one in eighty years [A; three were seen in forty years on some thirty of them]. */
export function flareAt(c: Compact, seed: number, t: Moment): Plasma | null {
  if (c.kind !== 'neutron star' || c.field < 1e14) return null;
  const long = steps(80 * YEAR_S), w = window(t, long), [n] = words(w.number), age = (w.share - draw(seed, 'compact.flare', n)) * 80 * YEAR_S;
  return plasmaAt({ ...FLARE, size: 1.8 + 1.4 * draw(seed, 'compact.flare-size', n), span: .45 + .4 * draw(seed, 'compact.flare-span', n), age: 8 }, age);
}

/** A burst on a fed neutron star: how it stands so many seconds after gas caught fire at one place of its ocean. */
export interface Burst { /** how far the front has come, radii of the star */ burnt: number; /** K at the front */ heat: number; /** radius of the atmosphere that its light holds up, radii of the star; 0: none */ swell: number; /** K there */ swellHeat: number; /** where the disc's light and the burst's together push its inner edge */ push: number }
/** Seconds a burst is told for. */
export const BURST_S = 60;
/** The study's burst (ns_scenes.py, `burst` and `swell`): a front of 1.25 radii a second, 23.5 million K; the strong ones lift their atmosphere to 5.5 radii some seconds long. It cools as t^-.32 once all has burnt; how it rises and sinks: [A]. */
export function burstAge(age: number, strong: boolean): Burst | null {
  if (age < 0 || age > BURST_S) return null;
  const ease = (a: number, b: number) => { const t = clamp((age - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, up = strong ? ease(1.9, 2.3) * (1 - ease(6, 9)) : 0;
  return { burnt: .12 + 1.25 * age, heat: 2.35e7 * det.pow(1 + Math.max(0, age - 2.4) / 2.4, -.32), swell: up > .02 ? 1 + 4.5 * up : 0, swellHeat: 8e6 * det.pow(Math.max(up, .02), -.2), push: 1 + 2.9 * up };
}
/** The burst a star is in, fed too slowly for steady burning: one in some hours, one in five strong. */
export function burstAt(seed: number, t: Moment): Burst | null {
  const every = 3600 * (3 + 5 * draw(seed, 'compact.bursts')), w = window(t, steps(every)), [n] = words(w.number); return burstAge((w.share - .9 * draw(seed, 'compact.burst', n)) * every, draw(seed, 'compact.strong', n) < .2);
}
export interface KeptCompact { name: string; mass: number; radius: number; /** K, of its light as a whole */ temperature: number; /** seconds a turn; place in the turn at the record's moment */ day: number; turn: number; since: number; compact: Compact; shell?: Body['shell'] }
const star = (x: Partial<Compact>): Compact => ({ kind: 'neutron star', field: 1e12, lean: .6, leanAt: 0, pole: 8.5e5, belt: 4.5e5, caps: [], ...x });
/** The study's stars (cloud/compact-look-4, star3.py): 1.4 suns and 12 km all. */
const NS = { mass: 1.4, radius: 12000 };
const WOUND: Buried = { lean: .6, leanAt: 0, floor: .44, slip: [[1.75, .1], [1.35, 1.15]] };
const CRUST_CAPS: Cap[] = [{ at: [2.23, .45], radius: .115, kelvin: 1.75e6, edge: .0077 }, { at: [2.45, 2.75], radius: .52, kelvin: 1.6e6, edge: .011, cut: { at: [2.399, 2.971], radius: .47 } }];
export const COMPACTS = {
  // PSR J0030+0451: a small round spot and a long thin crescent, both in the hemisphere turned away from us (fit of 2019, model ST+PST).
  'pulsar-j0030': { ...NS, name: 'PSR J0030+0451', temperature: 2.4e5, day: 1 / 205, turn: .55, since: 8, compact: star({ field: 4.5e8, pole: 2.6e5, belt: 2.2e5, caps: [{ at: [2.23, 2.9], radius: .075, kelvin: 1.3e6 }, { at: [2.9, .35], radius: .5, kelvin: 1.3e6, edge: .008, cut: { at: [2.62, .35], radius: .545 } }] }) },
  // PSR J0740+6620: two round spots that are not opposite each other.
  'pulsar-j0740': { ...NS, name: 'PSR J0740+6620', temperature: 2.4e5, day: 1 / 346, turn: .1, since: 5, compact: star({ field: 3e8, pole: 2.6e5, belt: 2.2e5, caps: [{ at: [1.35, 0], radius: .14, kelvin: 1e6 }, { at: [2.05, 2.55], radius: .14, kelvin: 1e6 }] }) },
  'pulsar-young': { ...NS, name: 'Young pulsar', temperature: 8.5e5, day: 1 / 11.2, turn: .1344, since: 1.1e-5, compact: star({ field: 3.4e12, pole: 9.8e5, belt: 6.4e5, caps: [{ at: [.6, 0], radius: .09, kelvin: 1.9e6, edge: .02 }, { at: [Math.PI - .75, 2.7], radius: .11, kelvin: 1.7e6, edge: .02 }] }) },
  // The second pass's star: a crust with buried poles, a small spot and a long crescent (star2.py, CAPS), and the same ten days after a glitch.
  'neutron-star-crust': { ...NS, name: 'Neutron star with a wound-up field', temperature: 8.5e5, day: 10, turn: .3, since: 1e-4, compact: star({ field: 2e13, pole: 1.05e6, belt: 4.6e5, buried: WOUND, caps: CRUST_CAPS }) },
  'neutron-star-glitch': { ...NS, name: 'Neutron star after a glitch', temperature: 8.5e5, day: 10, turn: .3, since: 1e-4, compact: star({ field: 2e13, pole: 1.05e6, belt: 4.6e5, buried: WOUND, slipped: 10, caps: CRUST_CAPS }) },
  // The pulsar of the Crab nebula (nebula.py): 33 ms, its field leans by 1.05.
  'pulsar-wind': { ...NS, name: 'Pulsar in its wind', temperature: 1.6e6, day: .033, turn: 0, since: 9.5e-7, compact: star({ field: 3.8e12, lean: 1.05, leanAt: 0, pole: 1.7e6, belt: 1.2e6 }) },
  'neutron-star-fast': { ...NS, name: 'Neutron star, 620 turns a second', temperature: 1.45e7, day: 1 / 620, turn: 0, since: 1, compact: star({ field: 1e8, pole: 1.45e7, belt: 1.45e7 }) },
  // A century after its nova (web.py, `nova_points`).
  'nova-shell': { name: 'White dwarf a century after its nova', mass: .9, radius: 6.2e6, temperature: 7e4, day: 600, turn: 0, since: 1, compact: { kind: 'white dwarf', field: 1e3, lean: 0, leanAt: 0, pole: 7e4, belt: 7e4, caps: [] }, shell: { years: 100, speed: 1e6, seed: 4 } },
  'magnetar-flare': { ...NS, name: 'Magnetar after a giant flare', temperature: 5e6, day: 7.56, turn: 0, since: 1e-6, compact: star({ field: 5e14, lean: .35, leanAt: .9, pole: 6e6, belt: 4e6, plasma: FLARE }) },
} satisfies Record<string, KeptCompact>;
export type CompactName = keyof typeof COMPACTS;
export const isCompact = (x: unknown): x is CompactName => typeof x === 'string' && Object.hasOwn(COMPACTS, x);
/** A kept star alone. */
export function compactSystem(spec: Spec): StarSystem {
  const k: KeptCompact = COMPACTS[spec.compact as CompactName];
  return { spec, pairs: [], belts: [], bodies: [{ id: 'A', name: k.name, kind: 'star', make: 'star', about: null, orbit: null, mass: k.mass * SUN_KG, radius: k.radius, temperature: k.temperature, day: k.day, tilt: 0, lean: 0, turn: k.turn, locked: false, warmth: k.temperature, air: 0, compact: k.compact, ...(k.shell ? { shell: k.shell } : {}) }] };
}
