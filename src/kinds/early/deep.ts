/**
 * The universe as an infrared deep field (cloud/early-universe scenes.py, _deep): every galaxy on our past light cone inside a narrow beam along +x, 130 by 73 seconds of arc; red 4.4, green 2.0, blue 0.9 and
 * 1.15 um, equal weights per frequency. The galaxies are the engine's own (beam.ts); this file holds what the page needs of it.
 */
import { chiAt } from '../../universe/cosmology';
import { look } from './view-blocks';
import type { WebView } from './web-view';

/** Width of the field, seconds of arc, and of the old picture, points; faintest light, Lsun / Mpc^2 (5 nJy is .08); farthest redshift; Mpc in one piece of work. */
export const DEEP = { arcsec: 130, wide: 1600, faint: .03, z: 15, piece: 96, near: 192 } as const;
/** Weights of the three layers, as such composites are made. */
export const WEIGHT = [.8, 1, 1.25] as const;
export interface Grain { noise: readonly number[]; dark: readonly number[] }
const PX = DEEP.arcsec / DEEP.wide;
export const DEEP_CAMERA = { eye: [0, 0, 0] as [number, number, number], rows: look([0, 0, 0], [1, 0, 0]), tan: .5 };
export function deepView(seed: number): WebView {
  const n = Math.ceil((chiAt(DEEP.z) - DEEP.near) / DEEP.piece);
  return { seed, ...DEEP_CAMERA, near: 1, nearest: 0, far: 100, fade: 100, soft: 1, sub: 1, refine: 1, knots: false, redshift: () => 0, mean: 1, boost: 1, lift: 0, floor: 0, exposure: .3, sat: 1.45, melt: 0, grow: 1, unit: 1, people: [], eyes: [],
    beam: Array.from({ length: n }, (_, i) => ({ seed, from: DEEP.near + i * DEEP.piece, to: DEEP.near + (i + 1) * DEEP.piece })), grain: { noise: [.16, .11, .11].map((q, b) => q * PX / .08 * WEIGHT[b]!), dark: [.02, .02, .02] } };
}
/** Share of hydrogen not yet lit through, by redshift from 5 in steps of a half (gas.py, ionised_mean). */
const NEUTRAL = [0, .0373, .389, .609, .747, .834, .89, .926, .948, .962, .971, .977, .982, .985, .989, .991, .994, .995, .997, .998, .998] as const;
export const neutralAt = (z: number): number => { const q = Math.max(0, Math.min(NEUTRAL.length - 1.001, 2 * (z - 5))), i = Math.floor(q); return NEUTRAL[i]! + (NEUTRAL[i + 1]! - NEUTRAL[i]!) * (q - i); };
export const deepWords = `Infrared deep field, ${DEEP.arcsec} by ${Math.round(DEEP.arcsec * 9 / 16)} seconds of arc: red 4.4, green 2.0, blue 0.9 to 1.15 micron, to redshift ${DEEP.z}`;
