import type { RayTable } from './mass/table';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { bentTo } from './bend';

export interface StarBend { holeKm: readonly number[]; rays: RayTable; least: number; past: number }
export function starsMoved(centre: readonly number[], r: number, rays: RayTable, f: { focal: number; width: number; height: number }): StarBend | null {
  const [x, y, z] = centre as Vector3, d = Math.hypot(x, y, z), corner = Math.atan(Math.hypot(f.width, f.height) / 2 / f.focal), from = Math.acos(Math.max(-1, Math.min(1, -z / d)));
  const reach = Math.min(Math.PI, bentTo(r, 1 / f.focal)), aside = Math.max(0, from - corner);
  if (aside >= reach) return null;
  const inside = z < 0 && Math.abs(x / z) * f.focal <= f.width / 2 && Math.abs(y / z) * f.focal <= f.height / 2;

  return { holeKm: centre, rays, least: Math.cos(reach), past: inside ? 0 : Math.min(1.2, rays.moved(Math.max(aside, rays.edge), r)) };
}
