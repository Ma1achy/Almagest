// What the six wear, and why it has that colour. Reflectances, linear. Regions are the `hide` names of the records in six.ts.
import type { Coat, Cover } from '../cover';
import type { V3 } from '../kit';
const c = (o: Cover): Cover => o;
/** THREESTEP. Dry-grass gold above and cream below cancels the light from above; dark legs take warmth from a low sun; the mask cuts the glare. Scales are thin horn with a trace of silica at the tip. */
const gold: V3 = [0.335, 0.190, 0.072], cream: V3 = [0.60, 0.50, 0.36], slate: V3 = [0.050, 0.047, 0.050];
export const threestep: Coat = {
  body: c({ back: gold, belly: cream, under: 0.36, mark: [0.165, 0.090, 0.040], rings: [23, 0.16, 0.9], pebble: 0.006, bump: 0.35, crease: 0.35, gloss: 0.35, against: true, scales: { w: 0.0135, long: 1.9, lift: 0.050, gloss: 0.70, silver: 0.10, clear: 0.30 } }),
  leg: c({ back: gold, belly: gold, tip: [slate, 0.30, 0.66], pebble: 0.005, bump: 0.7, crease: 0.45, gloss: 0.4, mud: 0.10, scales: { w: 0.0125, long: 1.6, lift: 0.045, gloss: 0.66, clear: 0.2, silver: 0.08 } }),
  face: c({ back: [0.30, 0.170, 0.066], belly: cream, under: 0.30, tip: [slate, 0.60, 0.92], pebble: 0.0040, bump: 0.75, crease: 0.30, fold: 0.010, gloss: 0.42 }),
  hoof: c({ back: [0.045, 0.040, 0.038], pebble: 0.010, bump: 0, crease: 0, horn: 1, gloss: 0.62, mud: 0.05 }), glass: c({ back: [0.70, 0.62, 0.46], pebble: 0.01 }) };
/** GLAZIER. Down as grey as frost at dawn, pale in front where it faces its glass and the light it throws back; dark round the eyes against that glare. */
export const glazier: Coat = {
  body: c({ back: [0.150, 0.125, 0.110], belly: [0.62, 0.55, 0.45], under: 0.55, pebble: 0.002, crease: 0.2, gloss: 0.2 }),
  fur: c({ back: [0.185, 0.150, 0.125], belly: [0.62, 0.54, 0.43], under: 0.52, pebble: 0.0022, bump: 0.4, crease: 0.3, gloss: 0.15, against: true, fur: { L: 0.0165, n: 7.5e6, w: 0.00010, lift: 0.34, clump: 0.17, tip: [1.25, 1.22, 1.18] } }),
  lap: c({ back: [0.36, 0.305, 0.245], belly: [0.60, 0.52, 0.42], under: 0.45, tip: [[0.17, 0.138, 0.116], 0.45, 0.8], pebble: 0.0022, bump: 0.4, crease: 0.3, gloss: 0.15, fur: { L: 0.011, n: 7.5e6, w: 0.00010, lift: 0.28, clump: 0.12, tip: [1.25, 1.22, 1.18] } }),
  face: c({ back: [0.175, 0.140, 0.115], belly: [0.62, 0.53, 0.42], under: 0.40, tip: [[0.085, 0.066, 0.062], 0.80, 0.97], pebble: 0.0013, bump: 0.7, crease: 0.35, fold: 0.004, gloss: 0.34, against: true, fur: { L: 0.0058, n: 1.3e7, w: 0.00008, lift: 0.22, clump: 0.10, tip: [1.2, 1.15, 1.1] } }),
  palm: c({ back: [0.105, 0.080, 0.078], belly: [0.33, 0.22, 0.19], under: 0.5, tip: [[0.30, 0.26, 0.21], 0.75, 0.95], pebble: 0.0017, bump: 0.85, crease: 0.8, fold: 0.006, gloss: 0.38, mud: 0.012 }),
  tail: c({ back: [0.080, 0.066, 0.064], pebble: 0.0045, bump: 1, crease: 0.4, gloss: 0.40, mud: 0.03 }), glass: c({ back: [0.72, 0.65, 0.52], pebble: 0.002 }) };
/** LAMPFISHER. Bark-dark and matt so that nothing but its lamp is seen; the dish is the one bright thing it owns, and it folds that away. */
const bark: V3 = [0.060, 0.043, 0.036];
export const lampfisher: Coat = {
  body: c({ back: bark, belly: [0.105, 0.080, 0.066], under: 0.3, mark: [0.125, 0.090, 0.066], blots: [0.09, 0.14, 3.5], pebble: 0.013, bump: 0.9, crease: 0.75, fold: 0.055, gloss: 0.18, against: true }),
  leg: c({ back: [0.075, 0.056, 0.046], mark: [0.160, 0.130, 0.100], rings: [9, 0.22, 0.6], pebble: 0.009, bump: 0.9, crease: 0.85, fold: 0.032, gloss: 0.2, mud: 0.14 }),
  face: c({ back: [0.055, 0.040, 0.035], belly: [0.30, 0.225, 0.150], under: 0.10, tip: [[0.028, 0.024, 0.024], 0.45, 0.80], pebble: 0.0052, bump: 0.85, crease: 0.45, fold: 0.018, gloss: 0.42 }),
  rib: c({ back: [0.100, 0.070, 0.052], pebble: 0.006, bump: 0.7, crease: 0.5, gloss: 0.35 }), mirror: c({ back: [0.075, 0.052, 0.042], pebble: 0.010, bump: 0.8, crease: 0.4, gloss: 0.3, sheet: 'mirror', plate: 0.052 }) };
/** TWAIN. The crown keeps every photon of a red sun and is almost black; the walker has never needed a colour at all: what shows is its own tissue and the light it lives by. */
export const twain: Coat = {
  body: c({ back: [0.13, 0.095, 0.080], pebble: 0.01 }),
  stem: c({ back: [0.115, 0.080, 0.072], mark: [0.060, 0.042, 0.042], rings: [11, 0.35, 0.3], blots: [0.10, 0.12, 1], tip: [[0.055, 0.028, 0.040], 0.70, 0.98], pebble: 0.012, bump: 0.8, crease: 0.9, fold: 0.05, gloss: 0.28, mud: 0.10 }),
  rib: c({ back: [0.075, 0.032, 0.040], pebble: 0.006, bump: 0.5, crease: 0.4, gloss: 0.4 }),
  crown: c({ back: [0.030, 0.017, 0.026], tran: [0.200, 0.018, 0.024], pebble: 0.01, gloss: 0.55, sheet: 'leaf', vein: 1.3 }),
  cord: c({ back: [0.30, 0.20, 0.17], tip: [[0.56, 0.48, 0.43], 0.35, 0.85], pebble: 0.008, bump: 0.4, crease: 0.7, fold: 0.03, gloss: 0.6, wet: 0.45, thin: 0.25, glow: [0.16, 1.0] }),
  pale: c({ back: [0.56, 0.47, 0.42], belly: [0.66, 0.57, 0.50], under: 0.4, pebble: 0.013, bump: 0.55, crease: 0.60, fold: 0.050, gloss: 0.6, wet: 0.55, thin: 0.30, glow: [0.22, 0.55] }) };
/** MOORLING. Seen against the sky from below and against red rock from above: pale beneath, slate on the back. The saffron hem is for its kin along the line, who see each other edge on. */
export const moorling: Coat = {
  body: c({ back: [0.095, 0.100, 0.115], belly: [0.60, 0.52, 0.42], under: 0.45, mark: [0.20, 0.195, 0.20], blots: [0.05, 0.12, 2.5], pebble: 0.0035, bump: 0.8, crease: 0.5, fold: 0.016, gloss: 0.35, against: true }),
  face: c({ back: [0.080, 0.084, 0.098], belly: [0.62, 0.52, 0.40], under: 0.38, tip: [[0.44, 0.22, 0.075], 0.72, 0.98], pebble: 0.0026, bump: 0.7, crease: 0.35, fold: 0.008, gloss: 0.5 }),
  rib: c({ back: [0.100, 0.092, 0.098], pebble: 0.0035, bump: 0.7, crease: 0.6, fold: 0.014, gloss: 0.4 }), leg: c({ back: [0.105, 0.095, 0.095], tip: [[0.40, 0.24, 0.12], 0.90, 1], pebble: 0.0035, bump: 0.9, crease: 0.9, fold: 0.012, gloss: 0.35 }),
  wing: c({ back: [0.150, 0.172, 0.180], mark: [0.56, 0.300, 0.060], rings: [1.0, 0.07, 0.0], tran: [0.200, 0.262, 0.262], pebble: 0.004, gloss: 0.35, sheet: 'web', vein: 2.2 }) };
/** WEIR. As old as the rock and the colour of it, banded where dust and algae have run; the strings are clean pale horn, for they are combed every day. */
export const weir: Coat = {
  body: c({ back: [0.150, 0.125, 0.092], belly: [0.225, 0.180, 0.135], under: 0.3, mark: [0.075, 0.095, 0.042], blots: [1.1, 0.34, 1.6], pebble: 0.085, bump: 1, crease: 1, fold: 0.46, gloss: 0.16 }),
  leg: c({ back: [0.185, 0.145, 0.108], mark: [0.090, 0.078, 0.058], blots: [0.7, 0.20, 2.6], pebble: 0.075, bump: 1, crease: 1, fold: 0.40, gloss: 0.18, mud: 1.6 }),
  face: c({ back: [0.190, 0.150, 0.112], belly: [0.34, 0.26, 0.20], under: 0.35, pebble: 0.032, bump: 0.9, crease: 0.9, fold: 0.16, gloss: 0.26 }), nail: c({ back: [0.26, 0.215, 0.160], pebble: 0.09, horn: 1, bump: 0, crease: 0, gloss: 0.4, mud: 0.5 }),
  string: c({ back: [0.44, 0.36, 0.25], tip: [[0.62, 0.55, 0.42], 0.3, 0.9], pebble: 0.05, horn: 0.8, bump: 0.2, crease: 0.2, gloss: 0.5, wet: 0.35 }), bristle: c({ back: [0.32, 0.25, 0.165], belly: [0.60, 0.52, 0.38], pebble: 0.05, sheet: 'bristle', fur: { L: 0.3, n: 0, w: 0.0085 } }) };
/** Small grazer of the shade, food for the lampfisher. */
export const dabble: Coat = { body: c({ back: [0.36, 0.30, 0.25], belly: [0.55, 0.46, 0.38], under: 0.4, mark: [0.22, 0.17, 0.145], rings: [7, 0.3, 0.4], pebble: 0.012, bump: 0.8, crease: 0.7, fold: 0.05, gloss: 0.3 }) };
export const COATS: Record<string, Coat> = { dabble, threestep, glazier, lampfisher, twain, moorling, weir };
