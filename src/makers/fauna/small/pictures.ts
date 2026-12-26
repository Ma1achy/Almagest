/**
 * The old pictures of small animals (cloud/small-animals, src/cast.rs `stage`) by the names of their places, without their maker, for the page: `b-bee` opens as `small-bee`. Their cameras are in makers/ground/kept.json.
 * Those with `imagined` show animals of other worlds.
 */
import type { OldSky } from '../../flora/sites/places';

type Light = readonly [azDeg: number, elDeg: number, haze: number, star?: readonly [K: number, flux: number], thick?: number];
const LYRE = [5050, 0.95] as const, SEL = [5700, 1] as const, VESPER = [2250, 0.36] as const;
/** cast.rs `Light`: way from x towards y and height of the sun, depth of haze straight up; the star and gas of other worlds. */
const LIGHTS = {
  bee: [-28, 27, 0.15], chafer: [236, 30, 0.14], peacock: [214, 36, 0.15], dragonfly: [35, 15, 0.2], grasshopper: [205, 27, 0.15], snail: [118, 19, 0.2], millipede: [160, 34, 0.15], ants: [150, 22, 0.15], crab: [128, 16, 0.2], spider: [30, 16, 0.25],
  // By a high moon: its light is that of the picture, in which the moon was a dim sun.
  moth: [48, 31, 0.12], stages: [214, 32, 0.16], plants: [222, 36, 0.16], meadow: [38, 13, 0.22], 'wide-meadow': [38, 13, 0.22], 'far-meadow': [38, 13, 0.22],
  walk: [150, 24, 0.16], hover: [-28, 27, 0.16], swarm: [92, 6.5, 0.25], build: [36, 16, 0.25],
  hearthback: [28, 16, 0.4, LYRE, 1.8], shoalwing: [236, 34, 0.5, LYRE, 1.8], lenswright: [40, 24, 0.05, SEL, 0.55], reedwalker: [104, 8, 0.1, SEL, 0.55], emberling: [96, 4.5, 0.3, VESPER, 1.1],
} as const satisfies Record<string, Light>;
export type SmallPicture = keyof typeof LIGHTS;
export type SmallId = `b-${SmallPicture}`;
export const SMALL_PICTURES = Object.keys(LIGHTS) as readonly SmallPicture[];
export const SMALL_IDS = SMALL_PICTURES.map((p): SmallId => `b-${p}`);
export const isSmall = (m: string): m is SmallId => m.startsWith('b-') && m.slice(2) in LIGHTS;
export const pictureOf = (id: SmallId) => id.slice(2) as SmallPicture;
/** What cast.rs calls it. */
export const OLD_NAME: Partial<Record<SmallPicture, string>> = { plants: 'uv', meadow: 'meadow1', 'wide-meadow': 'meadow5', 'far-meadow': 'meadow50' };
export const IMAGINED: ReadonlySet<SmallPicture> = new Set(['hearthback', 'shoalwing', 'lenswright', 'reedwalker', 'emberling']);
export function smallSky(id: SmallId): OldSky { const [az, el, haze, star, thick] = LIGHTS[pictureOf(id)] as Light; return { sun: [az, el], haze, ...thick && { thick }, ...star && { star: [star[0], star[1]] } }; }
/** The scene goes as far as its meadow, m. */
export const SMALL_REACH = 70;
/** The land round a scene, m under its own soil, and its colour: what the old sky had below the horizon. */
export const SMALL_FLOOR = { z: -0.06, sent: [0.055, 0.075, 0.028] as const };
