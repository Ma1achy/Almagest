/**
 * Effects of air, ice, water and wind over an old place, from cloud/planet-effects (tools/objects/planet-effects: state.rs, shots.rs). None has a switch: a place has a state, and how much of each effect
 * there is follows from it by a law that gives nothing where its means are missing. What hangs in the air goes into the march of the air (engine/body/shaders/mist.wgsl, sort 7, `mist_law`).
 */
import type { V3 } from '../../../core/light/sunlight';
import type { CurtainName } from '../../../kinds/aurora/index';
import type { Maker } from '../makers';

/** What the air and ground of a place are like (state.rs, State). */
export interface State {
  /** Air at 2 m, C. */ t: number; /** Relative humidity over water. */ rh: number; /** Ten-minute wind 8 m up, m/s. */ wind: number; /** Ground warmer than the air by, K. */ excess: number;
  /** Dry fine dust that can be lifted: share of ground. */ dust: number; /** Loose snow: share of ground, and hours since it fell. */ snow: number; snowAge: number;
  /** Dry haze near the ground, share of light lost in 1 km. */ haze: number; /** Depth of high ice cloud, straight up. */ cirrus: number;
  /** Ice cloud 83 km up, seen after sunset. */ nightCloud: number;
  /** Plants shedding pollen, seeds with sails, leaves ready to fall, and fireflies, each 0 to 1. */ pollen: number; seeds: number; fall: number; fireflies: number;
  /** Melt near by, K. */ lava: number; /** Seconds since rock came down. */ rockfall: number; /** How high a geyser throws, m. */ geyser: number;
}
export const MILD: State = { t: 16, rh: 0.6, wind: 4, excess: 2, dust: 0, snow: 0, snowAge: 0, haze: 0.03, cirrus: 0, nightCloud: 0, pollen: 0, seeds: 0, fall: 0, fireflies: 0, lava: 0, rockfall: 0, geyser: 0 };
/** Smooth step whose edges may stand either way round (m.rs). */
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Friction speed over snow that moves its grains, m/s (fresh .07 to .25, old .25 to 1). */
export const movesSnow = (s: State) => 0.16 + 0.30 * (1 - Math.exp(-s.snowAge / 30)) + 0.1 * smooth(-5, 0, s.t);
/** Water the air can hold, kg/m3, over water and over ice (Magnus form). */
const full = (t: number) => 611.2 * Math.exp(17.62 * t / (243.12 + t)) / (461.5 * (t + 273.15)), fullIce = (t: number) => 611.2 * Math.exp(22.46 * t / (272.62 + t)) / (461.5 * (t + 273.15));
/** Loss of light in the air near the ground, 1/m: from haze that swells with damp, and from drops of 6 um when there is more water than the air can hold. */
export const damp = (s: State) => s.haze * 1e-3 * Math.max(1 - Math.min(s.rh, 0.985), 0.015) ** -0.5 + 1.5 * Math.max(s.rh - 1, 0) * full(s.t) / (1000 * 6e-6);
/** Crystals in cold air near the ground, 1/m: below -12 C and with more vapour than ice allows. */
export const crystals = (s: State) => { const over = s.t > -12 ? 0 : s.rh * full(s.t) - fullIce(s.t); return over <= 0 ? 0 : 0.08 * over * smooth(-12, -20, s.t) / (917 * 25e-6) * 1.5; };
/** Dust devils stand where the ground is much hotter than the air, dry, and the wind light. */
export const devil = (s: State) => s.dust * smooth(12, 25, s.excess) * smooth(8, 4, s.wind) * Number(s.wind > 0.3) * Number(s.rh < 0.5);

/** A picture of the old program: its ground, the sun's height and, where it was asked for, its bearing (degrees from x to y on the place's axes), how much farther up it looks, its angle across, and how far off the effect stands, m. */
/** A place of melt (land-makers/lava-places). */
export type OnMelt = `lava-${string}`;
/** Another camera of the old program on the same place, m. */
export interface Stand { eye: V3; look: V3; fov: number }
export interface Effect<On extends Maker | OnMelt = Maker> { /** Its ground. */ on: On; name: string; state: State; el: number; az?: number; up?: number; fov?: number; away?: number; /** A full moon in place of the sun: degrees up, and its bearing. */ moon?: readonly [el: number, az: number]; /** A thin sheet of small drops high up: their radius at its edge and within, um, and how much of the sky it takes. */ sheet?: readonly [from: number, to: number, cover: number]; /** Aurora over it (src/kinds/aurora): which, how many degrees from poleward to its right the picture looks (left out: the map's east lies at bearing 60, as planet-effects had it), and how high the eye stands, m. */ curtains?: { show: CurtainName; /** By how much the old picture multiplied cd m-2. */ shown: number; az?: number; highM?: number }; /** Degrees over level of the picture's middle, in place of `up`. */ tall?: number; /** How wet its rock and earth are. */ wetRock?: number; /** Another camera of that place. */ from?: Stand; /** The air on its ground bends the looks of a long lens. */ bent?: true; /** Bare hills of that height, m, stand round the place from 5 km on, on level land. */ hillsM?: number; /** Which table of light through ice crystals goes with the sun's height. */ ice?: 'ice-20' | 'ice-low'; /** The old program's map of its wind about the eye. */ gusts?: 'wind-1.5' | 'wind-0.6' | 'wind-14' | 'wind-2.5' | 'wind-3' | 'wind-5' }
/** A clear cold night. The old pictures were 16 by 9. */
const COLD: State = { ...MILD, t: -20, rh: 0.7, snow: 1, snowAge: 60, wind: 1 }, across = (deg: number) => 360 / Math.PI * Math.atan(0.9 * Math.tan(deg * Math.PI / 360));
export const EFFECTS: Readonly<Record<string, Effect>> = {
  spindrift: { on: 'snow', name: 'Drifting snow', gusts: 'wind-14', el: 9, state: { ...MILD, t: -12, rh: 0.75, snow: 1, snowAge: 12, wind: 14 } },
  halo: { on: 'snow', name: 'Halo round the sun', el: 20, az: 78, up: 0.42, fov: 92, ice: 'ice-20', state: { ...MILD, t: -24, rh: 0.95, snow: 1, snowAge: 60, wind: 1.5, cirrus: 0.10 } },
  sparkle: { on: 'snow', name: 'Glittering snow', el: 20, az: 62, from: { eye: [-0.6, -1.6, 0.5502], look: [-0.25, -0.9, 0.2038], fov: 55 }, state: { ...MILD, t: -14, rh: 0.8, snow: 1, snowAge: 10, wind: 1 } },
  pillar: { on: 'snow', name: 'Light pillar', el: -0.6, az: 80, up: 0.2, fov: 46, ice: 'ice-low', state: { ...MILD, t: -26, rh: 0.72, snow: 1, snowAge: 60, wind: 1, cirrus: 0.06 } },
  'wet-tor': { on: 'tor', name: 'Granite after rain', el: 9, wetRock: 0.7, state: { ...MILD, t: 9, rh: 0.97, haze: 0.05 } },
  'canyon-dawn': { on: 'river canyon', name: 'River canyon at dawn', el: 2.2, state: { ...MILD, t: 27, rh: 0.2, excess: 14 } },
  'canyon-dusk': { on: 'river canyon', name: 'River canyon at dusk', el: -4, state: { ...MILD, t: 27, rh: 0.2, excess: 14 } },
  'night-cloud': { on: 'lake trough', name: 'Night-shining cloud', el: -9, az: 24, up: 0.24, state: { ...MILD, t: 9, rh: 0.4, haze: 0.008, wind: 1, nightCloud: 1 } },
  // The river from space with the sun behind it (cloud/rivers-lakes, planet-orbit-glint).
  'river-glint': { on: 'river planet orbit', name: 'River shining from orbit', el: 38, az: 172.6, state: { ...MILD, haze: 0 } },
  cloudlets: { on: 'river canyon', name: 'Coloured edges of small clouds', el: 45, az: 30, up: 0.72, sheet: [3.2, 9, 0.35], state: { ...MILD, t: 20, rh: 0.4 } },
  'moon-ring': { on: 'lake trough', name: 'Coloured rings round the moon', el: -44, az: 200, moon: [38, 20], up: 0.62, sheet: [7, 8, 0.7], state: { ...MILD, wind: 1 } },
  'canyon-moon': { on: 'river canyon', name: 'River canyon by moonlight', el: -44, az: 200, moon: [38, 20], state: { ...MILD, t: 10, rh: 0.4 } },
  pollen: { on: 'close wood', name: 'Pollen in the wood', el: 20, az: 78, gusts: 'wind-1.5', state: { ...MILD, t: 18, rh: 0.45, pollen: 1, seeds: 0.6, wind: 1.5 } },
  fireflies: { on: 'close wood', name: 'Fireflies', el: -44, az: 298, moon: [38, 118], gusts: 'wind-0.6', state: { ...MILD, t: 21, rh: 0.8, fireflies: 1, wind: 0.6 } },
  'wood-mist': { on: 'close wood', name: 'Mist in the wood', el: 24, az: 78, up: 0.086, state: { ...MILD, t: 8, rh: 1.0012, haze: 0.05, wind: 1 } },
  aurora: { on: 'snow', name: 'Aurora over snow', el: -30, az: 200, up: 0.35, curtains: { show: 'snow', shown: 75 }, state: COLD },
  'aurora-breakup': { on: 'snow', name: 'Aurora breaking up', el: -30, az: 200, tall: 29, fov: across(100), curtains: { show: 'breakup', shown: 75, az: 10 }, state: COLD },
  'aurora-quiet': { on: 'lake trough', name: 'Quiet arcs of aurora', el: -30, az: 200, tall: 7, fov: across(72), curtains: { show: 'quiet', shown: 215, az: 4 }, state: { ...COLD, snow: 0 } },
  'aurora-corona': { on: 'snow', name: 'Aurora overhead', el: -30, az: 200, tall: 77, fov: across(112), curtains: { show: 'corona', shown: 42, az: 180 }, state: COLD },
  'aurora-ribbon': { on: 'snow', name: 'Folded ribbon of aurora', el: -30, az: 200, tall: 74, fov: across(104), curtains: { show: 'ribbon', shown: 60, az: 180 }, state: COLD },
  'aurora-plane': { on: 'snow', name: 'Aurora from a plane', el: -30, az: 200, tall: 9, fov: across(78), curtains: { show: 'plane', shown: 26, az: 25, highM: 11000 }, state: { ...COLD, haze: 0 } },
  'aurora-orbit': { on: 'snow', name: 'Aurora from orbit', el: -30, az: 200, tall: -15.5, fov: across(62), curtains: { show: 'orbit', shown: 45, az: 24, highM: 415000 }, state: { ...COLD, haze: 0 } },
  geyser: { on: 'snow', name: 'Geyser in the snow', gusts: 'wind-2.5', el: 9, up: 0.38, away: 24, state: { ...MILD, t: -6, rh: 0.8, snow: 1, snowAge: 60, geyser: 13, wind: 2.5 } },
  devil: { on: 'clay', name: 'Dust devil', el: 45, az: 30, up: 0.42, away: 105, state: { ...MILD, t: 33, rh: 0.12, excess: 28, dust: 1, wind: 3 } },
  mirage: { on: 'clay', name: 'Mirage over hot clay', el: 45, bent: true, hillsM: 130, from: { eye: [0, 0, 1.6], look: [0, 100, 1.3], fov: 5 }, state: { ...MILD, t: 36, rh: 0.1, excess: 24, wind: 2 } },
  rockfall: { on: 'river canyon', name: 'Dust of a rockfall', gusts: 'wind-3', el: 50, away: 60, state: { ...MILD, t: 27, rh: 0.2, rockfall: 4, wind: 3 } },
};
/** What hangs and flies over a place that is a world of its own, by that place. */
export const OVER: Readonly<Record<string, Effect<OnMelt>>> = { 'lava-embers': { on: 'lava-embers', name: 'Embers over moving lava', el: -9, gusts: 'wind-5', state: { ...MILD, t: 22, lava: 1400, excess: 60, wind: 5 } } };
/** The shared wind of the old program blew this way, as a share of its ten-minute speed (planet-wind, seed 5). */
const WAY = [-0.08854663, -0.9302453] as const;
export const meanWind = (s: State): [number, number] => [WAY[0] * s.wind, WAY[1] * s.wind];

/** Loss a metre from which damp air is a mist that pools low (mist.wgsl, LAW_FOG). */
export const FOG = 2e-3;
/** The laws, by the number the shader knows them by. */
export const LAWS = { spindrift: 1, devil: 2, rockfall: 3, geyser: 4, damp: 5, crystals: 6, fume: 7, loose: 8, 'night cloud': 9, sheet: 10 } as const;
/** One of them in the air: `at` on the place's axes, m, where it stands or, for what is all about the eye, below it; `half` the box it is looked for in; `much` and `a` its own numbers (mist.wgsl, mist_law). */
export interface InAir { law: keyof typeof LAWS; at: V3; half: V3; much: number; a: number; /** Its own colour. */ sent: V3 }
/** Half a side of the square in which the ground's height is known, m, and points along it (shots.rs, Floor). */
export const HUG_M = 90, HUG = 300;
/** What stands in the air of such a picture (shots.rs, causes). `eye`, `look`: of the picture, before it looks farther up. */
export function inAir({ state: s, away = 0, sheet }: Pick<Effect, 'state' | 'away' | 'sheet'>, eye: V3, look: V3): InAir[] {
  const l = Math.hypot(look[0] - eye[0], look[1] - eye[1], look[2] - eye[2]), out: InAir[] = [], base = eye[2] - 1.5, far: V3 = [eye[0] + (look[0] - eye[0]) / l * away, eye[1] + (look[1] - eye[1]) / l * away, base];
  const drag = 0.4 * Math.hypot(...meanWind(s)) / Math.log(8 / 0.02);
  // The air of the whole view. The old program looked for one thing alone when that thing stands in one spot.
  const k = damp(s), spot = devil(s) > 0 || s.rockfall > 0 || s.geyser > 0, near = crystals(s); if (k > 4e-5 && !spot) out.push({ law: 'damp', at: [eye[0], eye[1], base], half: k > FOG ? [90, 90, 29.5] : [3000, 3000, 901.5], much: k, a: 0, sent: [1, 1, 1] });
  if (near > 0 || s.cirrus > 0) out.push({ law: 'crystals', at: [eye[0], eye[1], base], half: [5e4, 5e4, 5e4], much: near, a: s.cirrus, sent: [1, 1, 1] });
  if (s.snow > 0 && 1.5 * drag > movesSnow(s)) out.push({ law: 'spindrift', at: [eye[0], eye[1], base], half: k > 4e-5 ? [3000, 3000, 7.5] : [160, 160, 7.5], much: s.snow, a: movesSnow(s), sent: [1, 1, 1] });
  const high = { at: [eye[0], eye[1], base] as V3, half: [5e4, 5e4, 5e4] as V3, a: 0, sent: [1, 1, 1] as V3 };
  if (sheet) out.push({ law: 'sheet', much: 1, ...high });
  if (s.nightCloud > 0) out.push({ law: 'night cloud', much: s.nightCloud, ...high });
  if (s.lava > 900) out.push({ law: 'fume', at: [eye[0], eye[1], base], half: [500, 500, 41.5], much: 6e-4 * smooth(900, 1300, s.lava), a: 0, sent: [1, 1, 1] });
  if (devil(s) > 0) out.push({ law: 'devil', at: far, half: [34, 34, 162], much: devil(s), a: 0, sent: [0.93, 0.80, 0.62] });
  if (s.rockfall > 0) out.push({ law: 'rockfall', at: far, half: [50, 50, 92], much: 1, a: s.rockfall, sent: [0.92, 0.72, 0.55] });
  if (s.geyser > 0) out.push({ law: 'geyser', at: far, half: [40, 40, 3 * s.geyser + 2], much: 1, a: s.geyser, sent: [1, 1, 1] });
  return out;
}

/** How a loose thing takes light and how it falls (blow.rs, Kind): width, m; speed of its fall, m/s; how much it flutters; what it reflects and lets through; how strongly it throws light onward; its shine; whether it is flat. */
export interface Kind { size: number; fall: number; flutter?: number; c: V3; tran: V3; onward?: number; gloss?: number; flat?: boolean }
export const GRAIN: Kind = { size: 4e-4, fall: 0.8, c: [0.9, 0.93, 0.96], tran: [0.85, 0.89, 0.94], onward: 2 };
export const DROP: Kind = { size: 0.0022, fall: 5.5, c: [0.5, 0.52, 0.53], tran: [0.75, 0.77, 0.78], onward: 4, gloss: 0.1 };
/** Flakes of cold ash, and sparks. */
export const ASH: Kind = { size: 0.004, fall: 0.45, flutter: 0.6, c: [0.33, 0.32, 0.31], tran: [0.02, 0.02, 0.02], flat: true }, SPARK: Kind = { size: 0.0035, fall: 2.2, c: [0.05, 0.05, 0.05], tran: [0, 0, 0] };
export const GRIT: Kind = { size: 0.006, fall: 9, c: [0.34, 0.20, 0.12], tran: [0, 0, 0] };
export const LEAF: Kind = { size: 0.05, fall: 1.1, flutter: 1, c: [0.30, 0.17, 0.045], tran: [0.22, 0.10, 0.012], gloss: 0.04, flat: true }, POLLEN: Kind = { size: 6e-5, fall: 0.03, c: [0.65, 0.58, 0.35], tran: [0.5, 0.42, 0.2], onward: 14 };
export const SEED: Kind = { size: 0.012, fall: 0.25, flutter: 0.2, c: [0.7, 0.69, 0.66], tran: [0.5, 0.49, 0.46], onward: 5 }, FLY: Kind = { size: 0.006, fall: 0, flutter: 2.5, c: [0.05, 0.05, 0.05], tran: [0, 0, 0] };
/** Pieces adrift in the air round the eye: how wide and how tall the box, m, and how many a cubic metre. `moves`: they stay down until the wind's friction speed is over this. */
export interface Adrift { sort: 'adrift' | 'flies'; k: Kind; wide: number; tall: number; perM3: number; seed: number; moves?: number }
/** Pieces thrown from a spot again and again (blow.rs, Jet). `heat`: hot at first, K; `lift`: speed of the warm air over the spot, m/s; `wide`: of the spot, m. */
export interface Thrown { sort: 'thrown'; k: Kind; at: V3; v: V3; spread: number; life: number; n: number; seed: number; heat?: number; lift?: number; wide: number }
export type Loose = Adrift | Thrown;
/** What flies loose in such a picture (shots.rs, loose). `floor`: height of the ground. */
export function looseOf({ state: s, away = 0, el }: Pick<Effect, 'state' | 'away' | 'el'>, eye: V3, look: V3, floor: (x: number, y: number) => number, /** Open seams of melt near by, with a number of their own, 0 to 1. */ hot: readonly { at: V3; own: number }[] = []): Loose[] {
  const l = Math.hypot(look[0] - eye[0], look[1] - eye[1], look[2] - eye[2]), to: V3 = [(look[0] - eye[0]) / l, (look[1] - eye[1]) / l, 0], x = eye[0] + to[0] * away, y = eye[1] + to[1] * away, out: Loose[] = [];
  if (s.snow > 0 && 0.6 * Math.hypot(...meanWind(s)) / Math.log(400) > movesSnow(s)) out.push({ sort: 'adrift', k: GRAIN, wide: 14, tall: 1.6, perM3: 900, seed: 5031, moves: movesSnow(s) });
  // Pollen is shed by day into dry moving air; leaves come off with the square of the wind; fireflies flash in warm damp nights.
  const day = Number(el > 0), pollen = 900 * s.pollen * smooth(0.8, 0.5, s.rh) * smooth(0.3, 2, s.wind) * day, seeds = 0.5 * s.seeds * smooth(0.7, 0.4, s.rh) * smooth(0.5, 3, s.wind), leaves = 0.012 * s.fall * (s.wind / 5) ** 2, flies = s.fireflies * smooth(14, 20, s.t) * smooth(0.45, 0.7, s.rh) * (1 - day);
  if (pollen > 0) out.push({ sort: 'adrift', k: POLLEN, wide: 9, tall: 5, perM3: Math.min(pollen, 1500), seed: 5001 });
  if (seeds > 0) out.push({ sort: 'adrift', k: SEED, wide: 26, tall: 8, perM3: seeds, seed: 5011 });
  if (leaves > 1e-5) out.push({ sort: 'adrift', k: LEAF, wide: 50, tall: 12, perM3: leaves, seed: 5021 });
  if (flies > 0) out.push({ sort: 'flies', k: FLY, wide: 34, tall: 3, perM3: 0.7 * flies, seed: 5051 });
  // Sparks are thrown where rock is hot enough to run, and lifted by the heat over it.
  const sparks = smooth(1000, 1350, s.lava);
  if (sparks > 0) { hot.forEach(({ at, own }, i) => out.push({ sort: 'thrown', k: SPARK, at, v: [0, 0, 1.5 + 3.5 * own * own], spread: 0.9, life: 1.6, n: Math.floor(16 * sparks * (0.2 + 1.6 * own)), seed: 5100 + i, heat: 1330, lift: 1.6, wide: 0.05 })); out.push({ sort: 'adrift', k: ASH, wide: 24, tall: 7, perM3: 0.35 * sparks, seed: 5041 }); }
  if (s.rockfall > 0) out.push({ sort: 'thrown', k: { ...GRIT, size: 0.05 }, at: [x, y, floor(x, y) + 22], v: [-2 * to[0], -2 * to[1], 1], spread: 1.6, life: 2.4, n: 900, seed: 5301, wide: 2.5 });
  if (s.geyser > 0) { const v = Math.sqrt(2 * 9.81 * s.geyser); out.push({ sort: 'thrown', k: { ...DROP, size: 0.012, fall: 9 }, at: [x, y, floor(x, y) + 0.2], v: [0, 0, 1.05 * v], spread: 0.07 * v, life: 2 * v / 9.81, n: 26000, seed: 5401, wide: 0.3 }); }
  return out;
}
/** Words of one source in the air's store (engine/surface/loose.wgsl, loose_source), and how many pieces are asked for. */
export const LOOSE_WORDS = 32;
export function looseWords(list: readonly Loose[]): { words: Uint32Array<ArrayBuffer>; all: number } {
  const words = new Uint32Array(LOOSE_WORDS * list.length), f = new Float32Array(words.buffer); let all = 0;
  list.forEach((q, i) => {
    const o = LOOSE_WORDS * i, k = q.k, drifts = q.sort !== 'thrown', cell = drifts ? Math.max(Math.cbrt(1 / q.perM3), 0.02) : 0, of = (m: number) => Math.min(260, Math.max(1, Math.floor(m / cell))), n = drifts ? of(q.wide) : 0, tall = drifts ? of(q.tall) : 0;
    const count = drifts ? (2 * Math.floor(n / 2)) ** 2 * tall : q.n; all += count;
    words.set([{ adrift: 0, thrown: 1, flies: 2 }[q.sort], count, q.seed, n, tall], o); f.set([cell, drifts ? q.wide : 0, 0], o + 5);
    f.set([k.size, k.fall, k.flutter ?? 0, k.gloss ?? 0, ...k.c, k.onward ?? 0, ...k.tran, k.flat ? 1 : 0], o + 8);
    if (q.sort === 'thrown') f.set([...q.at, q.spread, ...q.v, q.life, q.heat ?? 0, q.lift ?? 0, q.wide, 0], o + 20); else f[o + 31] = q.moves ?? 0;
  });
  return { words, all };
}
