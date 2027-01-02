import { convert, type Vec3 } from '../../../core/physics/frames/coordinates';
import type { WorldLevel, Cell } from '../../../engine/render/level/world';
import type { BodyScene } from '../../../engine/simulate/worlds/scene';
import { OPEN_PX } from '../../../engine/render/level/galaxies';

export interface DesignBranch extends Cell {
  readonly designedSystem: BodyScene;
  readonly distanceM: number;
}

export function isDesignBranch(cell: Cell & Partial<Pick<DesignBranch, 'designedSystem'>>): cell is DesignBranch {
  return cell.designedSystem !== undefined;
}

export function designBranches(galaxies: WorldLevel<Cell>, supplied: ReadonlyMap<string, BodyScene>, alone = false): WorldLevel<Cell> {
  return {
    steady: true,
    *here(parent, eye) {
      if (!alone) yield* galaxies.here(parent, eye);
      if (parent !== eye) return;
      for (const scene of supplied.values()) {
        if (!scene.designed) continue;
        const { frame } = scene;
        const distanceM = Math.hypot(...convert(eye.at, frame).offset);
        if (frame.radius * eye.focalPx <= OPEN_PX * distanceM) continue;
        const galaxy = frame.parent!;
        yield { address: galaxy.id, pictureKey: galaxy.id, distanceM, designedSystem: scene,
          standing: () => ({ is: 'ready' as const, frame: galaxy, position: [0, 0, 0] as Vec3 }) } satisfies DesignBranch;
      }
    },
    size(item, eye) {
      if (!isDesignBranch(item)) return galaxies.size(item, eye);
      const radiusM = item.designedSystem.frame.radius;
      return { distanceM: item.distanceM, radiusM, errorM: radiusM / OPEN_PX };
    },
    children: (item, eye) => isDesignBranch(item) ? ['stars'] : galaxies.children(item, eye),
    flat: (item, eye, out, radiusPx, errorPx) => {
      if (!isDesignBranch(item)) return galaxies.flat(item, eye, out, radiusPx, errorPx);
    },
  };
}
