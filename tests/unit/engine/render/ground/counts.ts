export interface GroundCounts {
  readonly totalRays: number;
  readonly hitRays: number;
  readonly stoneHits: number;
  readonly meanSteps: number;
  readonly p50Steps: number;
  readonly p95Steps: number;
  readonly maxSteps: number;
  readonly meanConeSteps: number;
  readonly meanShadowSteps: number;
  readonly histogram: readonly number[];
}

export function summarizeGroundCounts(pixels: Uint32Array): GroundCounts {
  const totalRays = pixels.length >>> 1;
  const histogram = new Array<number>(32).fill(0);
  if (!totalRays) {
    return {
      totalRays: 0, hitRays: 0, stoneHits: 0,
      meanSteps: 0, p50Steps: 0, p95Steps: 0, maxSteps: 0,
      meanConeSteps: 0, meanShadowSteps: 0, histogram,
    };
  }
  const steps = new Uint8Array(totalRays);
  let hitRays = 0;
  let stoneHits = 0;
  let sumSteps = 0;
  let sumCone = 0;
  let sumShadow = 0;
  let maxSteps = 0;

  for (let i = 0; i < totalRays; i++) {
    const stat = pixels[i * 2 + 1]!;
    const traceSteps = stat & 255;
    const shadowSteps = (stat >>> 8) & 255;
    const coneSteps = (stat >>> 16) & 255;
    const flags = (stat >>> 24) & 255;
    steps[i] = traceSteps;
    sumSteps += traceSteps;
    sumCone += coneSteps;
    sumShadow += shadowSteps;
    if (traceSteps > maxSteps) maxSteps = traceSteps;
    if (flags & 1) hitRays++;
    if (flags & 2) stoneHits++;
    histogram[Math.min(31, traceSteps >>> 2)]!++;
  }

  steps.sort();
  const p50Steps = steps[Math.floor(totalRays * 0.50)]!;
  const p95Steps = steps[Math.min(totalRays - 1, Math.floor(totalRays * 0.95))]!;

  return {
    totalRays,
    hitRays,
    stoneHits,
    meanSteps: sumSteps / totalRays,
    p50Steps,
    p95Steps,
    maxSteps,
    meanConeSteps: sumCone / totalRays,
    meanShadowSteps: sumShadow / totalRays,
    histogram,
  };
}

export function decodeRgbaBytes(pixels: Uint32Array): Uint8Array {
  const count = pixels.length >>> 1;
  const rgba = new Uint8Array(count * 4);
  for (let i = 0; i < count; i++) {
    const word = pixels[i * 2]!;
    rgba[i * 4] = word & 255;
    rgba[i * 4 + 1] = (word >>> 8) & 255;
    rgba[i * 4 + 2] = (word >>> 16) & 255;
    rgba[i * 4 + 3] = (word >>> 24) & 255;
  }
  return rgba;
}
