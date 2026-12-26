/**
 * One record says what a living planet is: how much water, how warm, which air, how fast it turns, and a seed. Its land, its air,
 * its weather map, sea, clouds and bands all follow from it (docs/ports/port-living-planet.md). `fromBody` makes one from a body of a
 * star system's record (cloud/port-systems, src/universe/systems/record.ts), by the names of its fields alone, so neither needs the other.
 */
import { childOf, draw } from '../../../core/chain';
import type { Pigment } from '../../../core/pigment';
import type { Water } from './water';
import type { Air } from '../../../engine/body/air';
import type { Land } from '../land/relief';

/** Shares by number of molecules; what is missing to 1 is nitrogen. Water vapour is not counted: the weather gives it. */
export interface Gases { co2?: number; o2?: number; ch4?: number; h2?: number; he?: number; so2?: number }
export interface Planet {
  seed: number;
  /** m s-2; Gyr */
  gravity: number; age: number;
  /** Share of the surface under the sea, 0 to 1. */
  water: number;
  /** Its lands, where they are known: outlines in degrees of latitude and longitude. Then `water` does not count. */
  outlines?: readonly (readonly (readonly [lat: number, lon: number])[])[];
  /** What that water takes, 1/m at 0.61, 0.55 and 0.465 um, where it is not the sea of an earth. */
  takes?: readonly [number, number, number];
  /** What is in the water of its sea, where a place says so (water.ts Water): what is left out is as the open sea of this world has it. Seen from above and from inside alike. */
  sea?: Partial<Water>;
  /** Mean warmth at sea level, K. */
  warmth: number;
  /** Pa at sea level; 0: no air. */
  pressure: number; gases: Gases;
  /** Depth of its haze or dust at 0.55 um over level ground, and what it is. */
  haze: number; hazeKind: 'salt' | 'dust' | 'tar' | 'damp' | 'fine' | 'clear' | 'spray' | 'ice' | 'red' | 'soot' | 'sulphur';
  /** What lies in its lakes and rivers, where that is not water: how it bends light, and the warmth, K, below which it is ice. */
  liquid?: { index: number; freezes: number; /** Light lost in it, 1/m, and what a deep body of it sends back, at the three colours of old makers (kinds/planet/land/paint.ts PAINT_UM). Left out: clear water. */ takes?: readonly number[]; deep?: readonly number[] };
  /** Colour of its bare ground, as a look rather than a measurement: light sent back at 0.61, 0.55 and 0.465 um, linear, 0 to 1. Its soils keep their differences; leaves and snow stay as they are, and so does its heat. Absent: its soils' own. */
  ground?: readonly [number, number, number];
  /** What its leaves are green with, or not green: pigments of one leaf (core/pigment.ts). Absent: an ordinary green leaf. */
  leaf?: Pigment;
  /** Its own past, from which its lineages of plants come (makers/flora/trees/wild.ts). Absent: only the known kinds grow. */
  past?: Past;
  /** Seed of the imagined life it carries (universe/common.ts). Absent: none, and its ground is the ordinary one. */
  imagined?: number;
  /** With that seed only: how many suns of nearly the same light it circles together, where there are several. */
  suns?: number;
  /** Seconds a turn, and the pole's tilt, rad. */
  day: number; tilt: number;
  /** One face always to its star: the sun stands in its sky. */
  still?: boolean;
  /** Direction of that tilt, rad: 0 square to the line to the sun when its year begins (even days and nights), a quarter turn: a pole towards the sun. */
  lean?: number;
  /** A ball of gas without ground: bands and storms are its surface. */
  giant?: boolean;
  /** Of a ball of gas: the known one whose weather and air it has. Without it its warmth says (kinds/planet/giants/look.ts). */
  like?: 'jupiter' | 'saturn' | 'neptune' | 'uranus' | 'hot' | 'veiled' | 'puffy' | 'helium' | 'spinner' | 'dwarf' | 'losing';
  /** Switches of its parts, all on when absent. `clouds` also bounds their cost (clouds.ts). */
  clouds?: 'off' | 'cheap' | 'usual' | 'fine' | 'still'; /** Its weather, sky and clouds are the old makers' (src/kinds/weather), where the bands are the eye's; `clouds` is then what stands in elsewhere. */ weather?: 'first-earth'; waves?: 'off' | 'on'; rivers?: boolean;
}

/** Which vapour can be a sea and clouds: water, where it is neither frozen through nor boiling. */
export const wet = (p: Planet) => !p.giant && p.water > 0 && p.pressure > 1000 && p.warmth > 235 && p.warmth < 372 + 28 * Math.log10(p.pressure / 101325);

/** kg a mole. */
export function molar(g: Gases): number {
  const n2 = 1 - (g.co2 ?? 0) - (g.o2 ?? 0) - (g.ch4 ?? 0) - (g.h2 ?? 0) - (g.he ?? 0) - (g.so2 ?? 0);
  return 1e-3 * (28.01 * n2 + 44.01 * (g.co2 ?? 0) + 32 * (g.o2 ?? 0) + 16.04 * (g.ch4 ?? 0) + 2.016 * (g.h2 ?? 0) + 4.003 * (g.he ?? 0) + 64.07 * (g.so2 ?? 0));
}
/** Rayleigh cross-sections at 0.55 um, m2: textbook refractive indices (PRIOR), good to some 3 %. */
export function rayleigh(g: Gases): number {
  const n2 = 1 - (g.co2 ?? 0) - (g.o2 ?? 0) - (g.ch4 ?? 0) - (g.h2 ?? 0) - (g.he ?? 0) - (g.so2 ?? 0);
  return 1e-31 * (4.55 * n2 + 11.5 * (g.co2 ?? 0) + 3.9 * (g.o2 ?? 0) + 10 * (g.ch4 ?? 0) + 0.9 * (g.h2 ?? 0) + 0.066 * (g.he ?? 0) + 25 * (g.so2 ?? 0));
}
/** The old makers of alien places gave a grain its middle radius, um, and its spread as a log-normal has them (studio-worlds/airs.py `MIE`): here as effective radius and variance (Hansen and Travis 1974). */
const spread = (um: number, wide: number, index: number, absorbs: readonly (readonly [number, number])[] | number): Omit<Air['dust'], 'depth'> => ({ radiusUm: um * Math.exp(2.5 * wide * wide), variance: Math.exp(wide * wide) - 1, index, absorbs: typeof absorbs === 'number' ? [[0.3, absorbs], [3, absorbs]] : absorbs });
/** Grains of haze: sea salt and sulphate drops, desert dust, and the tar of a methane air. Imaginary index by wavelength: shapes in round numbers (PRIOR). */
const HAZE: Record<Planet['hazeKind'], Omit<Air['dust'], 'depth'>> = {
  salt: { radiusUm: 0.35, variance: 0.25, index: 1.42, absorbs: [[0.3, 0.002], [0.55, 0.001], [1, 0.002], [2.5, 0.01], [3, 0.15], [3.5, 0.02], [6, 0.06], [9, 0.25], [12, 0.1], [20, 0.2]] },
  dust: { radiusUm: 1.5, variance: 0.3, index: 1.5, absorbs: [[0.38, 0.0145], [0.44, 0.0095], [0.5, 0.006], [0.55, 0.004], [0.6, 0.0024], [0.67, 0.0014], [0.75, 0.0011], [1, 0.001], [2.5, 0.002], [3, 0.03], [6, 0.05], [8, 0.2], [9.5, 0.9], [12, 0.3], [20, 0.6], [30, 0.4]] },
  tar: { radiusUm: 0.45, variance: 0.2, index: 1.65, absorbs: [[0.3, 0.2], [0.4, 0.11], [0.5, 0.045], [0.6, 0.017], [0.7, 0.009], [0.9, 0.005], [2, 0.004], [3, 0.08], [3.4, 0.12], [5, 0.02], [7, 0.06], [12, 0.04]] },
  damp: spread(0.32, 0.4, 1.38, 0.0004), fine: spread(0.17, 0.35, 1.45, 0.004), clear: spread(0.15, 0.3, 1.44, 0.003), spray: spread(1.1, 0.5, 1.5, 0.0004), ice: spread(3, 0.2, 1.31, 0),
  red: spread(1, 0.5, 1.6, [[0.38, 0.05], [0.45, 0.035], [0.55, 0.012], [0.65, 0.003], [0.72, 0.002]]), soot: spread(0.12, 0.3, 1.7, [[0.38, 0.1], [0.55, 0.08], [0.7, 0.07]]), sulphur: spread(0.7, 0.4, 1.9, [[0.38, 0.02], [0.43, 0.006], [0.48, 0.0008], [0.55, 0.0001], [0.72, 0.0001]]),
};
export function airOf(p: Planet): Air | undefined {
  if (p.giant || p.pressure < 50) return undefined;
  return { pressurePa: p.pressure, temperatureK: 0.88 * p.warmth, molarKg: molar(p.gases), rayleighM2: rayleigh(p.gases), dust: { depth: p.haze, ...HAZE[p.hazeKind] } };
}
/** Ground under more water than this, km over the zero of height, is not seen from above; and whether a ground has a sea at all. */
export const DROWNED_KM = -0.06;
export const wetGround = (l: Land) => !!l.planet && wet(l.planet);
/** Ground that knows its planet. The cratered world of kinds/planet/land/relief.ts is drawn where no water ever ran. */
export const landOf = (p: Planet): Land | undefined => p.giant ? undefined : { seed: p.seed, gravity: p.gravity, oldestGyr: Math.min(3.9, p.age), close: true, ...(wet(p) || p.pressure > 2e4 ? { planet: p } : {}) };

/** Fields of a star system's body that a planet is read from. */
export interface BodyLike { make: string; mass: number; radius: number; warmth: number; air: number; day: number; tilt: number; /** One face always to its star. */ still?: boolean }
/** What a world's own past makes of its air and leaves. `world`: its seed in the chain; `star`: its sun's warmth, K; `light`: of its sun, over what the Earth gets. */
export interface Past { world: number; star: number; light: number }
const step = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/**
 * Air of a world with a sea. Leaves need air with oxygen, and oxygen comes only when life has filled all that takes it up: some 2.3 billion years here, sooner or later elsewhere, and life itself takes its time.
 * Before that the air has carbon dioxide and, where there is life, marsh gas and its haze. Rock takes carbon dioxide out of warm wet air, so what gets little light keeps much of it (Walker, Hays and Kasting 1981).
 * One world is known: the spread about it is OURS.
 */
export function seaAir(past: Past, ageGyr: number): { gases: Gases; haze: number; hazeKind: Planet['hazeKind'] } {
  const s = childOf(past.world, 'land', 1), u = (n: string) => draw(s, `air.${n}`), rise = 1.1 + 3.2 * u('oxygen') ** 1.3, up = step(rise - 0.3, rise + 0.5, ageGyr), begun = ageGyr > 0.3 + 1.2 * u('begins');
  const co2 = Math.min(0.8, 4e-4 * 10 ** (3 * step(0.95, 0.45, past.light) + 1.2 * (u('rock') - 0.5) + 1.3 * (1 - up))), o2 = up * (0.06 + 0.28 * u('leaves')), ch4 = begun && up < 0.5 ? 0.002 * u('marsh') : 0, thick = ch4 > 0.001;
  return { gases: { ...o2 > 0.005 && { o2: Number(o2.toFixed(3)) }, co2: Number(co2.toPrecision(3)), ...ch4 > 0 && { ch4: Number(ch4.toPrecision(2)) } }, haze: Number((thick ? 0.2 + 0.4 * u('haze') : 0.05 + 0.22 * u('haze') ** 1.5).toFixed(3)), hazeKind: thick ? 'tar' : (['salt', 'damp', 'clear', 'spray'] as const)[Math.floor(4 * u('grain'))]! };
}
/** The pigments that a world's plants share, by the light they live on: under a red star next to all of it is needed and leaves are near black, under a white one the blue is too much and is screened by yellow (Kiang and others 2007). Its kinds differ about this. */
export function leafOf(past: Past): Pigment {
  const s = childOf(past.world, 'community'), u = (n: string) => draw(s, `leaf.${n}`), red = step(4700, 3300, past.star), white = step(6300, 7600, past.star), dim = step(0.8, 0.35, past.light);
  return { chl: 22 + 34 * u('chl') + 14 * dim, car: 7 + 8 * u('car') + 14 * white, ant: 6 * u('ant') ** 4 + 14 * red * u('dark'), brown: 0.02, ...red > 0.05 && { dusk: Number((red * (0.35 + 0.65 * u('dusk'))).toFixed(3)) }, body: 0.6 + 0.25 * white };
}
/** What a body of a star system's record is as a planet. The gases follow from how much air there is and how warm it is (OURS: the solar system's planets put in order). */
export function fromBody(b: BodyLike, seed: number, ageGyr: number, past?: Past): Planet {
  const gravity = 6.6743e-11 * b.mass / (b.radius * b.radius), giant = b.make === 'giant' || b.make === 'neptune', cold = b.warmth < 150, sea = b.make === 'sea';
  const gases: Gases = giant ? { h2: 0.86, he: 0.136, ch4: 0.003 } : cold ? { ch4: 0.03 } : sea ? { o2: 0.2, co2: 0.0004 } : { co2: 0.95 };
  return { seed, gravity, age: ageGyr, water: sea ? 0.5 + 0.42 * ((seed * 0.61803398875) % 1) : 0, warmth: b.warmth, pressure: b.air, gases, haze: giant ? 0 : cold ? 3 : sea ? 0.12 : 0.4 * Math.min(1, b.air / 700),
    hazeKind: cold ? 'tar' : sea ? 'salt' : 'dust', ...(sea && !cold && past ? { ...seaAir(past, ageGyr), leaf: leafOf(past), past } : {}), day: Math.abs(b.day), tilt: b.tilt, ...(giant ? { giant: true } : {}), ...(b.still ? { still: true } : {}) };
}

/** The first four, on which everything is tried. */
export const WORLDS = {
  wet: { seed: 11, gravity: 9.6, age: 4.4, water: 0.68, warmth: 288, pressure: 101325, gases: { o2: 0.2, co2: 0.0004 }, haze: 0.1, hazeKind: 'salt', day: 86164, tilt: 0.4 },
  dry: { seed: 4, gravity: 3.71, age: 3.85, water: 0, warmth: 215, pressure: 700, gases: { co2: 0.96 }, haze: 0.4, hazeKind: 'dust', day: 88775, tilt: 0.44 },
  thick: { seed: 23, gravity: 12.5, age: 3, water: 0.35, warmth: 318, pressure: 6e5, gases: { co2: 0.55, ch4: 0.001 }, haze: 0.35, hazeKind: 'tar', day: 210000, tilt: 0.2 },
  giant: { seed: 7, gravity: 10.44, age: 4.5, water: 0, warmth: 95, pressure: 1e5, gases: { h2: 0.86, he: 0.136, ch4: 0.003 }, haze: 0, hazeKind: 'tar', day: 38362, tilt: 0.466, lean: 1.12, giant: true, like: 'saturn' },
} as const satisfies Record<string, Planet>;
export type WorldName = keyof typeof WORLDS;
