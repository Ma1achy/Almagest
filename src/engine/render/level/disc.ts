// source: the angle under which a ball is seen, its sine is its radius over its distance; an eye on its surface sees no edge
export const discRadiusPx = (radiusM: number, distanceM: number, focalPx: number): number =>
  distanceM > radiusM ? focalPx * radiusM / Math.sqrt(distanceM ** 2 - radiusM ** 2) : Infinity;

// source: OURS, what is made for a size seen goes in steps of two, and a step stays until the size has left it by a whole step, so that a slow eye does not ask again and again
const KEPT_WITHIN = 4;
export const inSteps = (size: number, before = 0): number =>
  before <= size && before * KEPT_WITHIN > size ? before : 2 ** Math.floor(Math.log2(size));
