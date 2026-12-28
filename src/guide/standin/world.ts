import { waterTemperatureK } from '../../core/physics/matter/vapour';
import { gasConstantJMolK } from '../../core/physics/constants';
import { child, uniform, type Name } from '../../universe/census/chance';
import { exp, log, pow } from '../../core/math/det';
import type { Sun, World } from '../shapes';

type MetresPerS2 = number;
type Kilometres = number;
type KgPerCubicM = number;
type Bar = number;
type Celsius = number;
type Kelvin = number;
type WattsPerSqM = number;
type Hours = number;
type Days = number;
type Degrees = number;
type MetresPerYear = number;
type UnitInterval = number;
type MetresPerS = number;
type Gigayears = number;

export interface State {
  name: Name;
  kind: World['kind'];
  g: MetresPerS2;
  radius: Kilometres;
  air: KgPerCubicM;
  p: Bar;
  o2: Bar;
  t: Celsius;
  swing: Celsius;
  star: Kelvin;
  flux: WattsPerSqM;
  locked: boolean;
  day: Hours;
  year: Days;
  tilt: Degrees;
  rain: MetresPerYear;
  marsh: UnitInterval;
  wind: MetresPerS;
  sea: UnitInterval;
  fire: UnitInterval;
  age: Gigayears;
  life: boolean;
  people: boolean;
  rings: boolean;
  suns: number;
  moons: number;
}
const near = (n: Name, lane: number, spread: number) => { let s = 0; for (let i = 0; i < 6; i++) s += uniform(n, lane + i); return (s - 3) * 1.414 * spread; };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const given = new WeakMap<World, State>();
export function stateOf(w: World, suns: readonly Sun[], ageGyr: number, moonOf?: { days: number; au: number }): State {
  const known = given.get(w); if (known) return known;
  const n = child(w.name, 7000), u = (l: number) => uniform(n, l), s = suns[0]!, light = suns.filter(q => q.far < 1).reduce((a, q) => a + q.light, 0) || s.light;
  const au = moonOf?.au ?? w.far, g = 9.81 * w.mass / (w.radius * w.radius), year = 365.25 * Math.sqrt(au * au * au / Math.max(0.05, s.mass));
  const locked = moonOf ? false : w.far < 0.46 * pow(s.mass, 1 / 3), solid = w.mass <= 4.5;
  const hold = clamp(g * w.radius / (w.kelvin / 288) - 0.18, 0, 6), bar = !solid ? 1 : hold <= 0 ? 0 : hold * exp(near(n, 1, 0.7) - 0.4) * (u(8) < 0.08 ? 30 : 1);
  const p = bar < 0.002 ? 0 : bar, t = w.kelvin - 273.15, wet = w.water > 0.05 && t > -30 && p > 0.02 && t < waterTemperatureK(p * 1e5) - 288, life = w.life;
  const day = locked ? year * 24 : moonOf ? moonOf.days * 24 : clamp(exp(log(22) + near(n, 10, 0.55)), 5, 900);
  return {
    name: w.name, kind: w.kind, g, radius: w.radius * 6371, p, air: p * 1e5 * 0.031 / (gasConstantJMolK * w.kelvin), o2: life ? Math.min(p * 0.4, 0.1 + 0.22 * u(20)) : 0,
    t, swing: locked ? 0 : (p > 0 ? 9 / Math.sqrt(Math.max(0.05, p)) : 90) * (0.5 + u(21)) * Math.min(3, Math.sqrt(day / 24)), star: s.kelvin, flux: 1361 * light / (au * au), locked, day, year,
    tilt: locked ? 0 : Math.round(clamp(Math.abs(near(n, 22, 18)) + 2, 0, 88)), rain: wet ? w.water * exp(near(n, 28, 0.6)) * 1.1 : 0, marsh: wet ? 0.25 * u(34) * u(34) : 0, wind: p > 0 ? 5 * exp(near(n, 35, 0.45)) / Math.sqrt(Math.max(0.3, Math.sqrt(p))) : 0,
    sea: t > -20 && p > 0.02 && t < waterTemperatureK(p * 1e5) - 288 ? clamp(w.water * 1.05 - 0.12 * u(41), 0, 0.96) : 0, fire: clamp(0.35 * Math.sqrt(w.mass) + 0.5 * u(42) * u(43) + (w.kind === 'lava world' ? 0.6 : 0) - 0.03 * ageGyr, 0, 1), age: ageGyr,
    life, people: w.people, rings: w.rings, suns: suns.length, moons: w.moons.length,
  };
}
// source: creature generator growth law (g/m2/yr)
export const growth = (s: State) => Math.min(3000 / (1 + exp(1.315 - 0.119 * s.t)), 3000 * (1 - exp(-0.664 * s.rain))) * Math.min(1.2, s.flux / 1000 * (s.locked ? 1.5 : 1));
export const solid = (s: State) => !['gas dwarf', 'ice giant', 'gas giant', 'hot giant'].includes(s.kind);
