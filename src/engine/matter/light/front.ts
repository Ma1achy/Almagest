// source: Fresnel reflectance at normal incidence, evaluated as in light/pass.wgsl at 1bee23c54.
export function mirrorFront(index: number): number {
  const n = Math.fround(index);
  const amplitude = Math.fround(Math.fround(n - 1) / Math.fround(n + 1));
  return Math.fround(amplitude * amplitude);
}

const water = { index: 1.33 } as const;
export const optics = { WATER_INDEX: water.index, WATER_FRONT: mirrorFront(water.index), LEAST_ROUGH: 0.02 } as const;
