import { SIMMER } from './old/other-peoples/scene-thrum.ts';
import { WORLDS as HOLDS, type World as Home } from './old/alien-lands/world.ts';

/** Worlds by their old names. The basin of the rock world lies under a hundred atmospheres of carbon dioxide at 210 C and has no daylight; the sea world is told by its warmth and sun alone: the rest is ours. */
export const HOMES: Readonly<Record<string, Home>> = { ...HOLDS, simmer: { ...HOLDS.earth!, ...SIMMER }, basin: { ...HOLDS.earth!, name: 'basin', seed: 1207, g: 19, p0: 1e7, air: 335, T: 210, swing: 0, wet: 0, wind: 0.05, stars: [{ flux: 1e-4, teff: 4000 }] }, stillsea: { ...HOLDS.earth!, name: 'stillsea', seed: 1999, T: 15, wet: 1, stars: [{ flux: 1361, teff: 5600 }] } };
/** The worlds of the five views from high above (above.ts), by the names above. */
export const ABOVE_ON = { 'latch-orbit': 'sel', 'umbrel-orbit': 'vesper', 'pend-orbit': 'lyre', 'thrum-orbit': 'simmer', 'weft-orbit': 'stillsea' } as const;
