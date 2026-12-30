import { parsecM } from '../../../../core/physics/constants';
import { unhandled } from '../../../../core/result';
import type { Sphere } from '../../../../engine/simulate/worlds/scene';
import type { Gassy } from '../../../../universe/systems/air/gassy';

// source: cloud/stars-look-3 gas envelope outer radii in stellar radii
export function gasReach(sphere: Pick<Sphere, 'radiusM'>, gas: Gassy): number {
  switch (gas.kind) {
    case 'wind': return 16;
    case 'wolf-rayet': return 24;
    case 'fast': return 9;
    case 'dust': return 12.7 * gas.gap;
    case 'rubble': return 1.06 * gas.outer;
    case 'nebula': return (1.25 * gas.parsecs * parsecM) / sphere.radiusM;
    case 'brown': return 1;
    default: return unhandled(gas);
  }
}
