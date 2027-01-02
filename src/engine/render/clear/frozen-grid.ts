import { clamp, type Vector3 } from '../../../core/math/vec';
import { failed, succeeded, type Result } from '../../../core/result';
import type { FrozenSection } from '../../../makers/land/terrain/landforms/water/ice/section';
import { firnDensityKgM3, type Burial } from '../../../makers/land/terrain/landforms/water/ice/strata';
import { iceDensityKgM3 } from '../../../makers/land/terrain/landforms/water/ice/strain';
import type { ClearOpticalRecord } from './contract';
import { bakeSdfBrick, type SdfBrickRecord } from './grid-fields';

export interface FrozenGrid {
  readonly leastM: Vector3;
  readonly cellM: number;
  readonly dims: readonly [number, number, number];
  readonly section: FrozenSection;
  readonly siteM: (cameraM: Vector3) => Vector3;
  readonly burial?: Burial;
  readonly crystal: ClearOpticalRecord;
  readonly snow: ClearOpticalRecord;
  readonly grainRadiusM: number;
  readonly bubbleRadiusM: number;
  readonly dirtRadiusM: number;
  readonly dirt: ClearOpticalRecord;
  readonly mediumIndex?: number;
}

type FrozenFault = { kind: 'invalid-frozen-grid'; cellM: number; dims: Readonly<Vector3> };

export function frozenGrid(grid: FrozenGrid): Result<SdfBrickRecord, FrozenFault> {
  const { leastM, cellM, dims, crystal, burial, snow } = grid;
  if (!(cellM > 0 && grid.grainRadiusM > 0 && grid.bubbleRadiusM > 0 && grid.dirtRadiusM > 0)
    || dims.some(n => !Number.isInteger(n) || n < 2)) {
    return failed({ kind: 'invalid-frozen-grid', cellM, dims });
  }
  const [nx, ny, nz] = dims;
  const distances = new Float32Array(nx * ny * nz);
  const coefficientsPerM = new Float32Array(nx * ny * nz * 4);
  let lastEastM: number | undefined;
  let lastNorthM: number | undefined;
  let column: ReturnType<FrozenSection> | undefined;
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const [eastM, northM, heightM] = grid.siteM([leastM[0] + i * cellM, leastM[1] + j * cellM, leastM[2] + k * cellM]);
    if (!column || lastEastM !== eastM || lastNorthM !== northM) {
      lastEastM = eastM;
      lastNorthM = northM;
      column = grid.section(eastM, northM, cellM);
    }
    const layer = column(heightM);
    const offset = 4 * ((k * ny + j) * nx + i);
    distances[offset / 4] = layer.distanceM;
    const density = burial ? firnDensityKgM3(burial, layer.depthM) / iceDensityKgM3 : 1;
    const snowShare = clamp(0.5 - layer.depthM / cellM, 0, 1)
      - clamp(0.5 - (layer.depthM + layer.snowM) / cellM, 0, 1);
    // source: projected area per volume of spherical inclusions, 3 phi / (4 r), geometric optics.
    const dustPerM = 3 * layer.debris / (4 * grid.dirtRadiusM);
    const bubblesPerM = 3 * layer.bubbleFraction / (4 * grid.bubbleRadiusM);
    const grainPerM = 3 * Math.min(density, 1 - density) / (4 * grid.grainRadiusM);
    for (let c = 0; c < 3; c++) {
      coefficientsPerM[offset + c] = density * crystal.absorptionPerM[c]! + dustPerM * (1 - grid.dirt.albedo[c]!);
    }
    coefficientsPerM[offset + 3] = crystal.scatteringPerM[0] + bubblesPerM + grainPerM + snowShare * snow.scatteringPerM[0];
  }
  const brick = bakeSdfBrick(leastM, cellM, dims, distances, {
    primaryAlbedo: crystal.albedo, secondaryAlbedo: crystal.albedo, accentAlbedo: crystal.albedo,
    roughness: crystal.roughness, exteriorMediumIndex: grid.mediumIndex,
    subsurfaceScaleM: grid.grainRadiusM, absorptionPerM: crystal.absorptionPerM, scatteringPerM: crystal.scatteringPerM,
  });
  return succeeded({ ...brick, coefficientsPerM, refractiveIndex: crystal.refractiveIndex, asymmetryG: crystal.asymmetryG });
}
