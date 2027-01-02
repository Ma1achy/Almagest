import * as det from '../../../../core/math/det';
import type { GalaxyStructureContext } from './disc-pattern';

export function dustLane(p: GalaxyStructureContext['params'], lx: number, ly: number, lz: number) {
  const laneTilt = p.prolate ? 1.34 : 1.24 + 0.18 * Math.min(p.warpStrength ?? 0.35, 1.0);
  const ct = det.cos(laneTilt);
  const st = det.sin(laneTilt);
  const x = lx;
  const y = ct * ly - st * lz;
  const z = st * ly + ct * lz;
  return { x, y, z, ct, st };
}
