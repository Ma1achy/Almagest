import type { CameraState } from '../core/camera';
import { convert, PC_PER_KM, type Vec3 } from '../core/frames';
import { cameraIn } from '../core/view-axes';
import type { TreeCell } from '../universe/octree';
import type { BareAnswer, BareRequest } from './bare-choice';
import type { FlatScene } from './flat-scene';
import { FlatStars, type FlatFirstStars } from './flat-stars';
import { MARKS_PER_PX2, type OpenGalaxy } from './level-galaxies';
import { treePicture } from './volume/scene-look';
import { treeBudget } from './volume/tree-budget';
import type { Cell, WorldLevel } from './world-level';

/** Most marks of stars that stand for whole galaxies in a picture; over it each shows fewer alike. */
const MOST_MARKS = 60_000;

/** A galaxy that may open to its stars. `heart`: draws its mark where nobody else does, which stays as the middle of its stars. */
export interface StarHome extends Cell { galaxy: OpenGalaxy; radiusM: number; distanceM: number; camera: CameraState; heart?(out: FlatScene): void }

/** What the last cut gave of one galaxy. */
interface OneGalaxy { galaxy: OpenGalaxy; stars: FlatStars | FlatFirstStars; home: StarHome; radiusPx: number; eye: Vec3; camera: CameraState; stats?: BareAnswer['stars']; tree?: BareAnswer['tree']; marks: number }
/** The open galaxies of a picture. The one that fills most of it comes first once all are asked. */
export class StarSelection {
  open: OneGalaxy[] = [];
  marks = 0;
  private perPx2?: number;
  /** Marks for each square pixel that all of them together leave room for. */
  get each() {
    if (this.perPx2 !== undefined) return this.perPx2;
    let each = MARKS_PER_PX2;
    const all = () => this.open.reduce((sum, { radiusPx, stars }) => sum + Math.min(stars.catalogue, each * radiusPx ** 2), 0);
    while (all() > MOST_MARKS) each /= 1.25;
    return this.perPx2 = each;
  }
  get visited() { return this.open.reduce((sum, { stars }) => sum + (stars instanceof FlatStars ? stars.visited : 0), 0); }
  /** The one that is widest on the picture: the tools show its tree. */
  get widest(): OneGalaxy | undefined { return this.open.reduce<OneGalaxy | undefined>((a, b) => !a || b.radiusPx > a.radiusPx ? b : a, undefined); }
}

type StarCell = Cell & { of: OneGalaxy } & ({ part: 'all' } | { part: 'cell'; cell: TreeCell; start: number; end: number });

/** The stars of every open galaxy: as many of those that every eye sees as its size on the picture asks for, then the near ones by cell of its tree. */
export function stars({ debug }: Pick<BareRequest, 'debug'>, selected: StarSelection, cells: boolean): WorldLevel<StarCell, StarHome> {
  return {
    steady: true,
    *here(home, eye) {
      const { galaxy } = home, field = (galaxy.stars ?? galaxy.first)!, camera = cameraIn(home.camera, eye.frames, galaxy.frame), channel = debug.octreeChannel;
      const one: OneGalaxy = { galaxy, stars: field, home, camera, radiusPx: home.radiusM * eye.focalPx / Math.max(home.distanceM, 1), eye: convert(eye.at, galaxy.frame).offset, marks: 0 };
      selected.open.push(one);
      yield { address: galaxy.address + '/stars', of: one, part: 'all' };
      // Until all of its own are there nothing nearer is asked for.
      if (!(field instanceof FlatStars) || MARKS_PER_PX2 * one.radiusPx ** 2 < field.catalogue) return;
      one.stats = field.select(camera, debug.showOctree && (channel === 'whole' || channel === 'stars'));
      if (cells || debug.showOctree) one.tree = { ...treePicture(channel, field.tree, field.stars, treeBudget(field.room, false, 0)), rootLevel: field.tree.tree.roots[0]?.level ?? 0 };
      let start = 0;
      for (const { end, cell } of field.stars.spans) {
        if (end > start) yield { address: [galaxy.address, cell.level, ...cell.lo.map(x => x / cell.edge)].join('/'), of: one, part: 'cell', cell, start, end };
        start = end;
      }
    },
    size(item) {
      const { of: { galaxy, home, eye } } = item, unitM = galaxy.frame.unitPc * 1000 / PC_PER_KM;
      if (item.part === 'all') return { distanceM: home.distanceM, radiusM: home.radiusM, errorM: 0 };
      const { lo, edge } = item.cell;
      return { distanceM: unitM * Math.hypot(...lo.map((x, i) => x + edge / 2 - eye[i]!)), radiusM: unitM * Math.sqrt(3) * edge / 2, errorM: 0 };
    },
    children: () => [],
    flat(item, _, out) {
      const { of } = item, { galaxy, stars, home } = of, first = out.marks.count;
      if (item.part === 'cell') galaxy.stars!.drawCell(out, out.space(galaxy.frame), item.start, item.end);
      else {
        home.heart?.(out);
        const most = Math.floor(selected.each * of.radiusPx ** 2);
        stars.drawCatalogue(out, out.space(galaxy.frame), most);
        if (most > stars.catalogue && stars instanceof FlatStars) stars.drawField(out, out.space(galaxy.frame), of.camera, most - stars.catalogue);
      }
      of.marks += out.marks.count - first;
      selected.marks += out.marks.count - first;
    },
  };
}
