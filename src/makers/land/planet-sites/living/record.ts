import { liftOf, wet } from '../wet';
import type { ClimateSky } from '../../climate';
import { nitrogen, seaAir, type Gases } from '../../../../universe/systems/air/sea';
export { nitrogen, seaAir, type Gases };
import { gravity, type Body, type GiantLookName } from '../../../../universe/systems/record';
import { exp, hypot, whole } from '../../../../core/math/det';
import { childOf, draw } from '../../../../core/random/chain';
import type { Pigment } from '../../../../core/physics/light/colour/pigment';
import type { Water } from './water';
import { CLEAR_DUST_DEPTH, ROCK_DUST_THROWS } from '../rock-dust';
import type { Air } from '../air';
import type { StandJob, Sun, Ground } from '../standing';
import type { Vector3 } from '../../../../core/physics/light/sunlight';

export type PlanetSort = Omit<Planet, 'seed'>;
export interface Planet {
  crust?: import('../../../../universe/elements').Inventory;
  solution?: import('../../../../universe/systems/air/layers').PlanetMix['solution'];
  seed: number;
  gravity: number;
  age: number;
  water: number;
  outlines?: readonly (readonly (readonly [lat: number, lon: number])[])[];
  tectonics?: { seed: number; heat: number; grain: number };
  takes?: readonly [number, number, number];
  sea?: Partial<Water>;
  warmth: number;
  pressure: number;
  gases: Gases;
  haze: number;
  hazeKind: 'salt' | 'dust' | 'tar' | 'damp' | 'fine' | 'clear' | 'spray' | 'ice' | 'red' | 'soot' | 'sulphur';
  liquid?: { index: number; freezes: number; takes?: readonly number[]; deep?: readonly number[] };
  ground?: readonly [number, number, number];
  leaf?: Pigment;
  past?: Past;
  imagined?: number;
  suns?: number;
  day: number;
  tilt: number;
  sky?: ClimateSky;
  still?: boolean;
  lean?: number;
  giant?: boolean;
  flattening?: number;
  like?: GiantLookName;
  clouds?: 'off' | 'cheap' | 'usual' | 'fine' | 'still';
  weather?: 'first-earth';
  waves?: 'off' | 'on';
  rivers?: boolean;
}

export { wet, liftOf };

export function molar(g: Gases): number {
  const n2 = nitrogen(g);
  return 1e-3 * (28.01 * n2 + 44.01 * (g.co2 ?? 0) + 32 * (g.o2 ?? 0) + 16.04 * (g.ch4 ?? 0) + 2.016 * (g.h2 ?? 0) + 4.003 * (g.he ?? 0) + 64.07 * (g.so2 ?? 0) + 39.948 * (g.ar ?? 0) + 28.01 * (g.co ?? 0));
}
// source: ESTIMATE, textbook refractive indices; m^2 at 0.55 um. Argon and carbon monoxide: 1.000283 and 1.000335 at 0 C and one atmosphere
export function rayleigh(g: Gases): number {
  const n2 = nitrogen(g);
  return 1e-31 * (4.55 * n2 + 11.5 * (g.co2 ?? 0) + 3.9 * (g.o2 ?? 0) + 10 * (g.ch4 ?? 0) + 0.9 * (g.h2 ?? 0) + 0.066 * (g.he ?? 0) + 25 * (g.so2 ?? 0) + 4 * (g.ar ?? 0) + 5.6 * (g.co ?? 0));
}
/** The old makers of alien places gave a grain its middle radius, um, and its spread as a log-normal has them (studio-worlds/airs.py `MIE`): here as effective radius and variance (Hansen and Travis 1974). */
const spread = (um: number, wide: number, index: number, absorbs: readonly (readonly [number, number])[] | number): Omit<Air['dust'], 'depth'> => ({ radiusUm: um * exp(2.5 * wide * wide), variance: exp(wide * wide) - 1, index, absorbs: typeof absorbs === 'number' ? [[0.3, absorbs], [3, absorbs]] : absorbs });
// source: ESTIMATE, typical salt/dust/tar/ice aerosol indices
export const HAZE: Record<Planet['hazeKind'], Omit<Air['dust'], 'depth'>> = {
  salt: { radiusUm: 0.35, variance: 0.25, index: 1.42, absorbs: [[0.3, 0.002], [0.55, 0.001], [1, 0.002], [2.5, 0.01], [3, 0.15], [3.5, 0.02], [6, 0.06], [9, 0.25], [12, 0.1], [20, 0.2]] },
  dust: { radiusUm: 1.5, variance: 0.3, index: 1.5, throws: ROCK_DUST_THROWS, absorbs: [[0.38, 0.0145], [0.44, 0.0095], [0.5, 0.006], [0.55, 0.004], [0.6, 0.0024], [0.67, 0.0014], [0.75, 0.0011], [1, 0.001], [2.5, 0.002], [3, 0.03], [6, 0.05], [8, 0.2], [9.5, 0.9], [12, 0.3], [20, 0.6], [30, 0.4]] },
  tar: { radiusUm: 0.45, variance: 0.2, index: 1.65, absorbs: [[0.3, 0.2], [0.4, 0.11], [0.5, 0.045], [0.6, 0.017], [0.7, 0.009], [0.9, 0.005], [2, 0.004], [3, 0.08], [3.4, 0.12], [5, 0.02], [7, 0.06], [12, 0.04]] },
  damp: spread(0.32, 0.4, 1.38, 0.0004), fine: spread(0.17, 0.35, 1.45, 0.004), clear: spread(0.15, 0.3, 1.44, 0.003), spray: spread(1.1, 0.5, 1.5, 0.0004), ice: spread(3, 0.2, 1.31, 0),
  red: spread(1, 0.5, 1.6, [[0.38, 0.05], [0.45, 0.035], [0.55, 0.012], [0.65, 0.003], [0.72, 0.002]]), soot: spread(0.12, 0.3, 1.7, [[0.38, 0.1], [0.55, 0.08], [0.7, 0.07]]), sulphur: spread(0.7, 0.4, 1.9, [[0.38, 0.02], [0.43, 0.006], [0.48, 0.0008], [0.55, 0.0001], [0.72, 0.0001]]),
};
export function airOf(p: Planet): Air | undefined {
  if (p.giant || p.pressure < 50) return undefined;
  return { pressurePa: p.pressure, temperatureK: 0.88 * p.warmth, molarKg: molar(p.gases), rayleighM2: rayleigh(p.gases), dust: { depth: p.haze, ...HAZE[p.hazeKind] } };
}
export const DROWNED_KM = -0.06;
export const wetGround = (l: { planet?: Planet }) => !!l.planet && wet(l.planet);
export const bearsLife = (p: PlanetSort): boolean => !p.giant && (wet(p) || p.pressure > 2e4);
export const landOf = (p: Planet, field = 0) => p.giant ? undefined : { ...liftOf(p, field), ...p.crust && { crust: p.crust }, seed: p.seed, gravity: p.gravity, oldestGyr: Math.min(3.9, p.age), close: true, ...bearsLife(p) && { planet: p } };

export interface BodyLike extends Pick<Body, 'mix' | 'seaShare' | 'surfaceWarmthK' | 'like'> { make: string; mass: number; radius: number; warmth: number; air: number; day: number; tilt: number;   still?: boolean }
export interface Past { world: number; star: number; light: number }
const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// source: Kiang et al. 2007
export function leafOf(past: Past): Pigment {
  const s = childOf(past.world, 'community'), u = (n: string) => draw(s, `leaf.${n}`), red = step(4700, 3300, past.star), white = step(6300, 7600, past.star), dim = step(0.8, 0.35, past.light);
  return { chl: 22 + 34 * u('chl') + 14 * dim, car: 7 + 8 * u('car') + 14 * white, ant: 6 * whole(u('ant'), 4) + 14 * red * u('dark'), brown: 0.02, ...red > 0.05 && { dusk: Number((red * (0.35 + 0.65 * u('dusk'))).toFixed(3)) }, body: 0.6 + 0.25 * white };
}
export function fromBody(b: BodyLike, seed: number, ageGyr: number, past?: Past): Planet {
  const giant = b.make === 'giant' || b.make === 'neptune', warmth = b.surfaceWarmthK ?? b.warmth, cold = warmth < 150, sea = b.make === 'sea';
  const gases: Gases = b.mix?.gases ?? (giant ? { h2: 0.86, he: 0.136, ch4: 0.003 } : cold ? { ch4: 0.03 } : sea ? { o2: 0.2, co2: 0.0004 } : { co2: 0.95 });
  return { seed, ...b.mix && !giant && { crust: b.mix.layers.crust, solution: b.mix.solution }, gravity: gravity(b), age: ageGyr, water: sea ? b.seaShare ?? 0.5 + 0.42 * ((seed * 0.61803398875) % 1) : 0, warmth, pressure: b.air, gases, haze: giant ? 0 : cold ? 3 : sea ? 0.12 : CLEAR_DUST_DEPTH * Math.min(1, b.air / 700),
    hazeKind: cold ? 'tar' : sea ? 'salt' : 'dust', ...(sea && !cold && past ? { ...(b.mix?.measured ? undefined : b.mix?.climate ?? seaAir(past, ageGyr)), leaf: leafOf(past), past } : {}), day: Math.abs(b.day), tilt: b.tilt, ...(giant ? { giant: true, ...b.like && { like: b.like } } : {}), ...(b.still ? { still: true } : {}) };
}

export const WORLDS = {
  wet: { seed: 11, gravity: 9.6, age: 4.4, water: 0.68, warmth: 288, pressure: 101325, gases: { o2: 0.2, co2: 0.0004 }, haze: 0.1, hazeKind: 'salt', day: 86164, tilt: 0.4 },
  dry: { seed: 4, gravity: 3.71, age: 3.85, water: 0, warmth: 215, pressure: 700, gases: { co2: 0.96 }, haze: CLEAR_DUST_DEPTH, hazeKind: 'dust', day: 88775, tilt: 0.44 },
  thick: { seed: 23, gravity: 12.5, age: 3, water: 0.35, warmth: 318, pressure: 6e5, gases: { co2: 0.55, ch4: 0.001 }, haze: 0.35, hazeKind: 'tar', day: 210000, tilt: 0.2 },
  giant: { seed: 7, gravity: 10.44, age: 4.5, water: 0, warmth: 95, pressure: 1e5, gases: { h2: 0.86, he: 0.136, ch4: 0.003 }, haze: 0, hazeKind: 'tar', day: 38362, tilt: 0.466, lean: 1.12, giant: true, like: 'saturn', flattening: 0.09796 },
} as const satisfies Record<string, Planet>;
// source: von Zahn et al. 1998 (helium), Wong et al. 2004 (methane), Seiff et al. 1998 (165 K at the 1 bar of `pressure`), NASA Jupiter fact sheet
export const JUPITER = { seed: 5, gravity: 24.8, age: 4.5, water: 0, warmth: 165, pressure: 1e5, gases: { h2: 0.862, he: 0.136, ch4: 0.002 }, haze: 0, hazeKind: 'tar', day: 35730, tilt: 0.0546, lean: 0, giant: true, like: 'jupiter', flattening: 0.06487 } as const satisfies Planet;
export type WorldName = keyof typeof WORLDS;

export function sunsOf(job: Pick<StandJob<unknown>, 'ways' | 'lights' | 'dayS'>): (t: number) => Sun[] {
  return t => job.ways.map((w, k) => { const x = Math.min(Math.max(t / job.dayS, 0), 1) * (w.length - 1) || 0, i = Math.min(Math.floor(x), Math.max(w.length - 2, 0)), a = w[i]!, b = w[Math.min(i + 1, w.length - 1)]!, v = [0, 1, 2].map(c => a[c]! + (b[c]! - a[c]!) * (x - i)), l = hypot(v[0]!, v[1]!, v[2]!); return { way: v.map(c => c / l) as Vector3, light: job.lights[k]! }; });
}
export const dry = (land: { planet?: Planet }, height: Ground['height']): Ground['height'] => land.planet && wet(land.planet) ? (d, cellM) => Math.max(0, height(d, cellM)) : height;
