import { lightSpeedMS, stefanWm2K4 } from '../../../core/physics/constants';
// source: cloud/compact-look-4 (neutron.py, pulsar.py, population.py)
import { bellDraw, draw } from '../../../core/random/chain';
import * as det from '../../../core/math/det';
import { seconds, steps, window, YEAR_S, type Moment } from '../../time/clock';
import { acos, clamp, ten } from '../chance';
import { DAY, SUN_KG, type Body, type Spec, type StarSystem } from '../record';
import { eventDraw, lastWindowEvent } from './event-window';

/** A round spot; with `cut`, what is left of it when a second circle is taken away, a crescent. Directions: colatitude and longitude on the star's own axes, radians, as all angles here. */
export interface Cap { at: [number, number]; radius: number; kelvin: number; edge?: number;   rim?: number; cut?: { at: [number, number]; radius: number } }
// source: star3.cpp
export interface Plasma {   size: number;   span: number; /** K, deep inside */ core: number; load: number; soft: number; halo: number; wide: number; thread: number; back: number; twist: number; /** seconds since it began, when the record was made */ age: number }
// source: star2.py
export interface Buried {   lean: number; leanAt: number;   floor: number;   slip: [[number, number], [number, number]] }
export interface Compact {
  kind: 'neutron star' | 'white dwarf';
    field: number;
    lean: number; leanAt: number;
    pole: number; belt: number;
  caps: Cap[]; plasma?: Plasma; buried?: Buried; /** Days since the crust last slipped, when the record was made. */ slipped?: number; /** A burst of a fed star: seconds since it began when the record was made. */ burst?: { age: number; strong: boolean };
}
export interface CompactLook {
  star: Compact;
  seed: number;
  day: number;
  mass: number;
  axes: number[];
  still: number[];
  since: Moment;
}
const YR = 31557600, KEV = 1.160451812e7, C = lightSpeedMS;
// source: pulsar.py (`spin`); returns s, gauss
export function spinOf(seed: number, sinceGyr: number): { day: number; field: number } {
  const born = Math.abs(.3 + .15 * bellDraw(seed, 'compact.turn')) + .01, field = Number(ten(clamp(12.65 + .55 * bellDraw(seed, 'compact.field'), 11, 15.2)).toPrecision(4)), k = det.whole(field / 3.2e19, 2);
  return { day: Number(Math.sqrt(born * born + 2 * k * sinceGyr * 1e9 * YR).toPrecision(9)), field };
}
// source: neutron.py (`cooling_kt_ev`), K
export const crustHeat = (years: number) => { const t = Math.max(years, 1); return KEV * .15 * det.pow(t / 1e3, -.12) / Math.sqrt(1 + det.pow(t / 7e5, 1.4)); };
// source: neutron.py (`polar_cap`), rad
export const openCap = (radiusM: number, day: number) => { const s = Math.min(1, Math.sqrt(2 * Math.PI * radiusM / (C * day))); return Math.PI / 2 - acos(s); };
/** Light it loses by turning, W: a magnet of 1e38 kg m2. */
export const spinPower = (day: number, field: number) => 4 * det.whole(Math.PI, 2) * 1e38 * det.whole(field / 3.2e19, 2) / det.whole(day, 4);

export function compactOf(b: { kind: 'neutron star' | 'white dwarf'; mass: number; radius: number; /** K, of a white dwarf */ temperature?: number; /** Gyr */ since: number; /** seconds a turn */ day: number; field?: number }, seed: number): Compact {
  const u = (use: string) => draw(seed, `compact.${use}`), lean = acos(1 - 2 * u('lean')) , leanAt = 2 * Math.PI * u('lean-at');
  if (b.kind === 'white dwarf') {
    // source: cloud/compact-look-4 (compact-objects.md 4); 1000 G ceiling ESTIMATE
    const T = b.temperature ?? 1e4, field = b.field ?? (u('magnet') < .2 ? ten(6 + 3 * u('field')) : ten(3 * u('field')));
    return { kind: b.kind, field, lean: Math.min(lean, Math.PI - lean), leanAt, pole: T, belt: T, caps: [] };
  }
  const field = b.field ?? spinOf(seed, b.since).field, years = b.since * 1e9, T = crustHeat(years) * (1 + .5 * clamp((det.log10(field) - 14) / .5, 0, 1)), patch = openCap(b.radius, b.day), power = spinPower(b.day, field), tilt = Math.min(lean, Math.PI - lean);
  const cold = clamp(.65 - .16 * (det.log10(field) - 12.5), .3, .85), mean = det.pow((1 + det.whole(cold, 4) * 2) / 3, .25), caps: Cap[] = [];
  // source: pulsar.py (`alive`)
  if (field / det.whole(b.day, 2) > 1.7e11) for (let i = 0; i < 2; i++) {
    const r = clamp(patch * ten(.18 * bellDraw(seed, 'compact.cap', i)), .012, .4), hot = clamp(det.pow(5e-4 * power / (Math.PI * det.whole(r * b.radius, 2) * stefanWm2K4), .25), 1.15 * T / mean, 4e6), off = .35 * bellDraw(seed, 'compact.cap-off', i);
    const at: [number, number] = i ? [Math.PI - tilt + off, leanAt + Math.PI + .5 * bellDraw(seed, 'compact.cap-at', i)] : [Math.max(.02, tilt), leanAt], edge = Math.max(.006, .2 * r);
    // source: ESTIMATE, 1/3 crescent rate on fast pulsars
    if (r > .1 && draw(seed, 'compact.crescent', i) < .33) { const wide = 2.2 * r, by = .56 * wide; caps.push({ at, radius: wide, kelvin: hot, edge: .04 * wide, cut: { at: [at[0] - by, at[1]], radius: 1.09 * wide } }); }
    else caps.push({ at, radius: r, kelvin: hot, edge });
  }
  // source: ESTIMATE, wound-field rate in young/slow neutron stars
  const wound = field > 1e11 && (field > 1e13 && years < 1e6 || u('wound') < 1 / 3), a: [number, number] = [acos(1 - 2 * (.1 + .8 * u('slip'))), 2 * Math.PI * u('slip-at')];
  return { kind: b.kind, field, lean: tilt, leanAt, pole: T / mean, belt: T / mean * cold, caps, ...wound ? { buried: { lean: tilt, leanAt, floor: Math.max(.44, cold * .68), slip: [a, [clamp(a[0] + .8 * (u('slip-to') - .5), .1, 3), a[1] + 1.05]] } } : {} };
}

// source: star2.py (FAULT .55); curve ESTIMATE
export const slipHeat = (days: number) => days <= 0 ? 0 : .55 * (1 - det.exp(-days / 5)) * det.exp(-days / 90) / ((1 - det.exp(-2)) * det.exp(-1 / 9));
export function slipAt(c: Compact, seed: number, day: number, t: Moment): number {
  if (!c.buried || day > 1 || day < .02) return 0;
  const span = steps(YEAR_S * (2 + 6 * draw(seed, 'compact.slips')));
  const last = lastWindowEvent(seed, 'compact.slipped', span, t);
  return slipHeat(seconds(t - last.at) / DAY);
}

// source: star3.py (`fire`), 8 s after flare
const FLARE: Plasma = { size: 2.7, span: .62, core: 3.4e8, load: 2.5e5, soft: .085, halo: .6, wide: .26, thread: 1, back: 1.1, twist: .5, age: 8 };
// source: pulsar.py (`giant_flare`)
export const FLARE_S = 380;
export function plasmaAt(p: Plasma, ageS: number): Plasma | null {
  const left = 1 - ageS / FLARE_S, then = 1 - p.age / FLARE_S; if (ageS < 0 || left <= 0) return null;
  // source: ESTIMATE, equal cooling split between size^2 and T^4
  const x = left / then; return { ...p, age: ageS, size: 1 + (p.size - 1) * det.pow(x, .375), core: p.core * det.pow(x, .1875) };
}
export function flareAt(c: Compact, seed: number, t: Moment): Plasma | null {
  if (c.kind !== 'neutron star' || c.field < 1e14) return null;
  const { number, at } = lastWindowEvent(seed, 'compact.flare', steps(80 * YEAR_S), t);
  const ageS = seconds(t - at);
  if (ageS >= FLARE_S) return null;
  return plasmaAt({ ...FLARE, size: 1.8 + 1.4 * eventDraw(seed, 'compact.flare-size', number), span: .45 + .4 * eventDraw(seed, 'compact.flare-span', number) }, ageS);
}

export interface Burst {   burnt: number;   heat: number; /** radius of the atmosphere that its light holds up, radii of the star; 0: none */ swell: number;   swellHeat: number;   push: number }
export const BURST_S = 60;
// source: ns_scenes.py (`burst`, `swell`); rise/sink ESTIMATE
export function burstAge(age: number, strong: boolean): Burst | null {
  if (age < 0 || age > BURST_S) return null;
  const ease = (a: number, b: number) => { const t = clamp((age - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, up = strong ? ease(1.9, 2.3) * (1 - ease(6, 9)) : 0;
  return { burnt: .12 + 1.25 * age, heat: 2.35e7 * det.pow(1 + Math.max(0, age - 2.4) / 2.4, -.32), swell: up > .02 ? 1 + 4.5 * up : 0, swellHeat: 8e6 * det.pow(Math.max(up, .02), -.2), push: 1 + 2.9 * up };
}
export function burstAt(seed: number, t: Moment): Burst | null {
  const every = 3600 * (3 + 5 * draw(seed, 'compact.bursts'));
  const { number, share } = window(t, steps(every));
  const ageS = (share - .9 * eventDraw(seed, 'compact.burst', number)) * every;
  return burstAge(ageS, eventDraw(seed, 'compact.strong', number) < .2);
}
export interface KeptCompact { name: string; mass: number; radius: number; /** K, of its light as a whole */ temperature: number; /** seconds a turn; place in the turn at the record's moment */ day: number; turn: number; since: number; compact: Compact; shell?: Body['shell'] }
const star = (x: Partial<Compact>): Compact => ({ kind: 'neutron star', field: 1e12, lean: .6, leanAt: 0, pole: 8.5e5, belt: 4.5e5, caps: [], ...x });
// source: cloud/compact-look-4 (star3.py)
const NS = { mass: 1.4, radius: 12000 };
const WOUND: Buried = { lean: .6, leanAt: 0, floor: .44, slip: [[1.75, .1], [1.35, 1.15]] };
const CRUST_CAPS: Cap[] = [{ at: [2.23, .45], radius: .115, kelvin: 1.75e6, edge: .0077 }, { at: [2.45, 2.75], radius: .52, kelvin: 1.6e6, edge: .011, cut: { at: [2.399, 2.971], radius: .47 } }];
export const COMPACTS = {
  // source: PSR J0030+0451 2019 fit (ST+PST)
  'pulsar-j0030': { ...NS, name: 'PSR J0030+0451', temperature: 2.4e5, day: 1 / 205, turn: .55, since: 8, compact: star({ field: 4.5e8, pole: 2.6e5, belt: 2.2e5, caps: [{ at: [2.23, 2.9], radius: .075, kelvin: 1.3e6 }, { at: [2.9, .35], radius: .5, kelvin: 1.3e6, edge: .008, cut: { at: [2.62, .35], radius: .545 } }] }) },
  'pulsar-j0740': { ...NS, name: 'PSR J0740+6620', temperature: 2.4e5, day: 1 / 346, turn: .1, since: 5, compact: star({ field: 3e8, pole: 2.6e5, belt: 2.2e5, caps: [{ at: [1.35, 0], radius: .14, kelvin: 1e6 }, { at: [2.05, 2.55], radius: .14, kelvin: 1e6 }] }) },
  'pulsar-young': { ...NS, name: 'Young pulsar', temperature: 8.5e5, day: 1 / 11.2, turn: .1344, since: 1.1e-5, compact: star({ field: 3.4e12, pole: 9.8e5, belt: 6.4e5, caps: [{ at: [.6, 0], radius: .09, kelvin: 1.9e6, edge: .02 }, { at: [Math.PI - .75, 2.7], radius: .11, kelvin: 1.7e6, edge: .02 }] }) },
  // source: star2.py (CAPS)
  'neutron-star-crust': { ...NS, name: 'Neutron star with a wound-up field', temperature: 8.5e5, day: 10, turn: .3, since: 1e-4, compact: star({ field: 2e13, pole: 1.05e6, belt: 4.6e5, buried: WOUND, caps: CRUST_CAPS }) },
  'neutron-star-glitch': { ...NS, name: 'Neutron star after a glitch', temperature: 8.5e5, day: 10, turn: .3, since: 1e-4, compact: star({ field: 2e13, pole: 1.05e6, belt: 4.6e5, buried: WOUND, slipped: 10, caps: CRUST_CAPS }) },
  // source: Crab pulsar (nebula.py)
  'pulsar-wind': { ...NS, name: 'Pulsar in its wind', temperature: 1.6e6, day: .033, turn: 0, since: 9.5e-7, compact: star({ field: 3.8e12, lean: 1.05, leanAt: 0, pole: 1.7e6, belt: 1.2e6 }) },
  'neutron-star-fast': { ...NS, name: 'Neutron star, 620 turns a second', temperature: 1.45e7, day: 1 / 620, turn: 0, since: 1, compact: star({ field: 1e8, pole: 1.45e7, belt: 1.45e7 }) },
  // source: web.py (`nova_points`)
  'nova-shell': { name: 'White dwarf a century after its nova', mass: .9, radius: 6.2e6, temperature: 7e4, day: 600, turn: 0, since: 1, compact: { kind: 'white dwarf', field: 1e3, lean: 0, leanAt: 0, pole: 7e4, belt: 7e4, caps: [] }, shell: { years: 100, speed: 1e6, seed: 4 } },
  'magnetar-flare': { ...NS, name: 'Magnetar after a giant flare', temperature: 5e6, day: 7.56, turn: 0, since: 1e-6, compact: star({ field: 5e14, lean: .35, leanAt: .9, pole: 6e6, belt: 4e6, plasma: FLARE }) },
} satisfies Record<string, KeptCompact>;
export type CompactName = keyof typeof COMPACTS;
export const isCompact = (x: unknown): x is CompactName => typeof x === 'string' && Object.hasOwn(COMPACTS, x);
export function compactSystem(spec: Spec): StarSystem {
  const k: KeptCompact = COMPACTS[spec.compact as CompactName];
  return { spec, pairs: [], belts: [], bodies: [{ id: 'A', name: k.name, kind: 'star', make: 'star', about: null, orbit: null, mass: k.mass * SUN_KG, radius: k.radius, temperature: k.temperature, day: k.day, tilt: 0, lean: 0, turn: k.turn, locked: false, warmth: k.temperature, air: 0, compact: k.compact, ...(k.shell ? { shell: k.shell } : {}) }] };
}
