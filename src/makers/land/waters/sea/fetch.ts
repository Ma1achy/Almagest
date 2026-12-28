import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { clamp, smooth } from '../../terrain-processes/noise';
import type { InlandWaterHit } from './level';

export interface Reach {
  readonly radiusM: number;
  readonly waterShare: number;
  readonly bedAt: (d: Vector3) => number;
}

const PROBES_M = [4000, 15000, 50000, 160000, 500000, 1500000] as const;

export function fetchM(world: Reach, dir: Vector3, east: Vector3, north: Vector3, levelM: number, windEastMS: number, windNorthMS: number, kind: InlandWaterHit['kind'], toEdgeM: number): number {
  if (kind === 'river' || kind === 'pool') return Math.max(25, 2 * toEdgeM);
  if (kind === 'lake') return clamp(2.5 * toEdgeM, 150, 250000);
  const speed = Math.hypot(windEastMS, windNorthMS);
  if (speed < 0.05) return 50000;
  const upE = -windEastMS / speed, upN = -windNorthMS / speed;
  const most = Math.min(2500000, 0.8 * world.radiusM * Math.max(world.waterShare, 0.05));
  let reach = most;
  for (let i = PROBES_M.length - 1; i >= 0; i--) {
    const away = PROBES_M[i]!;
    if (away >= most) continue;
    const c = Math.cos(away / world.radiusM), s = Math.sin(away / world.radiusM);
    const probe: Vector3 = [0, 1, 2].map(k => dir[k]! * c + (east[k]! * upE + north[k]! * upN) * s) as Vector3;
    const land = smooth(-4, 16, world.bedAt(probe) - levelM);
    reach = (i > 0 ? PROBES_M[i - 1]! : 300) * land + reach * (1 - land);
  }
  return Math.max(300, reach);
}
