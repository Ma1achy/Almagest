import type { Vector3 } from '../../../core/math/vec';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { coneOf } from '../../../core/physics/light/filters/cones';
import { radiance } from '../../../core/physics/light/planck';
import { rec709Luma } from '../../../core/physics/light/srgb.twin';
import { inverse, lookMatrix, SUNLIGHT } from '../../../engine/render/camera/graph/looks';
import { evenCrossing, SEEN } from '../../../makers/built/made/bright';

const sunOf = ({ channels, z }: Bands) => channels.map(channel => channel.reduce((sum, [um, weight]) => sum + weight * radiance(SUNLIGHT, um, z), 0));

// source: OURS, the original's three wavelengths are the red, green and blue of its picture; for the eye the cones that show just those, for other bands light that is even between them
export function crossing(bands: Bands): Vector3[] {
  if (bands.z !== 0 || !bands.filters?.every(({ id }) => coneOf(id) >= 0)) return evenCrossing(bands);
  const look = lookMatrix(SUNLIGHT) as [Vector3, Vector3, Vector3], back = inverse(look), white = sunOf(SEEN), cones = sunOf(bands);
  const bright = rec709Luma(look.map(row => row.reduce((sum, v, c) => sum + v * cones[c]!, 0)));
  return white.map((own, k) => [0, 1, 2].map(c => back[c]![k]! * bright / own) as Vector3);
}
