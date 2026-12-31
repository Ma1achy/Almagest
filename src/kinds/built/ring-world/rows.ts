import type { Bands } from '../../../core/physics/light/emission/bands';
import { mean3 } from '../../../core/physics/light/emission/bands';
import { radiance } from '../../../core/physics/light/planck';
import { rec709Luma } from '../../../core/physics/light/srgb.twin';
import type { Vector3 } from '../../../core/math/vec';
import type { Sphere } from '../../../engine/simulate/worlds/scene';
import { colour } from '../../../makers/built/made/things';

// source: ./ring-world.wgsl, one table of rows for a ring
const AXES = 5, THIN = 8, LAMPS = 18, SUNS = 19, STEPS = 16;
export const SUNS_HELD = 4;
// source: cloud/space-stations world/far.rs, what the floor, the walls and the back of the ring send back at the eight wavelengths of the maker
const PAINTS: readonly (readonly number[])[] = [
  [0.03, 0.036, 0.016, 0.005, 0.001, 0, 0, 0.01], [0.06, 0.14, 0.15, 0.06, 0.01, 0, 0, 0.01],
  [0.03, 0.038, 0.066, 0.045, 0.30, 0.18, 0.08, 0.03], [0.09, 0.17, 0.25, 0.33, 0.4, 0.45, 0.4, 0.06],
  [0.10, 0.16, 0.18, 0.19, 0.22, 0.25, 0.25, 0.1], [0.03, 0.04, 0.06, 0.05, 0.28, 0.18, 0.08, 0.03],
  [0.05, 0.08, 0.09, 0.1, 0.12, 0.2, 0.2, 0.08],
];
const NAMES = ['THIN', 'HAZE', 'OZONE', 'DEEP', 'SHALLOW', 'GREEN', 'SAND', 'WALL', 'MOSS', 'BACK'];
export const RING_WORLD_CONSTANTS = [...NAMES.map((name, i) => `const HOOP_${name}_ROW: u32 = ${THIN + i}u;`),
  `const HOOP_LAMPS_ROW: u32 = ${LAMPS}u;`, `const HOOP_SUNS_ROW: u32 = ${SUNS}u;`, `const HOOP_STEPS: u32 = ${STEPS}u;`].join('\n');

// source: cloud/space-stations globes/globe_surface.rs `betas`, thin air, haze and ozone
const THICK: readonly ((um: number) => number)[] = [
  um => 1.16e-5 * (0.55 / um) ** 4.08, um => 4e-6 * (0.55 / um) ** 1.2, um => um < 0.75 ? 2.4e-6 * Math.exp(-(((um - 0.60) / 0.055) ** 2)) : 0,
];
// source: cloud/space-stations band.rs, 133 klm/m2 of sunlight at 5772 K over 6.794e-5 sr, and lamps of 3300 K
const LAMP_K = 3300, luma = (kelvin: number) => rec709Luma([0.61, 0.55, 0.465].map(um => radiance(kelvin, um)));
const lampShare = (klmM2Sr: number) => klmM2Sr * 6.794e-5 * luma(5772) / (133 * luma(LAMP_K));

export interface RingSun { readonly way: Vector3; readonly wm2: Vector3 }
export function ringWorldRows({ middle, axis, radiusM, wideM, wallM, clearAt, clearM, seed, air, cloud, sea, towns, axes }: NonNullable<Sphere['ringWorld']>, bands: Bands, suns: readonly RingSun[]) {
  const held = suns.slice(0, SUNS_HELD), data = new Float32Array(4 * (SUNS + 2 * SUNS_HELD));
  const row = (at: number, ...values: number[]) => data.set(values, 4 * at);
  row(0, ...middle, radiusM);
  row(1, ...axis, wideM);
  row(2, ...clearAt, clearM);
  row(3, wallM, cloud, sea, towns);
  row(4, seed, held.length);
  axes.forEach((own, i) => row(AXES + i, ...own));
  THICK.forEach((of, i) => row(THIN + i, ...mean3(bands, um => air * of(um))));
  PAINTS.forEach((sent, i) => row(THIN + THICK.length + i, ...colour(bands, sent)));
  row(LAMPS, ...bands.channels.map(channel => lampShare(towns / Math.PI) * channel.reduce((sum, [um, weight]) => sum + weight * radiance(LAMP_K, um, bands.z), 0)));
  held.forEach(({ way, wm2 }, i) => { row(SUNS + 2 * i, ...axes.map(own => own[0] * way[0] + own[1] * way[1] + own[2] * way[2])); row(SUNS + 2 * i + 1, ...wm2); });
  return { data, points: [], light: [LAMPS, ...held.map((_, i) => SUNS + 2 * i + 1)] };
}
