import { len, scale, sub } from '../../../../core/math/vec';
import { parsecM } from '../../../../core/physics/constants';
import { convert, type Frame, type Vec3 } from '../../../../core/physics/frames/coordinates';
import type { AnswerFault } from '../../../../universe/address/faces';
import type { Nebulae, NebulaNear } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import type { NebulaMaps } from '../nebulae/maps';
import { cameraIn } from '../../camera/flight/view-axes';
import type { FlatSpace } from '../../debug-picture/scene';
import type { WorldLevel } from '../../level/world';
import type { StarHome } from '../../star-life/level';
import { volumeLevels, type VolumeCell } from '../gas/levels';

export interface GalaxyLight {
  address: string;
  watts: Vec3;
  cells: (VolumeCell & { frame: number; least: Vec3; edge: number })[];
  regions: readonly NebulaNear[];
  frame?: number;
  shapes?: Pick<NebulaMaps, 'of'>;
}

export interface LuminousSpace extends FlatSpace { light?: GalaxyLight }

export interface EmittingHome extends StarHome {
  field: Nebulae;
  light: GalaxyLight;
}

interface Sample {
  address: string;
  slot: number;
  home: EmittingHome;
  part: Frame;
  cell: VolumeCell;
  levels: ReturnType<typeof volumeLevels>;
  distanceM: number;
}

export function emittingCells(tell: (fault: AnswerFault) => void): WorldLevel<Sample, EmittingHome | Sample> {
  let slot = 0;
  return {
    *here(parent, eye) {
      const home = 'home' in parent ? parent.home : parent;
      const { address, galaxy, field } = home;
      const eyePc = scale(convert(eye.at, galaxy.frame).offset, galaxy.frame.unitPc);
      const sample = (part: Frame, levels: Sample['levels'], cell: VolumeCell): Sample => ({
        address, home, slot: slot++, cell, levels, part, distanceM: len(sub(cell.centrePc, eyePc)) * parsecM,
      });
      if ('home' in parent) {
        const finer = parent.levels.children(parent.cell);
        if (!finer.ok) {
          if (finer.error.kind !== 'nothing-there') tell(finer.error);
          return;
        }
        for (const cell of finer.value) yield sample(parent.part, parent.levels, cell);
        return;
      }
      const flat = galaxy.stars?.tree;
      if (!flat) return;
      flat.select(cameraIn(home.camera, eye.frames, galaxy.frame), 2 / eye.focalPx);
      for (const system of flat.places.keys()) {
        const part = flat.frames[system]!, levels = volumeLevels(flat.tree, part, galaxy.frame, field);
        const { first, dims } = flat.tree.roots[system]!;
        for (let i = 0; i < dims[0] * dims[1] * dims[2]; i++) {
          const root = levels.read(first + i);
          if (root.ok) yield sample(part, levels, root.value);
          else if (root.error.kind !== 'nothing-there') tell(root.error);
        }
      }
    },
    size({ cell, distanceM }) {
      const halfM = cell.widthPc * parsecM / 2;
      return { radiusM: Math.sqrt(3) * halfM, distanceM, errorM: halfM };
    },
    children: () => ['interstellar/cells'],
    flat({ home, part, cell }, _, out) {
      const { lo, edge } = home.galaxy.stars!.tree.tree.box(cell.node);
      home.light.cells.push({ ...cell, least: lo, edge, frame: out.space(part) });
    },
  };
}
