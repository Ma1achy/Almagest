import type { Bands } from '../../../core/physics/light/emission/bands';
import type { Vector3 } from '../../../core/math/vec';
import { radiance } from '../../../core/physics/light/planck';
import { rec709Luma } from '../../../core/physics/light/srgb.twin';

// source: rust/src/band.rs, 133 klm/m2 of sunlight at 5772 K over 6.794e-5 sr, seen at its three wavelengths
const SUN_K = 5772, SUN_KLM_M2 = 133, SUN_SR = 6.794e-5, SEEN_UM = [0.61, 0.55, 0.465] as const;
const luma = (kelvin: number) => rec709Luma(SEEN_UM.map(um => radiance(kelvin, um)));

export function glowAt(klmM2Sr: number, kelvin: number): (um: number, z?: number) => number {
  const share = klmM2Sr * SUN_SR * luma(SUN_K) / (SUN_KLM_M2 * luma(kelvin));
  return (um, z) => share * radiance(kelvin, um, z);
}
export function glowOf(klmM2Sr: number, kelvin: number, bands: Bands): Vector3 {
  const at = glowAt(klmM2Sr, kelvin), of = (c: number) => bands.channels[c]!.reduce((sum, [um, weight]) => sum + weight * at(um, bands.z), 0);
  return [of(0), of(1), of(2)];
}

// source: rust/src/craft/views/scenes.rs `Studio`, walls that send 0.55 + 0.45 of the height; over half a sphere that is 0.85 pi
export const studioLight = ({ klmM2Sr }: { klmM2Sr: number }, bands: Bands) => glowOf(0.85 * Math.PI * klmM2Sr, SUN_K, bands);
export const studioWall = ({ klmM2Sr }: { klmM2Sr: number }, bands: Bands) => glowOf(klmM2Sr, SUN_K, bands);

export const SEEN: Bands = { channels: [[[SEEN_UM[0], 1]], [[SEEN_UM[1], 1]], [[SEEN_UM[2], 1]]], z: 0 };
// source: OURS, light that the maker works out at its three wavelengths taken as even between them against sunlight; a row for each wavelength, what it sends into each band
export function evenCrossing({ channels, z }: Bands): Vector3[] {
  const [red, green, blue] = SEEN_UM;
  const share = (um: number): Vector3 => {
    if (um >= green) { const t = Math.min((um - green) / (red - green), 1); return [t, 1 - t, 0]; }
    const t = Math.min((green - um) / (green - blue), 1); return [0, 1 - t, t];
  };
  return SEEN_UM.map((own, k) => channels.map(channel => channel.reduce((sum, [um, weight]) =>
    sum + weight * share(um / (1 + z))[k]! * radiance(SUN_K, um, z) / radiance(SUN_K, own, 0), 0)) as Vector3);
}
