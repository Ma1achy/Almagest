import { add, dot, sub, unit, type Vector3 } from '../../../math/vec';

export interface Boundary {
  distanceM: number;
  outward: Vector3;
  next: number;
}

export interface Section {
  readonly topM: number;
  readonly bottomM: number;
  readonly slope: number;
  readonly radiusM?: number;
}

export function boundary(section: Section, layer: number, pointM: Vector3, ray: Vector3): Boundary {
  const { topM, bottomM, slope, radiusM } = section;
  if (radiusM !== undefined) {
    // source: positive root of |offset + ray t|² = radius² for an interior point.
    const offset = sub(pointM, [0, 0, radiusM]);
    const alongM = dot(offset, ray);
    const remainingM2 = Math.max(0, radiusM * radiusM - dot(offset, offset));
    const rootM = Math.sqrt(alongM * alongM + remainingM2);
    const distanceM = alongM > 0 ? remainingM2 / (rootM + alongM) : rootM - alongM;
    const outward = unit(add(offset, ray, distanceM));
    return { distanceM, outward, next: outward[2] < 0 ? -1 : 1 };
  }
  // source: intersections with z = top and z = bottom + slope x.
  const topDistanceM = ray[2] < 0 ? (topM - pointM[2]) / ray[2] : Infinity;
  const approach = ray[2] - slope * ray[0];
  const bottomDistanceM = approach > 0 ? (bottomM + slope * pointM[0] - pointM[2]) / approach : Infinity;
  return topDistanceM < bottomDistanceM
    ? { distanceM: Math.max(0, topDistanceM), outward: [0, 0, -1], next: layer - 1 }
    : { distanceM: Math.max(0, bottomDistanceM), outward: unit([-slope, 0, 1]), next: layer + 1 };
}
