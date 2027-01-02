import { solarLuminosityW } from '../../../core/physics/constants';
import { childOf } from '../../../core/random/chain';
import * as det from '../../../core/math/det';
import { balance, radiusOf } from '../bodies';
import { acos, Chance, clamp, log10Deterministic, rayleigh, STREAM_IDS, ten } from '../chance';
import { retain, type Ingredients } from '../discs/ingredients';
import { setLayers } from './layers';
import { bodyAlbedo } from './albedo';
import { AU, EARTH_KG, EARTH_M, SUN_KG, type Body, type Make, type Orbit, type Spec } from '../record';
import { gravityM3KgS2 as G, kepler3 } from '../../../core/physics/orbits/period';
import type { Seedling } from '../orbits/seeds';

const TAU = 2 * Math.PI, SUN_W = solarLuminosityW, pow = det.pow;
const roundTo = (x: number, digits = 6) => Number(x.toPrecision(digits));

export function ground(chance: number, m: number, radius: number, water: number, flux: number, bare: number, suns: number, cold: boolean): { air: number; make: Make } {
  // source: ESTIMATE, escape speed^4 vs starlight flux
  const v2 = m / radius, shore = v2 * v2 * 120 * pow(suns, .9) / Math.max(flux, 1e-9);
  const air = shore < 1 ? 0 : Math.min(bare < 90 ? 1.25e4 * det.exp(830 * (1 / 63 - 1 / Math.max(bare, 10))) : Infinity, 1e5 * ten(clamp(1.1 * chance + .9 * log10Deterministic(m) + .4 * Math.min(log10Deterministic(shore), 3) - .2 + (bare > 300 ? 1.2 : bare < 200 ? -1 : 0), -3, 2.6)));
  return { air, make: surfaceAt(air, water, bare, cold) };
}
export function surfaceAt(pressurePa: number, water: number, bareK: number, cold: boolean): Make {
  if (pressurePa > 5e5 || pressurePa > 2e4 && bareK > 330) return 'cloud';
  if (water > 5e-5 && pressurePa > 2e4 && bareK > 235 && bareK < 330) return 'sea';
  return water > .05 || bareK < 170 && cold ? 'ice' : 'rock';
}
// source: Robinson and Catling 2014, air mixes from the level of 0.1 bar down; ESTIMATE of the power, 0.17 takes Venus from 232 K there to 735 K under 92 bar
export const groundUnderCloudK = (warmthK: number, pressurePa: number): number => warmthK * det.pow(Math.max(1, pressurePa / 1e4), 0.17);
const groundK = (make: Make, warmthK: number, pressurePa: number) => make === 'cloud' ? groundUnderCloudK(warmthK, pressurePa) : warmthK;
// source: OURS, a warmth measured today goes with the warmth that the law gives the ground: by as much as that has changed, and not at all once the ground is another
export const measuredGroundK = (today: Pick<Body, 'make' | 'warmth' | 'air' | 'surfaceWarmthK'>, make: Make, warmthK: number, pressurePa: number): number | undefined =>
  today.surfaceWarmthK === undefined || make !== today.make ? undefined : today.surfaceWarmthK * groundK(make, warmthK, pressurePa) / groundK(today.make, today.warmth, today.air);
export function planet(c: Chance, p: Seedling & { sample: Ingredients }, seed: number, about: string, host: number, watts: number, spec: Spec, sway: number, tip: number): Body {
  const { a, own: j, sample } = p, flux = watts / SUN_W / (a * a);
  const e = p.e ?? Math.min(rayleigh(c.u(STREAM_IDS.orbit, j, 0), sway), .6) * (a < .05 ? .2 : 1);
  const bare = balance(watts / SUN_W, a, 0, e);
  const mix = retain(sample, p.m, flux, bare, spec.age);
  const { iron, water, gas } = mix, m = p.m * (1 - mix.lost);
  const r0 = radiusOf(m, iron, water, gas, flux, bare, spec.age), solidly = ground(c.n(STREAM_IDS.air, j, 1), m, r0, water, flux, bare, host / SUN_KG, sample.delivered === 1);
  const make: Make = gas > .3 ? 'giant' : gas > 0 ? 'neptune' : solidly.make, air = gas > 0 ? 0 : solidly.air;
  const warmth = balance(watts / SUN_W, a, bodyAlbedo(make, air), e), radius = radiusOf(m, iron, water, gas, flux, warmth, spec.age);
  const mass = m * EARTH_KG, R = radius * EARTH_M, tear = Math.sqrt(G * mass / (R * R * R)), big = gas > .05, year = kepler3(a * AU, host + mass);
  const w = tear * (big ? clamp(.24 * ten(.18 * c.n(STREAM_IDS.spin, j, 0)), .05, .6) : clamp(.12 * ten(.45 * c.n(STREAM_IDS.spin, j, 0)), .002, .5)), A = a * AU;
  const lock = w * A * A * A * A * A * A * (big ? .25 : .33) * mass * (big ? 1e5 : 100) / (3 * G * host * host * (big ? .38 : .3) * R * R * R) / 3.15576e16, locked = spec.age > lock;
  const orbit: Orbit = { a: roundTo(A), e: roundTo(e), inc: roundTo(rayleigh(c.u(STREAM_IDS.orbit, j, 1), tip)), node: roundTo(TAU * c.u(STREAM_IDS.orbit, j, 2)), peri: roundTo(TAU * c.u(STREAM_IDS.orbit, j, 3)), phase: roundTo(c.u(STREAM_IDS.orbit, j, 4)) };
  const tilt = locked ? 0 : big && c.u(STREAM_IDS.spin, j, 2) < .8 ? rayleigh(c.u(STREAM_IDS.spin, j, 1), .28) : c.u(STREAM_IDS.spin, j, 2) < .7 ? rayleigh(c.u(STREAM_IDS.spin, j, 1), .4) : acos(1 - 2 * c.u(STREAM_IDS.spin, j, 3));
  const day = locked ? year : TAU / (TAU / year + (w - TAU / year) * (1 - spec.age / lock));
  const body: Body = { id: '', name: '', kind: 'planet', make, about, orbit, mass: roundTo(mass), radius: roundTo(R), temperature: 0, day: roundTo(day), tilt: roundTo(Math.min(tilt, Math.PI)), lean: roundTo(TAU * c.u(STREAM_IDS.spin, j, 4)), turn: roundTo(c.u(STREAM_IDS.spin, j, 5)), locked, warmth: roundTo(warmth, 4), air: roundTo(air, 3), seed };
  const past = { world: childOf(seed, 'world'), light: flux };
  return setLayers(body, mix, spec.age, past, pressurePa => gas > 0 ? make : surfaceAt(pressurePa, water, bare, sample.delivered === 1),
    (surface, pressurePa) => roundTo(balance(watts / SUN_W, a, bodyAlbedo(surface, pressurePa), e), 4));
}

