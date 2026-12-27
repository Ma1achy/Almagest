/**
 * How a close pair feeds, from its two masses, the time of an orbit, the gas that comes over and the eater's field: whether there is a disc, whether it is in outburst, and what each state looks like as cloud/compact-look-4 set it
 * (compact-look/scenes3.py: `nova`, `quiet`, `polar`). Numbers of a look are the study's; which look holds follows from the causes.
 */
import * as det from '../../det';
import { draw } from '../../../core/chain';
import { acos } from '../chance';
import { DAY, G, SUN_KG, type Body, type Spec, type StarSystem } from '../record';
import { burstAge, burstAt, type Burst } from './compact';
import { steps, type Moment } from '../../time/clock';
import { circleRadius, lobe } from '../orbits/roche';

export interface Feeds {
  /** suns, m, K of its surface */ eater: { kind: 'white dwarf' | 'neutron star' | 'black hole'; mass: number; radius: number; kelvin: number };
  /** suns, K */ giver: { mass: number; kelvin: number };
  /** an orbit */ hours: number;
  /** gas that comes over, g/s; and through the disc now: far more in an outburst than comes over, far less between two */ rate: number; through: number;
  /** of the eater, gauss at its pole; its lean and the way it leans to, against the line to the giver */ field?: number; lean?: number; leanAt?: number;
  /** light of the eater itself, erg/s */ point?: number;
  /** of a neutron star: its ocean on fire */ burst?: Burst;
}
export interface Look { hr: number; tau: number; tex: number; dtex: number; heat: number; shock: number; bulge: number; spray: number; wind: number; stW: number; stTau: number; stT?: number; wave: number; line: number }
export interface FeedingState { kind: 'outburst' | 'quiet' | 'no disc'; /** g/s through the disc */ rate: number; /** its radius over that where the tide ends it */ wide: number; /** a heat that hardly falls outward, K at the rim: a disc between outbursts */ flat?: number; /** K where the stream lands */ spot?: number; /** where the field takes the stream over, distances of the pair; 0: nowhere */ catch: number; look: Look }
const OUTBURST: Look = { hr: .024, tau: 30, tex: .2, dtex: .35, heat: .05, shock: 1, bulge: .45, spray: 2, wind: .006, stW: .03, stTau: 3.5, wave: .42, line: .05 };
const QUIET: Look = { hr: .018, tau: 2.6, tex: .26, dtex: .4, heat: .06, shock: .12, bulge: .35, spray: 1.2, wind: 0, stW: .026, stTau: 3, wave: 0, line: .1 };
/** Round a neutron star or a hole: a thicker disc, lit from its middle. The near part is as the study's X-ray pulsar has it (star3.py, `fed3`). */
const LIT: Look = { hr: .085, tau: 60, tex: .22, dtex: .4, heat: .05, shock: .6, bulge: .8, spray: 2, wind: .05, stW: .022, stTau: 3, wave: .1, line: .02 };
/** Round a hole fed by a star (scenes2.py, `hole`), with the finer gas of the later pass. */
const HOLED: Look = { ...LIT, hr: .055, spray: 4, wind: .1 };
const CAUGHT: Look = { hr: .02, tau: 0, tex: .55, dtex: 1, heat: .12, shock: 0, bulge: 0, spray: 0, wind: 0, stW: .022, stTau: 1.6, stT: 6500, wave: 0, line: .22 };
/** Distance of the two, m. */
export const apart = (f: Pick<Feeds, 'eater' | 'giver' | 'hours'>) => det.cbrt(G * SUN_KG * (f.eater.mass + f.giver.mass) * (f.hours * 3600) ** 2 / (4 * Math.PI ** 2));
/** Where the field's pressure stops falling gas, over the distance of the two: half of what gas falling from all sides would reach. */
export function fieldReach(f: Feeds): number {
  if (!f.field) return 0; const R = f.eater.radius * 100, mu = f.field * det.whole(R, 3) / 2;
  return .52 * det.pow(det.whole(mu, 4) / (2 * 6.6743e-8 * f.eater.mass * 1.98841e33 * f.rate ** 2), 1 / 7) / (100 * apart(f));
}
/** Fed faster than this a disc is hot out to its rim and stays so; slower, it fills up and empties by turns: 9.5e15 g/s at 1e8 m, as the radius^2.64 (Hameury and others 1998, from memory). */
export const steadyOver = (f: Feeds) => 9.5e15 * det.pow(.9 * apart(f) * lobe(f.eater.mass / f.giver.mass) / 1e8, 2.64);
export function feedingState(f: Feeds): FeedingState {
  const reach = fieldReach(f), q = f.giver.mass / f.eater.mass;
  if (f.eater.kind !== 'white dwarf') return { kind: 'outburst', rate: f.through, wide: 1, catch: 0, look: f.eater.kind === 'black hole' ? HOLED : LIT };
  // The field takes the gas before it could circle: no disc. The study's pair is caught at .30, and farther out the giver's own field meets it.
  if (f.eater.kind === 'white dwarf' && reach > circleRadius(q)) return { kind: 'no disc', rate: f.rate, wide: 1, catch: Math.min(reach, .3), look: CAUGHT };
  return f.through > 3 * f.rate || f.rate > steadyOver(f) ? { kind: 'outburst', rate: f.through, wide: 1, catch: 0, look: OUTBURST } : { kind: 'quiet', rate: f.through, wide: .8, flat: 4100, spot: 9000, catch: 0, look: QUIET };
}
/** Rate through a dwarf's disc at a time, g/s (transients.py, `dwarf_nova`): up in a day, eight days bright, forty days from one outburst to the next, each by its own seed. In twelve steps between the two rates. */
export function throughAt(f: Feeds, seed: number, seconds: number): number {
  if (f.rate > steadyOver(f)) return f.rate;
  const recur = (25 + 40 * draw(seed, 'feeding.recur')) * DAY, x = (((seconds / recur + draw(seed, 'feeding.from')) % 1 + 1) % 1) * recur / DAY, up = 1 / (1 + det.exp(-(x - 2) / .2)), down = 1 / (1 + det.exp((x - 10) / .48)), share = Math.round(12 * up * down) / 12;
  return f.rate * det.pow(10, -.82 + 2.03 * share);
}
/** Does a star of this mass and size (suns, m) fill its lobe at this distance (m) from the other? */
export const fills = (p: { giver: { mass: number; radius: number }; eater: { mass: number }; apart: number }) => p.giver.radius >= .97 * lobe(p.giver.mass / p.eater.mass) * p.apart;
/** The pair as the picture takes it, from two bodies of a record: `eater` with its `compact`, `giver` with its `feeds`. `through`: a kept rate; else by the clock. */
export function feedsOf(eater: Body, giver: Body, period: number, seed: number, seconds: number, time: Moment = steps(seconds), since: Moment = 0n): Feeds {
  const kind = eater.compact?.kind ?? 'black hole', f: Feeds = { eater: { kind, mass: eater.mass / SUN_KG, radius: eater.radius, kelvin: eater.temperature }, giver: { mass: giver.mass / SUN_KG, kelvin: giver.temperature }, hours: period / 3600, rate: giver.feeds!.rate * 1e3, through: 0, ...eater.compact ? { field: eater.compact.field, lean: eater.compact.lean, leanAt: eater.compact.leanAt } : {} };
  f.through = giver.feeds!.through !== undefined ? giver.feeds!.through * 1e3 : throughAt(f, seed, seconds);
  // Gas on a neutron star: a fifth of its rest energy; round a hole .042 of it, as the study's (scenes2.py, `hole`: 7.5e37 erg/s for 2e18 g/s); up to what light lets through.
  if (kind !== 'white dwarf') f.point = Math.min(kind === 'neutron star' ? .2 * f.rate * 8.98755e20 : .042 * f.through * 8.98755e20, 1.257e38 * f.eater.mass);
  if (kind === 'neutron star') { const kept = eater.compact!.burst; if (kept) f.burst = burstAge(kept.age + Number(time - since) / det.whole(2, 32), kept.strong) ?? undefined; else if (f.field! < 1e10 && f.rate < 3e17) f.burst = burstAt(seed, time) ?? undefined; if (!f.burst) delete f.burst; }
  return f;
}
/** The study's pairs (scenes3.py). kg/s here. */
export const PAIRS = {
  'dwarf-nova': { name: 'Dwarf nova in outburst', eater: { mass: .81, kelvin: 30000, field: 1e4, lean: .1, leanAt: 0 }, giver: { mass: .55, kelvin: 4100 }, hours: 6.6, rate: 2e13, through: 3.2e14 },
  'dwarf-nova-quiet': { name: 'Dwarf nova between outbursts', eater: { mass: .81, kelvin: 15000, field: 1e4, lean: .1, leanAt: 0 }, giver: { mass: .55, kelvin: 4100 }, hours: 6.6, rate: 2e13, through: 3e12 },
  // Lean and way of its field: the direction (.42, .30, 1).
  polar: { name: 'Magnetic white dwarf with no disc', eater: { mass: .75, kelvin: 22000, field: 3e7, lean: acos(1 / Math.hypot(.42, .3, 1)), leanAt: acos(.42 / Math.hypot(.42, .3)) }, giver: { mass: .25, kelvin: 3300 }, hours: 3.1, rate: 1e12, through: 1e12 },
  // Fed near the most its light lets through, by a field that stops the gas at 9 radii (star3.py, `fed3`): a thirtieth of a common one.
  'x-ray-pulsar': { name: 'X-ray pulsar', eater: { mass: 1.4, kelvin: 7.6e6, field: 3.3e10, lean: .42, leanAt: 0, pole: 8.5e6, belt: 6.5e6, day: 1.24 }, giver: { mass: .8, kelvin: 4900 }, hours: 8, rate: 1e15, through: 1e15 },
  'x-ray-burst': { name: 'X-ray burst', eater: { mass: 1.4, kelvin: 6e6, field: 1e9, lean: .1, leanAt: 0, pole: 6e6, belt: 5.1e6, day: 1 / 300, burst: { age: .55, strong: true } }, giver: { mass: .5, kelvin: 3800 }, hours: 5, rate: 1e14, through: 1e14 },
  // Holes of 8 and 7 suns (scenes2.py, `hole`, `wide`).
  'hole-pair': { name: 'Black hole fed by a star', eater: { mass: 8, kelvin: 1, hole: true }, giver: { mass: .7, kelvin: 4500 }, hours: 8, rate: 2e14, through: 2e15 },
  'hole-pair-wide': { name: 'Black hole fed by a subgiant', eater: { mass: 7, kelvin: 1, hole: true }, giver: { mass: 2.3, kelvin: 6300 }, hours: 62, rate: 3e14, through: 1.2e15 },
} as const;
export type PairName = keyof typeof PAIRS;
export const isPair = (x: unknown): x is PairName => typeof x === 'string' && Object.hasOwn(PAIRS, x);
/** Radius of a white dwarf, m (feed2.py). */
export const dwarfRadius = (suns: number) => 6.9e6 * det.pow(suns / .8, -.6);
export function pairSystem(spec: Spec): StarSystem {
  const k = PAIRS[spec.compact as PairName], m1 = k.eater.mass * SUN_KG, m2 = k.giver.mass * SUN_KG, a = det.cbrt(G * (m1 + m2) * (k.hours * 3600) ** 2 / (4 * Math.PI ** 2)), day = k.hours * 3600, base = { kind: 'star' as const, make: 'star' as const, about: null, orbit: null, tilt: 0, lean: 0, turn: 0, air: 0, day };
  return { spec, belts: [], pairs: [{ id: 'AB', members: ['A', 'B'], about: null, orbit: { a, e: 0, inc: 0, node: 0, peri: 0, phase: 0 } }], bodies: [
    { ...base, id: 'A', name: k.name, mass: m1, temperature: k.eater.kelvin, warmth: k.eater.kelvin, ...'hole' in k.eater ? { make: 'hole' as const, locked: false, radius: 2 * G * m1 / 299792458 ** 2, day: 1e7 } : 'day' in k.eater ? { locked: false, radius: 12000, day: k.eater.day, compact: { kind: 'neutron star', field: k.eater.field, lean: k.eater.lean, leanAt: k.eater.leanAt, pole: k.eater.pole, belt: k.eater.belt, caps: [], ...'burst' in k.eater ? { burst: k.eater.burst } : {} } }
      : { locked: true, radius: dwarfRadius(k.eater.mass), compact: { kind: 'white dwarf', field: k.eater.field, lean: k.eater.lean, leanAt: k.eater.leanAt, pole: k.eater.kelvin, belt: k.eater.kelvin, caps: [] } } },
    { ...base, id: 'B', name: 'Star that feeds it', locked: true, mass: m2, radius: a * lobe(m2 / m1), temperature: k.giver.kelvin, warmth: k.giver.kelvin, feeds: { to: 'A', rate: k.rate, through: k.through } }] };
}
