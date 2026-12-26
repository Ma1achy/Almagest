export const TILE_PERIODS_MPC = [8, 16, 32, 64, 128] as const;

interface SeamFold {
  periodMpc: number;
  bins: Float64Array;
  stepAtZero: number;
  maxInteriorStep: number;
  wallJumpMean: number;
  interiorJumpMean: number;
  wallJumpMax: number;
  interiorJumpMax: number;
  wallRatio: number;
}

interface SeamReport {
  totalPoints: number;
  totalWeight: number;
  folds: SeamFold[];
  worstStepAt8Mpc: number;
  worstWallRatio: number;
}

// source: 16 bins per tile period (0.5 Mpc at level 12) and 8 slabs per tile (1 Mpc at level 12)
const FOLD_BINS = 16;

function jumpBetween(a: number, b: number) {
  const mean = 0.5 * (a + b);
  return mean > 0 ? Math.abs(a - b) / mean : 0;
}

export function webSeams(
  pointsMpc: Float32Array | Float64Array,
  weights?: ArrayLike<number>,
  periodsMpc: readonly number[] = TILE_PERIODS_MPC,
): SeamReport {
  const totalPoints = Math.floor(pointsMpc.length / 3);
  let totalWeight = 0;
  let minCoord = Infinity, maxCoord = -Infinity;
  for (let i = 0; i < totalPoints; i++) {
    const w = weights ? weights[i]! : 1;
    if (!(w > 0)) continue;
    totalWeight += w;
    for (let a = 0; a < 3; a++) {
      const x = pointsMpc[3 * i + a]!;
      if (x < minCoord) minCoord = x;
      if (x > maxCoord) maxCoord = x;
    }
  }

  const folds: SeamFold[] = periodsMpc.map(periodMpc => {
    const bins = new Float64Array(FOLD_BINS);
    const binWidthMpc = periodMpc / FOLD_BINS;
    const slabsPerTile = 8;
    const slabMpc = periodMpc / slabsPerTile;
    const loSlab = totalWeight > 0 ? Math.floor(minCoord / slabMpc) : 0;
    const hiSlab = totalWeight > 0 ? Math.floor(maxCoord / slabMpc) : -1;
    const slabCount = Math.max(0, hiSlab - loSlab + 1);
    const axisSlabs = [new Float64Array(slabCount), new Float64Array(slabCount), new Float64Array(slabCount)];

    for (let i = 0; i < totalPoints; i++) {
      const w = weights ? weights[i]! : 1;
      if (!(w > 0)) continue;
      for (let a = 0; a < 3; a++) {
        const x = pointsMpc[3 * i + a]!;
        let folded = x % periodMpc;
        if (folded < 0) folded += periodMpc;
        if (folded >= periodMpc) folded = 0;
        const bin = Math.min(FOLD_BINS - 1, Math.floor(folded / binWidthMpc));
        bins[bin]! += w;
        axisSlabs[a]![Math.floor(x / slabMpc) - loSlab]! += w;
      }
    }

    const stepAtZero = jumpBetween(bins[0]!, bins[FOLD_BINS - 1]!);
    let maxInteriorStep = 0;
    for (let b = 1; b < FOLD_BINS; b++) {
      const step = jumpBetween(bins[b]!, bins[b - 1]!);
      if (step > maxInteriorStep) maxInteriorStep = step;
    }

    let wallSum = 0, wallCount = 0, wallJumpMax = 0;
    let interiorSum = 0, interiorCount = 0, interiorJumpMax = 0;
    for (let a = 0; a < 3; a++) {
      const slabs = axisSlabs[a]!;
      let peak = 0;
      for (let s = 0; s < slabCount; s++) if (slabs[s]! > peak) peak = slabs[s]!;
      // source: exclude thin grazing sphere caps (< 20% of peak cross-section) where count is small
      const floor = 0.2 * peak;
      if (!(floor > 0)) continue;
      for (let s = 1; s < slabCount; s++) {
        const prev = slabs[s - 1]!, curr = slabs[s]!;
        if (prev < floor || curr < floor) continue;
        const jump = jumpBetween(curr, prev);
        const slabIndex = loSlab + s;
        const isWall = ((slabIndex % slabsPerTile) + slabsPerTile) % slabsPerTile === 0;
        if (isWall) {
          wallSum += jump;
          wallCount++;
          if (jump > wallJumpMax) wallJumpMax = jump;
        } else {
          interiorSum += jump;
          interiorCount++;
          if (jump > interiorJumpMax) interiorJumpMax = jump;
        }
      }
    }

    const wallJumpMean = wallCount ? wallSum / wallCount : 0;
    const interiorJumpMean = interiorCount ? interiorSum / interiorCount : 0;
    const wallRatio = interiorJumpMean > 0 ? wallJumpMean / interiorJumpMean : 1;
    return {
      periodMpc, bins, stepAtZero, maxInteriorStep,
      wallJumpMean, interiorJumpMean, wallJumpMax, interiorJumpMax, wallRatio,
    };
  });

  const at8 = folds.find(f => f.periodMpc === 8)?.stepAtZero ?? 0;
  const worstWallRatio = folds.reduce((m, f) => Math.max(m, f.wallRatio), 0);
  return { totalPoints, totalWeight, folds, worstStepAt8Mpc: at8, worstWallRatio };
}
