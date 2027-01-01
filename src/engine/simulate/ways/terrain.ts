import { dot } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { WayTerrain } from '../../../makers/built/ways/gives';
import { unitDir } from '../../../makers/built/ways/ground-sample';

export function slopeFromNormal(normal: Vec3, direction: Vec3): number {
  const cosSlope = Math.min(1, Math.max(1e-4, dot(normal, unitDir(direction))));
  return Math.sqrt(Math.max(0, 1 - cosSlope * cosSlope)) / cosSlope;
}

export function overIce(terrain: WayTerrain, surfaceLevelM: number, grip: number): WayTerrain {
  return { ...terrain, grip, minHeightM: surfaceLevelM, maxHeightM: surfaceLevelM, slopeTan: 0, stepM: 0, loose: 0 };
}

export function wayTerrainFromGround(
  ground: { readonly reliefM: number; readonly normal: Vec3; readonly looseM: number; readonly plumbUp?: Vec3 },
  wet: { readonly surfacePresent: boolean; readonly iceCoverShare?: number; readonly iceGrip?: number },
  treeCover: number,
  treeHeightM: number,
  direction: Vec3,
  cellM: number,
): WayTerrain {
  const slopeTan = slopeFromNormal(ground.normal, ground.plumbUp ?? direction);
  const halfDropM = 0.5 * cellM * slopeTan;
  const loose = Math.min(1, Math.max(0, ground.looseM));
  // source: Coulomb traction on dry rock (~0.8), loose soil (~0.55) and wet ground (~0.45).
  const ice = wet.iceCoverShare ?? 0;
  const dryGrip = 0.8 - 0.25 * loose;
  const dampGrip = wet.surfacePresent ? Math.max(0.25, dryGrip - 0.2) : dryGrip;
  const grip = dampGrip * (1 - ice) + (wet.iceGrip ?? dampGrip) * ice;
  return {
    minHeightM: ground.reliefM - halfDropM,
    maxHeightM: ground.reliefM + halfDropM,
    slopeTan,
    stepM: 0,
    grip,
    loose,
    treeCover,
    treeHeightM,
    building: null,
    fear: 0,
    roadUse: 0,
  };
}
