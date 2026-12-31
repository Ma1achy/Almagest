import type { Bands } from '../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../core/math/vec';
import { radiance } from '../../../core/physics/light/planck';
import { rec709Luma } from '../../../core/physics/light/srgb.twin';

// source: rust/src/band.rs, 133 klm/m2 of sunlight at 5772 K over 6.794e-5 sr, seen at its three wavelengths
const SUN_K = 5772, SUN_KLM_M2 = 133, SUN_SR = 6.794e-5, SEEN_UM = [0.61, 0.55, 0.465];
const luma = (kelvin: number) => rec709Luma(SEEN_UM.map(um => radiance(kelvin, um)));

export function glowOf(klmM2Sr: number, kelvin: number, bands: Bands): Vector3 {
  const share = klmM2Sr * SUN_SR * luma(SUN_K) / (SUN_KLM_M2 * luma(kelvin));
  const of = (c: number) => share * bands.channels[c]!.reduce((sum, [um, weight]) => sum + weight * radiance(kelvin, um, bands.z), 0);
  return [of(0), of(1), of(2)];
}

// source: rust/src/craft/views/scenes.rs `Studio`, walls that send 0.55 + 0.45 of the height; over half a sphere that is 0.85 pi
export const studioLight = ({ klmM2Sr }: { klmM2Sr: number }, bands: Bands) => glowOf(0.85 * Math.PI * klmM2Sr, SUN_K, bands);
export const studioWall = ({ klmM2Sr }: { klmM2Sr: number }, bands: Bands) => glowOf(klmM2Sr, SUN_K, bands);
