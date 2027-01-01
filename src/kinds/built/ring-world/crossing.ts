import { each } from '../../../core/math/geometry/components';
import type { Vector3 } from '../../../core/math/vec';
import type { Bands } from '../../../core/physics/light/emission/bands';
import { linearRgb, shownLightInBands } from '../../../core/physics/light/colour/crossing';
import { coneOf } from '../../../core/physics/light/filters/cones';
import { radiance } from '../../../core/physics/light/planck';
import { rec709Luma } from '../../../core/physics/light/srgb.twin';
import { inverse, lookMatrix, SUNLIGHT } from '../../../engine/render/camera/graph/white';
import { evenCrossing, SEEN } from '../../../makers/built/made/bright';

const sunOf = ({ channels, z }: Bands) => channels.map(channel => channel.reduce((sum, [um, weight]) => sum + weight * radiance(SUNLIGHT, um, z), 0));

// source: OURS, the original's three wavelengths are the red, green and blue of its picture; for the eye the cones that show just those, for other bands light that is even between them
export function crossing(bands: Bands): Vector3[] {
  if (bands.z !== 0 || !bands.filters?.every(({ id }) => coneOf(id) >= 0)) return evenCrossing(bands);
  const look = lookMatrix(SUNLIGHT), back = inverse(look), white = sunOf(SEEN), cones = sunOf(bands);
  const bright = rec709Luma(look.map(row => row.reduce((sum, v, c) => sum + v * cones[c]!, 0)));
  return white.map((own, k) => {
    const [first, second, third] = shownLightInBands(linearRgb(...each(i => Number(i === k))), back);
    return [first * bright / own, second * bright / own, third * bright / own];
  });
}
