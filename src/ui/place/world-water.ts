import { BoundedMap } from '../../core/memory/cache';
import { faceOf } from '../../core/math/geometry/cube';
import { groundOfCell, type GroundNow } from '../../engine/run/fields/near';
import type { Land } from '../../makers/land/planet-sites/land/ground/relief';
import type { Vector3 } from '../flight/travel';

export function waterDepth(land: Land,radiusM:number,frame:string,level:number) {
  const cells = new BoundedMap<string, GroundNow>(6);
  const n = 2 ** level, index = (x: number) => Math.min(n - 1, Math.floor((x + 1) * n / 2));
  return (p: Vector3) => {
    const { face, u, v } = faceOf(p);
    const at = [face, index(u), index(v)] as const, key = at.join('/');
    const cell = cells.getOrMake(key, () => groundOfCell(land, radiusM, { frame, level, at }));
    return cell.depth!(p);
  };
}
