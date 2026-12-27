import { childOf } from '../../../core/chain';
import * as det from '../../det';
import { balance, radiusOf } from '../bodies';
import { acos, Chance, clamp, lg, rayleigh, S, ten } from '../chance';
import { retain, type Ingredients } from '../discs/ingredients';
import { differentiate } from './layers';
import { AU, EARTH_KG, EARTH_M, G, SUN_KG, kepler3, type Body, type Make, type Orbit, type Spec } from '../record';
import type { Seedling } from '../orbits/seeds';

const TAU = 2 * Math.PI, SUN_W = 3.828e26, pow = det.pow;
const roundTo = (x: number, digits = 6) => Number(x.toPrecision(digits));

/** What light and pull make of a ball that is no gas: air on it, sea, ice or bare rock. One law for planets and moons. `bare`: its warmth if it sent nothing back, tides counted; `cold`: it was born beyond the snow line. */
export function ground(chance: number, m: number, radius: number, water: number, flux: number, bare: number, suns: number, cold: boolean): { air: number; make: Make } {
  // Air on rock stays where gravity beats starlight: a law of escape speed to the fourth against light received (PRIOR).
  const v2 = m / radius, shore = v2 * v2 * 120 * pow(suns, .9) / Math.max(flux, 1e-9);
  // In the cold nitrogen lies on the ground as snow, and the air is no more than what that gives off.
  const air = shore < 1 ? 0 : Math.min(bare < 90 ? 1.25e4 * det.exp(830 * (1 / 63 - 1 / Math.max(bare, 10))) : Infinity, 1e5 * ten(clamp(1.1 * chance + .9 * lg(m) + .4 * Math.min(lg(shore), 3) - .2 + (bare > 300 ? 1.2 : bare < 200 ? -1 : 0), -3, 2.6)));
  return { air, make: surfaceAt(air, water, bare, cold) };
}
export function surfaceAt(pressurePa: number, water: number, bareK: number, cold: boolean): Make {
  if (pressurePa > 5e5 || pressurePa > 2e4 && bareK > 330) return 'cloud';
  if (water > 5e-5 && pressurePa > 2e4 && bareK > 235 && bareK < 330) return 'sea';
  return water > .05 || bareK < 170 && cold ? 'ice' : 'rock';
}
export const BACK = { giant: .34, neptune: .3, cloud: .65, sea: .29, ice: .5, rock: .15 } as Record<Make, number>;

/** A planet as it is by mass, place and light. */
export function planet(c: Chance, p: Seedling & { sample: Ingredients }, seed: number, about: string, host: number, watts: number, spec: Spec, sway: number, tip: number): Body {
  const { a, own: j, sample } = p, flux = watts / SUN_W / (a * a);
  const e = p.e ?? Math.min(rayleigh(c.u(S.orbit, j, 0), sway), .6) * (a < .05 ? .2 : 1);
  const bare = balance(watts / SUN_W, a, 0, e);
  const mix = retain(sample, p.m, flux, bare, spec.age);
  const { iron, water, gas } = mix, m = p.m * (1 - mix.lost);
  const r0 = radiusOf(m, iron, water, gas, flux, bare, spec.age), solidly = ground(c.n(S.air, j, 1), m, r0, water, flux, bare, host / SUN_KG, sample.delivered === 1);
  const make: Make = gas > .3 ? 'giant' : gas > 0 ? 'neptune' : solidly.make, air = gas > 0 ? 0 : solidly.air;
  const warmth = balance(watts / SUN_W, a, BACK[make], e), radius = radiusOf(m, iron, water, gas, flux, warmth, spec.age);
  // Turning: a share of the speed that would tear it apart, slowed by the star's tides until it is locked.
  const mass = m * EARTH_KG, R = radius * EARTH_M, tear = Math.sqrt(G * mass / (R * R * R)), big = gas > .05, year = kepler3(a * AU, host + mass);
  const w = tear * (big ? clamp(.24 * ten(.18 * c.n(S.spin, j, 0)), .05, .6) : clamp(.12 * ten(.45 * c.n(S.spin, j, 0)), .002, .5)), A = a * AU;
  const lock = w * A * A * A * A * A * A * (big ? .25 : .33) * mass * (big ? 1e5 : 100) / (3 * G * host * host * (big ? .38 : .3) * R * R * R) / 3.15576e16, locked = spec.age > lock;
  const orbit: Orbit = { a: roundTo(A), e: roundTo(e), inc: roundTo(rayleigh(c.u(S.orbit, j, 1), tip)), node: roundTo(TAU * c.u(S.orbit, j, 2)), peri: roundTo(TAU * c.u(S.orbit, j, 3)), phase: roundTo(c.u(S.orbit, j, 4)) };
  const tilt = locked ? 0 : big && c.u(S.spin, j, 2) < .8 ? rayleigh(c.u(S.spin, j, 1), .28) : c.u(S.spin, j, 2) < .7 ? rayleigh(c.u(S.spin, j, 1), .4) : acos(1 - 2 * c.u(S.spin, j, 3));
  const day = locked ? year : TAU / (TAU / year + (w - TAU / year) * (1 - spec.age / lock));
  const body: Body = { id: '', name: '', kind: 'planet', make, about, orbit, mass: roundTo(mass), radius: roundTo(R), temperature: 0, day: roundTo(day), tilt: roundTo(Math.min(tilt, Math.PI)), lean: roundTo(TAU * c.u(S.spin, j, 4)), turn: roundTo(c.u(S.spin, j, 5)), locked, warmth: roundTo(warmth, 4), air: roundTo(air, 3), seed };
  const past = { world: childOf(seed, 'world'), light: flux };
  for (;;) {
    body.mix = differentiate(body, mix, spec.age, past);
    body.air = body.mix.pressurePa;
    if (gas > 0) return body;
    const surface = surfaceAt(body.air, water, bare, sample.delivered === 1);
    if (surface === body.make) return body;
    body.make = surface;
    body.warmth = roundTo(balance(watts / SUN_W, a, BACK[surface], e), 4);
  }
}

