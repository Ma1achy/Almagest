import type { TreeCell } from '../universe/octree';
import type { BareAnswer, BareRequest } from './bare-choice';
import type { FlatStars } from './flat-stars';
import { sceneMetres } from './level-galaxy';
import { treePicture } from './volume/scene-look';
import { treeBudget } from './volume/tree-budget';
import type { Cell, WorldLevel } from './world-level';

type StarCell = Cell & ({ part: 'catalogue' | 'field' } | { cell: TreeCell; start: number; end: number });

/** What the last cut of the tree gave, kept while the view stands. */
export interface StarSelection {
  stats?: BareAnswer['stars'];
  tree?: BareAnswer['tree'];
  visited: number;
  marks: number;
}

/** The stars of the galaxy that is the scene: those that every eye sees, the near ones by cell of the one tree, and the light of the rest. */
export function stars({ camera, debug, frames, viewChanged }: BareRequest, model: () => FlatStars, selected: StarSelection,
  cells: boolean): WorldLevel<StarCell> {
  const { scene } = frames;
  selected.marks = 0;
  return {
    steady: true,
    *here(galaxy) {
      const field = model(), channel = debug.octreeChannel;
      if (viewChanged || !selected.stats) {
        selected.stats = field.select(camera, debug.showOctree && (channel === 'whole' || channel === 'stars'));
        selected.visited = field.visited;
        selected.tree = cells || debug.showOctree ? { ...treePicture(channel, field.tree, field.stars, treeBudget(field.room, false, 0)),
          rootLevel: field.tree.tree.roots[0]?.level ?? 0 } : undefined;
      }
      yield { address: galaxy.address + '/stars', part: 'catalogue' };
      let start = 0;
      for (const { end, cell } of field.stars.spans) {
        if (end > start) yield { address: [galaxy.address, cell.level, ...cell.lo.map(x => x / cell.edge)].join('/'), cell, start, end };
        start = end;
      }
      yield { address: galaxy.address + '/field', part: 'field' };
    },
    size(item, eye) {
      const { sceneOffset } = eye;
      if ('part' in item) return { distanceM: sceneMetres(eye, Math.hypot(...sceneOffset)), radiusM: sceneMetres(eye, scene.radius), errorM: 0 };
      const { lo, edge } = item.cell;
      return { distanceM: sceneMetres(eye, Math.hypot(...lo.map((x, i) => x + edge / 2 - sceneOffset[i]!))),
        radiusM: sceneMetres(eye, Math.sqrt(3) * edge / 2), errorM: 0 };
    },
    children: () => [],
    flat(item, _, out) {
      const frame = out.space(scene), field = model(), first = out.marks.count;
      if (!('part' in item)) field.drawCell(out, frame, item.start, item.end);
      else if (item.part === 'catalogue') field.drawCatalogue(out, frame);
      else field.drawField(out, frame, camera);
      selected.marks += out.marks.count - first;
    },
  };
}
