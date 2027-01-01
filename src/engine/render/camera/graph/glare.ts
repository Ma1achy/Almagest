import type { Radians, UnitInterval } from '../../../../core/units';

// source: Ritt, Schwarz and Eberle (2020), Sensors 20, 6308, section 6: how the surfaces of camera lenses scatter (Harvey), one set for seven lenses as measured, and two surfaces to each glass of their double Gauss lenses, which have six
const SURFACES = 12, MOST_PER_SR = 6.92, CORE_RAD: Radians = 2.04e-3, SLOPE = -1.86;
// source: OURS, a picture stands before the lens as high as the view of a camera by itself, flight/state.ts fovYDeg, so that a wide view has its true angles
const PICTURE_RAD: Radians = 55 * Math.PI / 180;
// source: MEASURED on the pyramid of look.wgsl: with each level given the light from so many of its pixels to twice as many, the finest all within and the widest all beyond, the mean about a point lies within a quarter of the law from 3 pixels to 768, in pictures 300 to 1400 high
const LEVEL_PIXELS = 1.5;
/** So many texels stand about the picture at each level, and take the light that is spread over its edge and back. */
export const BEYOND_TEXELS = 2;

export const scatteredPerSr = (off: Radians): number => SURFACES * MOST_PER_SR * (1 + (off / CORE_RAD) ** 2) ** (SLOPE / 2);
const scatteredWithin = (off: Radians): UnitInterval =>
  SURFACES * MOST_PER_SR * 2 * Math.PI * CORE_RAD ** 2 / (SLOPE + 2) * ((1 + (off / CORE_RAD) ** 2) ** (SLOPE / 2 + 1) - 1);
export const SCATTERED: UnitInterval = scatteredWithin(Math.PI / 2);

/** The share of the scattered light that each level of the pyramid spreads, the finest first. */
export function glareLevels(height: number, levels: number): UnitInterval[] {
  const within = (i: number) => i === 0 ? 0 : i === levels ? 1 : scatteredWithin(PICTURE_RAD / height * LEVEL_PIXELS * 2 ** i) / SCATTERED;
  return Array.from({ length: levels }, (_, i) => within(i + 1) - within(i));
}
