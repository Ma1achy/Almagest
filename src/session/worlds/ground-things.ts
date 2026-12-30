import { broken } from '../../core/result';
import type { Frame } from '../../core/physics/frames/coordinates';
import type { Cell, Eye, WorldLevel } from '../../engine/render/level/world';
import type { OpenWorld, WorldAsk } from '../../engine/render/level/open-world';

interface Patch extends Cell { frame: Frame }
interface Group extends Cell { item: Cell; level: WorldLevel<Cell>; eye: Eye }

export function groundThings(world: OpenWorld, ask: WorldAsk): WorldLevel<Group, Patch> {
  const asked = new Set<string>();
  return {
    gathersStanding: true,
    *here(patch, eye) {
      const frame = patch.frame.parent?.parent;
      if (frame?.kind !== 'system') broken('Supply the system frame of the ground patch');
      if (asked.has(frame.id)) return;
      const local = ask.systems?.get(frame.id);
      if (!local) broken('Supply the bodies and frames that made the ground');
      const { frames, scene } = local;
      const level = world.levels({ ...ask, bodies: scene }).things;
      if (!level) broken('Supply the things level for the ground');
      const view = { ...eye, frames };
      for (const item of level.here(patch, view)) {
        asked.add(frame.id);
        yield { address: item.address, item, level, eye: view };
      }
    },
    size: group => group.level.size(group.item, group.eye),
    children: group => group.level.children(group.item, group.eye),
    flat: (group, _, out, radiusPx, errorPx) => group.level.flat(group.item, group.eye, out, radiusPx, errorPx),
  };
}
