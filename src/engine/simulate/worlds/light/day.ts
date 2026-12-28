import { type BodyScene, type Sphere, AU_M } from '../scene';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import { each } from '../../../../core/math/geometry/components';
import { radiance } from '../../../../core/physics/light/planck';
import { dayOf } from '../frame';
export { dayOf } from '../frame';

export function lighting(scene: BodyScene, bands: Bands) {
  const light = (s: Sphere) => each(c => bands.channels[c]!.reduce((a, [um, w]) => a + w * radiance(s.temperatureK, um, bands.z), 0));
  const byName = [...scene.spheres].sort((a, b) => a.id < b.id ? -1 : 1), lit = byName.filter(s => s.albedo !== undefined), mid = each(i => lit.reduce((a, s) => a + s.position[i]! / lit.length, 0));
  const stars = byName.filter(s => s.albedo === undefined).map(sphere => {
    const flux = each(c => Math.PI * light(sphere)[c]! * (sphere.radiusM / AU_M) ** 2);
    return { sphere, flux, strength: Math.max(...flux) / Math.hypot(...each(i => sphere.position[i]! - mid[i]!)) ** 2 };
  }).sort((a, b) => b.strength - a.strength || (a.sphere.id < b.sphere.id ? -1 : 1));
  const suns = stars.map(s => s.sphere);
  return { stars, suns, days: lit.map(sphere => ({ sphere, day: dayOf(scene, sphere, suns) })) };
}
export const shadeS = (s: Sphere) => Math.min(s.spin?.periodS ?? 1e9, 1e9) / 24;
