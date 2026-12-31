import { broken } from '../../core/result';
import type { Frame } from '../../core/physics/frames/coordinates';
import type { Cell, Eye, WorldLevel } from '../../engine/render/level/world';
import type { SystemStar } from '../../engine/render/level/system';
import type { OpenWorld, WorldAsk } from '../../engine/render/level/open-world';

interface Patch extends Cell { frame: Frame }
interface Group extends Cell { item: Cell; level: WorldLevel<Cell>; eye: Eye }

const isStar = (cell: Cell): cell is SystemStar => 'materialize' in cell;
const isPatch = (cell: Cell): cell is Patch => 'frame' in cell;

function systemFrameId(parent: Cell): string | undefined {
  if (isStar(parent)) return parent.materialize()?.scene.frame.id;
  if (!isPatch(parent)) return;
  const frame = parent.frame.parent?.parent;
  if (frame?.kind !== 'system') broken('Supply the system frame of the ground patch');
  return frame.id;
}

export function systemThings(world: OpenWorld, ask: WorldAsk): WorldLevel<Group> {
  const asked = new Set<string>();
  return {
    gathersStanding: true,
    *here(parent, eye) {
      const id = systemFrameId(parent);
      if (!id || asked.has(id)) return;
      const local = ask.systems?.get(id);
      if (!local) broken('Supply the bodies and frames of the system');
      const { frames, scene } = local;
      const level = world.levels({ ...ask, bodies: scene }).things;
      if (!level) broken('Supply the things level for the system');
      const view = { ...eye, frames };
      for (const item of level.here(parent, view)) {
        asked.add(id);
        yield { address: item.address, item, level, eye: view };
      }
    },
    size: group => group.level.size(group.item, group.eye),
    children: group => group.level.children(group.item, group.eye),
    flat: (group, _, out, radiusPx, errorPx) => group.level.flat(group.item, group.eye, out, radiusPx, errorPx),
  };
}
