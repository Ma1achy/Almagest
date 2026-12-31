import { len, unit, type Vector3 } from '../../../core/math/vec';
import { convert, type Frame } from '../../../core/physics/frames/coordinates';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { radiance } from '../../../core/physics/light/planck';
import type { BodyScene, Sphere } from '../../simulate/worlds/scene';

export interface Sun { readonly star: Sphere; readonly way: Vector3; readonly wideRad: number }

export const sunsOver = ({ spheres }: BodyScene, system: Frame, own: Frame): Sun[] => spheres
  .filter(({ albedo, temperatureK }) => albedo === undefined && temperatureK > 0)
  .map(star => {
    const at = convert({ frame: system, cell: [0, 0, 0], offset: star.position }, own).offset as Vector3;
    return { star, way: unit(at), wideRad: star.radiusM / len(at) };
  });

export function kelvinOf(suns: readonly Sun[]): number {
  const power = ({ star }: Sun) => star.temperatureK ** 4 * star.radiusM ** 2;
  return suns.reduce<Sun | undefined>((most, sun) => !most || power(sun) > power(most) ? sun : most, undefined)?.star.temperatureK ?? 5772;
}

export function sunWm2({ star, wideRad }: Sun, bands: Bands, wm2PerNmgy: Readonly<Vector3>): Vector3 {
  // source: solid angle of a uniformly bright projected stellar disc
  const angleSr = Math.PI * wideRad ** 2;
  const of = (c: number) => (star.sends ?? 1) * wm2PerNmgy[c]! * angleSr * bands.channels[c]!.reduce((sum, [um, weight]) => sum + weight * radiance(star.temperatureK, um, bands.z), 0);
  return [of(0), of(1), of(2)];
}
