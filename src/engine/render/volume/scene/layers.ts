import { convert, type Vec3 } from '../../../../core/physics/frames/coordinates';
import type { GasLevels } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import type { AnswerFault } from '../../../../universe/address/faces';
import { cameraIn } from '../../camera/flight/view-axes';
import { cellColour, flatBox } from '../../debug-picture/cells';
import type { FlatScene } from '../../debug-picture/scene';
import type { Eye } from '../../level/world';
import type { StarHome } from '../../star-life/level';
import { volumeLevels, type VolumeCell } from '../gas/levels';

export function layers(home: StarHome, eye: Eye, out: FlatScene, field: GasLevels, drawn: Map<string, object>, tell: (fault: AnswerFault) => void) {
  const { frame, stars } = home.galaxy;
  if (!stars) {
    tell({ kind: 'part-not-in-yet', what: 'Volume cells for ' + home.address });
    return;
  }
  const flat = stars.tree, tree = flat.tree;
  flat.select(cameraIn(home.camera, eye.frames, frame), 2 / eye.focalPx);
  const cells: VolumeCell[] = [];
  const previous = out.by;
  out.by = home.address;
  for (const [system, part] of flat.frames.entries()) {
    const point = convert(eye.at, part).offset, space = out.space(part);
    const contains = (node: number) => {
      const { lo, edge } = tree.box(node);
      return point.every((x, axis) => lo[axis]! <= x && x < lo[axis]! + edge);
    };
    const levels = volumeLevels(tree, part, frame, field);
    const { first, dims } = tree.roots[system]!;
    for (let index = 0; index < dims[0] * dims[1] * dims[2]; index++) {
      const node = first + index;
      if (!contains(node)) continue;
      const root = levels.read(node);
      if (!root.ok) { tell(root.error); break; }
      let cell: VolumeCell | undefined = root.value;
      while (cell) {
        cells.push(cell);
        const { lo, edge } = tree.box(cell.node);
        flatBox(out, space, lo, lo.map(x => x + edge) as Vec3, cellColour(cell.level));
        const finer = levels.children(cell);
        if (!finer.ok) { tell(finer.error); break; }
        cell = finer.value.find(candidate => contains(candidate.node));
      }
      break;
    }
  }
  drawn.set(home.address, { cells, finest: cells.reduce<VolumeCell | undefined>((a, b) => !a || b.widthPc < a.widthPc ? b : a, undefined) });
  out.by = previous;
}
