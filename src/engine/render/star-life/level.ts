import type { OctreeChannel } from '../../../core/plugs/views';
import { broken } from '../../../core/result';
import type { CameraState } from '../camera/flight/state';
import { convert, PC_PER_KM, type Vec3 } from '../../../core/physics/frames/coordinates';
import { cameraIn } from '../camera/flight/view-axes';
import { pictureMode } from '../picture/mode';
import type { TreeCell } from '../../../universe/web/octree';
import type { BareAnswer, BareRequest } from '../frame/choice';
import { FlatStars, type FlatFirstStars } from '../debug-picture/points/stars';
import { marksFor, type GalaxyDot, type OpenGalaxy } from '../level/galaxies';
import { treePicture } from '../volume/scene/look';
import { treeBudget } from '../volume/tree/budget';
import type { Cell, WorldLevel } from '../level/world';

const MARKS_PER_PX2 = 0.1;
const MOST_MARKS = 60_000;

function markDensity(open: readonly OneGalaxy[]) {
  const areas = open.map(({ radiusPx, stars }) => ({ areaPx2: marksFor(radiusPx, 1),
    capacity: stars instanceof FlatStars ? stars.markCapacity : stars.catalogue }));
  const wanted = areas.reduce((sum, { areaPx2, capacity }) => sum + Math.min(areaPx2 * MARKS_PER_PX2, capacity), 0);
  if (wanted <= MOST_MARKS) return MARKS_PER_PX2;

  const shares = areas.filter(({ areaPx2 }) => areaPx2 > 0)
    .sort((a, b) => a.capacity / a.areaPx2 - b.capacity / b.areaPx2);
  let remainingPx2 = 0;
  const areaFrom = new Float64Array(shares.length);
  for (let i = shares.length - 1; i >= 0; i--) areaFrom[i] = remainingPx2 += shares[i]!.areaPx2;
  let remaining = MOST_MARKS;
  for (const [i, { areaPx2, capacity }] of shares.entries()) {
    const density = remaining / areaFrom[i]!;
    if (density * areaPx2 <= capacity) return density;
    remaining -= capacity;
  }
  return broken('The requested star marks exceeded the budget without any uncapped galaxy');
}

export interface StarHome extends Cell { galaxy: OpenGalaxy; radiusM: number; distanceM: number; camera: CameraState; dot?: GalaxyDot }

interface OneGalaxy { galaxy: OpenGalaxy; stars: FlatStars | FlatFirstStars; home: StarHome; radiusPx: number; eye: Vec3; camera: CameraState; stats?: BareAnswer['stars']; tree?: BareAnswer['tree']; marks: number }
export class StarSelection {
  open: OneGalaxy[] = [];
  marks = 0;
  private perPx2?: number;
  get each() {
    return this.perPx2 ??= markDensity(this.open);
  }
  tree(channel: OctreeChannel) {
    const stars = this.widest?.stars;
    if (stars instanceof FlatStars) return treePicture(channel, stars.tree, stars.stars, treeBudget(stars.room, false, 0));
  }
  get visited() { return this.open.reduce((sum, { stars }) => sum + (stars instanceof FlatStars ? stars.visited : 0), 0); }
  get widest(): OneGalaxy | undefined { return this.open.reduce<OneGalaxy | undefined>((a, b) => !a || b.radiusPx > a.radiusPx ? b : a, undefined); }
}

type StarCell = Cell & { of: OneGalaxy } & ({ part: 'all' } | { part: 'cell'; cell: TreeCell; start: number; end: number });

export function stars({ debug }: Pick<BareRequest, 'debug'>, selected: StarSelection, cells: boolean): WorldLevel<StarCell, StarHome> {
  const lit = !!pictureMode(debug.system);
  const overlays = debug.overlays?.filter(({ marks }) => marks.channel) ?? [];
  const boxes = overlays.some(({ marks }) => marks.channel === 'whole' || marks.channel === 'stars');
  return {
    steady: true,
    *here(home, eye) {
      const { galaxy } = home, field = (galaxy.stars ?? galaxy.first)!, camera = cameraIn(home.camera, eye.frames, galaxy.frame), channel = debug.octreeChannel;
      const one: OneGalaxy = { galaxy, stars: field, home, camera, radiusPx: home.radiusM * eye.focalPx / Math.max(home.distanceM, 1), eye: convert(eye.at, galaxy.frame).offset, marks: 0 };
      selected.open.push(one);
      yield { address: galaxy.address + '/stars', of: one, part: 'all' };
      const all = marksFor(one.radiusPx, MARKS_PER_PX2) >= field.catalogue;
      if (lit && field instanceof FlatStars) field.near.select(camera);
      if (!(field instanceof FlatStars) || !all && !debug.showOctree && !overlays.length) return;
      one.stats = field.select(camera, boxes || debug.showOctree && (channel === 'whole' || channel === 'stars'));
      if (cells || debug.showOctree) one.tree = { ...treePicture(channel, field.tree, field.stars, treeBudget(field.room, false, 0)), rootLevel: field.tree.tree.roots[0]?.level ?? 0 };
      if (!all) return;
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
      const { of } = item, { galaxy, stars } = of, shown = galaxy.starsCome?.shown ?? 1, first = out.marks.count, firstLit = out.spectra.count;
      if (out.marksLayer('marks') && !selected.marks) out.marks.reserve(first + MOST_MARKS);
      if (item.part === 'cell') galaxy.stars!.drawCell(out, out.space(galaxy.frame), item.start, item.end, shown);
      else {
        const most = Math.floor(marksFor(of.radiusPx, selected.each));
        stars.drawCatalogue(out, out.space(galaxy.frame), most, of.camera, shown);
        if (lit && stars instanceof FlatStars) stars.drawNear(out, out.space(galaxy.frame));
        // source: OURS, what the picture's edge has cut off the catalogue leaves its room to the stars drawn from the laws of the galaxy
        const drawn = Math.max(out.marks.count - first, out.spectra.count - firstLit);
        if (most > stars.catalogue && stars instanceof FlatStars) stars.drawField(out, out.space(galaxy.frame), of.camera, most - drawn);
      }
      of.marks += out.marks.count - first;
      selected.marks += out.marks.count - first;
      if (shown === 1 || !galaxy.stars) return;
      galaxy.stars.again();
      return ['stars that come'];
    },
  };
}
