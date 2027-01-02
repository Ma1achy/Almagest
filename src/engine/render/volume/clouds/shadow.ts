import { add, dot, scale, unit, type Vector3 } from '../../../../core/math/vec';
import { succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { CloudColumn } from './gives';
import { through, type Passage } from './transport';

export function shellDistance(column: CloudColumn, heightM: number, sun: Vector3) {
  const { up, surfaceM } = column;
  const startM = surfaceM + heightM;
  const projectionM = startM * dot(sun, up);
  // source: positive root of the ray and spherical shell intersection, rationalised for a distant centre.
  return function distanceM(levelM: number) {
    const deltaM2 = (levelM - heightM) * (2 * surfaceM + levelM + heightM);
    const rootM = Math.sqrt(projectionM ** 2 + deltaM2);
    return projectionM > 0 ? deltaM2 / (rootM + projectionM) : rootM - projectionM;
  };
}

export const clearPath = { direct: 1, down: 1, opticalDepth: 0 };

export function joined(first: Passage, second: Passage): Passage {
  // source: conservative two-stream adding, total R/T is the sum of layer R/T.
  return { direct: first.direct * second.direct, opticalDepth: first.opticalDepth + second.opticalDepth,
    down: 1 / (1 / first.down + 1 / second.down - 1) };
}

export function overhead(column: CloudColumn, heightM: number, sun: Vector3, angularRadiusRad: number): Answer<Passage & { samples: number }> {
  const { up, surfaceM, topM, boundariesM } = column;
  const startM = surfaceM + heightM;
  const distanceM = shellDistance(column, heightM, sun);
  let path: Passage = clearPath, samples = 0;
  let start = 0, lowM = heightM;
  if (heightM < topM) for (const highM of boundariesM) {
    if (highM <= lowM) continue;
    const end = distanceM(highM), centreM = (start + end) / 2;
    const direction = unit(add(scale(up, startM), sun, centreM));
    // source: project the segment length onto the local tangent plane and include the apparent diameter of the light.
    const tangent = Math.sqrt(Math.max(0, 1 - dot(sun, direction) ** 2));
    const widthM = Math.hypot(column.cellM, 2 * centreM * angularRadiusRad, (end - start) * tangent);
    let sky = column;
    if (column.nearby && centreM * tangent > column.cellM / 2) {
      const next = column.nearby({ direction, cellM: widthM });
      if (!next.ok) return next;
      sky = next.value;
    }
    const offsetM = surfaceM - sky.surfaceM;
    const medium = sky.sample(lowM + offsetM, highM + offsetM, direction, widthM);
    path = joined(path, through(medium, end - start));
    samples++;
    start = end;
    lowM = highM;
  }
  return succeeded({ ...path, samples });
}
