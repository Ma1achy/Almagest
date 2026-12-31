import { convert, type Vec3 } from '../../../core/physics/frames/coordinates';
import { broken } from '../../../core/result';
import type { WorldLevel, Cell } from '../../../engine/render/level/world';
import type { BodyScene } from '../../../engine/simulate/worlds/scene';
import { OPEN_PX } from '../../../engine/render/level/galaxies';
import { groundDesignNames } from './ground';
import { designNamed, designSystem, sceneOfDesign } from './index';

export interface DesignBranch extends Cell {
  readonly designedSystem: BodyScene;
  readonly distanceM: number;
}

export function isDesignBranch(cell: Cell): cell is DesignBranch {
  return 'designedSystem' in cell;
}

export function designBranches(galaxies: WorldLevel<Cell>, supplied?: ReadonlyMap<string, BodyScene>): WorldLevel<Cell> {
  return {
    steady: true,
    *here(parent, eye) {
      yield* galaxies.here(parent, eye);
      if (parent !== eye) return;
      const visited = [...supplied?.keys() ?? []].flatMap(key => designSystem(key)?.scene.frame.parent!.id ?? []);
      for (const name of new Set([...groundDesignNames, ...visited])) {
        const design = designNamed(name);
        if (!design) broken('A listed ground design has a record');
        const shown = supplied?.get(design.scene.frame.id), frame = shown?.frame ?? design.scene.frame;
        const distanceM = Math.hypot(...convert(eye.at, frame).offset);
        if (frame.radius * eye.focalPx <= OPEN_PX * distanceM) continue;
        const galaxy = frame.parent!;
        yield { address: name, pictureKey: name, distanceM, designedSystem: shown ?? sceneOfDesign(design, eye.time),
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
