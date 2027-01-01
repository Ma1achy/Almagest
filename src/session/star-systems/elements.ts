import * as det from '../../core/math/det';
import { regionMembers } from '../../makers/cosmos/galaxy/scene/regions/region-members';
import { inSpace } from '../../core/random/chain';
import { clusterGas } from '../../makers/cosmos/galaxy/physics/cluster-gas';
import type { GalaxyStructureContext } from '../../makers/cosmos/galaxy/subsystems/galaxy-field';
import type { StarPlace } from '../../universe/address/index';
import type { Vector3 } from '../../universe/systems/record';
import { companionRank } from '../../universe/web/lattice';

export function starElements(galaxy: number, ctx: GalaxyStructureContext | null, place: StarPlace, at: Vector3, ageGyr: number) {
  if (!ctx?.gas) return;
  const [level, x, y, z, rank] = place;
  if (!level && x === 2) {
    const member = regionMembers(ctx)[rank];
    if (!member) return;
    const { c, s } = member;
    return (c.key === s.key ? c : c.others.find(other => other.key === s.key))?.elements;
  }
  // source: camera-starfield, three cluster hubs in a cell, trial % hubCount, companions share the primary's trial
  const cluster = inSpace(galaxy, 'place', level, x, y, z, level ? rank % companionRank % 3 : rank);
  return clusterGas(ctx.gas.tables.profiles, det.hypot(at[0], at[1]) * ctx.units.kpcPerUnit, ageGyr, cluster)?.elements;
}
