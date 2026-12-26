/**
 * What each land of the old makers needs of a world, beside its maker's name: ranges, each as four numbers. Outside the first and the last nothing of it lives, between the middle two it thrives. No world is
 * named anywhere: a generated world is asked against all of them (claim.ts). They were read off the makers' own worlds (makers/alien/old/alien-lands/world.ts WORLDS, makers/alien/old/wild-worlds/record.ts WILD) and widened by OUR judgement
 * to what the cause of each land allows; `why` says that cause.
 */
export type Range = readonly [from: number, best: number, till: number, to: number];
/** How well a value lies in a range, 0 to 1. */
export const within = ([a, b, c, d]: Range, x: number): number => x <= a || x >= d ? 0 : x < b ? (x - a) / (b - a) : x > c ? (d - x) / (d - c) : 1;

export interface Needs {
  why: string;
  /** Warmth of the star that gives most light, K; that light over the Earth's; pull over the Earth's; pressure at the ground, bar. */ star: Range; light: Range; pull: Range; air: Range;
  /** Mean warmth of the place, C, and how wet its ground is, 0 to 1 (kinds/planet/living/causes.ts). */ T: Range; wet: Range;
  /** One face always to its star (true), or a day (false); left out: either. */ still?: boolean;
  /** Where one face stays to the star: how high it stands there, as the sine. Left out: over the horizon. */ height?: Range;
  /** Suns of nearly the same light that the world circles together; left out: any. */ suns?: number;
  /** Height over the sea, m, of what lives by its tide. */ shore?: Range;
  /** Share of the ordinary trees and plants that give way to it, 0 to 1: the old pictures of some lands had common wood and grass between their own kinds. */ displaces: number;
  /** What lies there bare: light sent back at 610, 550 and 465 nm, by the old picture. */ soil: readonly [number, number, number];
}
const ANY: Range = [-1, 0, 1e9, 1e10], EVEN: Range = [0.2, 0.5, 1.7, 2.4];

export const NEEDS = {
  limn: { why: 'The star stands on the horizon for ever: leaves are walls turned broadside to it, near black, for none of so red a light may be lost.', star: [2300, 2600, 3500, 4000], light: EVEN, pull: [0.25, 0.5, 1.2, 1.7], air: [0.3, 0.6, 2.2, 5], T: [-9, -1, 13, 21], wet: [0.22, 0.42, 0.85, 1.01], still: true, height: [-0.02, 0.03, 0.4, 0.7], displaces: 1, soil: [0.12, 0.09, 0.07] },
  vesper: { why: 'Dusk without end under a red star; in the shade behind each crown pale things that need no light.', star: [2300, 2700, 3800, 4400], light: EVEN, pull: [0.25, 0.45, 1.1, 1.6], air: [0.5, 0.9, 3, 6], T: [-2, 4, 17, 25], wet: [0.38, 0.55, 1, 1.01], still: true, height: [-0.08, 0, 0.35, 0.65], displaces: 0.35, soil: [0.085, 0.06, 0.05] },
  sel: { why: 'A cold dry steppe under a white star: too much blue light and too little water for a bare leaf.', star: [5300, 6000, 7700, 9500], light: [0.6, 0.9, 1.9, 2.6], pull: [0.3, 0.5, 1.2, 1.8], air: [0.25, 0.45, 1.8, 3.5], T: [-16, -5, 12, 21], wet: [0.05, 0.12, 0.34, 0.5], displaces: 0.3, soil: [0.16, 0.135, 0.105] },
  pane: { why: 'Bare ground is deadly at noon, so each plant is first of all a roof, with its store and its young in its shade.', star: [5700, 6400, 8500, 10000], light: [0.9, 1.15, 2.2, 3], pull: [0.35, 0.55, 1.2, 1.7], air: [0.25, 0.5, 2, 4], T: [16, 22, 42, 52], wet: [0.02, 0.05, 0.2, 0.34], displaces: 0.9, soil: [0.30, 0.24, 0.17] },
  dyad: { why: 'Two unlike suns: one kind of leaf takes the blue of the white one and looks gold, the other takes all it can of the red one.', star: [4800, 5600, 8000, 9500], light: [0.5, 0.8, 1.9, 2.6], pull: [0.3, 0.5, 1.2, 1.7], air: [0.25, 0.45, 2, 4], T: [2, 10, 27, 36], wet: [0.08, 0.16, 0.4, 0.58], suns: 2, displaces: 1, soil: [0.42, 0.38, 0.31] },
  lyre: { why: 'Thick air and a strong dry wind: what stands is low, or held by many stems.', star: [3800, 4400, 6000, 6800], light: EVEN, pull: [0.4, 0.6, 1.2, 1.7], air: [1.2, 1.7, 5, 9], T: [2, 10, 25, 33], wet: [0.08, 0.15, 0.36, 0.52], displaces: 0.35, soil: [0.27, 0.18, 0.12] },
  fungus: { why: 'Warm, wet and dark under a thick even air: what eats the dead grows tall, the taller the weaker the pull.', star: [3900, 4600, 6300, 7200], light: EVEN, pull: [0.2, 0.35, 0.85, 1.15], air: [0.7, 1.1, 4, 8], T: [9, 15, 28, 36], wet: [0.56, 0.72, 1, 1.01], height: [-2, -1.5, 2, 3], displaces: 0.9, soil: [0.095, 0.07, 0.05] },
  floor: { why: 'The floor of a tall wood on a small damp world: dim, warm, never dry.', star: [4200, 4900, 6300, 7200], light: EVEN, pull: [0.25, 0.4, 1, 1.35], air: [0.6, 0.9, 3.5, 7], T: [8, 14, 27, 35], wet: [0.5, 0.66, 1, 1.01], displaces: 0.4, soil: [0.085, 0.065, 0.045] },
  tethra: { why: 'A mild sea world whose nights are long: some call by lamps.', star: [4300, 4900, 6000, 6900], light: EVEN, pull: [0.35, 0.55, 1, 1.4], air: [0.5, 0.8, 2.2, 4.5], T: [8, 14, 25, 32], wet: [0.5, 0.64, 1, 1.01], displaces: 0.7, soil: [0.13, 0.10, 0.07] },
  umbra: { why: 'An open meadow whose flowers open by the dark and call with lamps.', star: [3700, 4500, 6200, 7200], light: EVEN, pull: [0.3, 0.5, 1.1, 1.6], air: [0.5, 0.8, 2.6, 5], T: [2, 8, 21, 28], wet: [0.42, 0.54, 0.82, 0.95], displaces: 0.35, soil: [0.11, 0.09, 0.06] },
  ebb: { why: 'A shore that a great tide lays bare and drowns: thick skin, stilts, and crowns that can close.', star: [4300, 5000, 6400, 7300], light: EVEN, pull: [0.4, 0.6, 1.2, 1.7], air: [0.5, 0.8, 3, 6], T: [4, 9, 25, 33], wet: [0.4, 0.55, 1, 1.01], still: false, shore: [-0.2, 0.15, 7, 18], displaces: 1, soil: [0.10, 0.09, 0.08] },
  salina: { why: 'Salt and strong light: crusts and horns by the rims, out of the brine.', star: [4600, 5200, 7000, 8200], light: [0.7, 0.95, 2, 2.8], pull: [0.3, 0.5, 1.2, 1.7], air: [0.2, 0.35, 1.4, 2.6], T: [8, 16, 36, 46], wet: [0.02, 0.06, 0.24, 0.38], displaces: 1, soil: [0.44, 0.40, 0.34] },
  keel: { why: 'Twice the pull and three times the air: nothing stands taller than it is wide for long.', star: [3700, 4200, 5800, 6700], light: EVEN, pull: [1.15, 1.5, 2.6, 3.6], air: [1.3, 2, 6, 12], T: [2, 8, 23, 31], wet: [0.4, 0.55, 0.9, 1.01], displaces: 0.45, soil: [0.11, 0.085, 0.06] },
  // The worlds of these three have no generated ground yet: seas of steam under eight bars, of methane, and none with a star.
  halyard: { why: 'Eight bars of air at the heat of steam.', star: [4500, 5200, 6800, 8000], light: [0.8, 1.1, 2.2, 3], pull: [0.4, 0.6, 1.4, 2], air: [4, 6, 15, 40], T: [60, 80, 112, 122], wet: [0.4, 0.6, 1, 1.01], displaces: 0.9, soil: [0.10, 0.075, 0.055] },
  mere: { why: 'Cold enough for methane to rain: low, waxy, and spread wide to catch what falls.', star: ANY, light: [0.001, 0.004, 0.06, 0.2], pull: [0.05, 0.1, 0.4, 0.8], air: [0.5, 1, 4, 9], T: [-191, -186, -172, -163], wet: [0.3, 0.5, 1, 1.01], displaces: 1, soil: [0.33, 0.27, 0.19] },
  nox: { why: 'No star: all light is living light.', star: [-1, -0.5, 0.5, 1], light: [-1, -0.5, 1e-4, 1e-3], pull: ANY, air: [20, 50, 120, 300], T: [0, 10, 30, 45], wet: [0.4, 0.6, 1, 1.01], displaces: 1, soil: [0.08, 0.065, 0.055] },
} as const satisfies Record<string, Needs>;
export type LandName = keyof typeof NEEDS;
export const LANDS = Object.keys(NEEDS) as readonly LandName[];
