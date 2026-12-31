import { CELLS } from '../../core/math/geometry/cube';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { patchOf, texelKm, type GroundView } from '../../kinds/land/planet/land/ground/ask';
import type { Read } from '../../kinds/land/planet/land/ground/choose';
import { SIDE } from '../../kinds/land/planet/land/ground/under';
import type { PageName } from '../../kinds/land/planet/land/page/table';

// source: bakeoff/bones/reports/terrain-research.md, a page three levels up stands for 64 pages and gives relief 8 texels wide at once
export const COARSE_FIRST = 3;
// source: OURS, ground beside the picture is asked for below one pixel of error, after all that shows
const BESIDE_PX = .9;

// source: gridFaces, the corners of a page stand 16 of its texels apart
const CORNERS = CELLS / SIDE;
// source: ESTIMATE, the least share of its face that ground seen aslant shows, a ridge standing up in it
const ASLANT = .05;

export interface GroundWish { name: PageName; slot: number; errorPx: number; relief: boolean }
interface Standing { read: Read; parent?: Standing; levels: number; least: number; areaPx: number; pxPerKm: number; widthKm: number; parted: boolean; waitedPx: number }
export interface GroundHere { lowestKm: number; heightKm(read: Read): number; highKm(read: Read): number; relief(read: Read): 'own' | 'wanted' | undefined }

export function inPicture({ eye, axes: [right, down, back], focalPx, widthPx, heightPx }: GroundView, middleKm: Vec3, reachKm: number) {
  const to = middleKm.map((x, i) => x - eye[i]!), along = (axis: readonly number[]) => to[0]! * axis[0]! + to[1]! * axis[1]! + to[2]! * axis[2]!;
  const ahead = -along(back);
  // source: distance of a point from the plane through the eye and a side of the picture
  const within = (across: number, half: number) => (Math.abs(across) * focalPx - ahead * half) / Math.hypot(focalPx, half) < reachKm;
  return ahead > -reachKm && within(along(right), widthPx / 2) && within(along(down), heightPx / 2);
}

// source: a place shows over a ball while the angle to it is less than the two dips to the ball's edge, its own and the eye's
export function overHorizon(eyeKm: Vec3, middle: Vec3, reachRad: number, lowestKm: number, highKm: number) {
  const away = Math.hypot(...eyeKm), dip = (km: number) => Math.acos(Math.min(1, lowestKm / Math.max(km, lowestKm)));
  const turn = Math.acos(Math.min(1, Math.max(-1, eyeKm.reduce((sum, x, k) => sum + x * middle[k]!, 0) / away)));
  return turn - reachRad <= dip(away) + dip(highKm);
}

// source: Hoppe 1997, first what mends the most of the picture; the pixels stay true to within a half, for tiles of the web and things say theirs in the same queue
export function groundWishes(pages: readonly Read[], view: GroundView, radiusKm: number, here: GroundHere): GroundWish[] {
  const key = ({ face, level, i, j }: Omit<PageName, 'ball'>) => [face, level, i, j].join('/');
  const all = new Map<string, Standing>(), wide = texelKm(radiusKm);
  for (const read of pages) {
    const { face, level, i, j } = read.name, parent = level ? all.get(key({ face, level: level - 1, i: i >> 1, j: j >> 1 })) : undefined;
    if (parent) parent.parted = true;
    const own = wide(level), above = parent?.widthKm ?? Infinity;
    const widthKm = read.slot < 0 ? above : here.relief(read) === 'own' ? own : Math.min(above, CORNERS * own);
    all.set(key(read.name), { read, parent, levels: 0, least: Infinity, areaPx: 0, pxPerKm: 0, widthKm, parted: false, waitedPx: 0 });
  }
  const standing = [...all.values()];
  for (let n = standing.length - 1; n >= 0; n--) {
    const page = standing[n]!, { read, parent } = page, { face, level, i, j } = read.name;
    if (!page.parted) {
      const { mid, reach } = patchOf(radiusKm, face, level, i, j), atKm = radiusKm + here.heightKm(read);
      const middle = mid.map(x => x * atKm) as Vec3, to = middle.map((x, k) => x - view.eye[k]!);
      page.least = 0;
      if (overHorizon(view.eye, mid, 2 * Math.asin(Math.min(1, reach / (2 * radiusKm))), radiusKm + here.lowestKm, radiusKm + here.highKm(read)) && inPicture(view, middle, reach)) {
        const awayKm = Math.max(Math.hypot(...to), reach), facing = Math.abs(to.reduce((sum, x, k) => sum + x * mid[k]!, 0)) / awayKm;
        page.pxPerKm = view.focalPx / awayKm;
        page.areaPx = Math.min((2 * reach * page.pxPerKm) ** 2 * Math.max(ASLANT, facing), view.widthPx * view.heightPx);
      }
    }
    if (!parent || !page.areaPx) continue;
    parent.pxPerKm = (parent.pxPerKm * parent.areaPx + page.pxPerKm * page.areaPx) / (parent.areaPx + page.areaPx);
    parent.areaPx += page.areaPx;
    parent.levels = Math.max(parent.levels, page.levels + 1);
    parent.least = Math.min(parent.least, page.least + 1);
  }
  const pixels = view.widthPx * view.heightPx, asked: GroundWish[] = [];
  for (let n = standing.length - 1; n >= 0; n--) {
    const page = standing[n]!, { read: { name, slot }, parent, areaPx, levels, least, pxPerKm, widthKm } = page;
    // the corners of a page with many levels under it come first and alone, for those wait for it
    const relief = areaPx > 0 && name.level > 0 && least <= COARSE_FIRST && (slot >= 0 || levels <= COARSE_FIRST) && here.relief(page.read) === 'wanted';
    if (slot >= 0 && !relief) continue;
    const after = wide(name.level) * (relief ? 1 : CORNERS), before = Math.min(widthKm, 2 * CORNERS * wide(name.level - 1));
    const mendsPx = areaPx ? 1 + Math.max(0, before - after) * pxPerKm * (1 + Math.min(1, areaPx / pixels)) / 2 : BESIDE_PX * 2 ** -name.level;
    // nothing stands before the page above it does
    const errorPx = Math.max(mendsPx, page.waitedPx);
    if (parent && slot < 0) parent.waitedPx = Math.max(parent.waitedPx, errorPx * (1 + 1e-6));
    asked.push({ name, slot, errorPx, relief });
  }
  return asked.sort((a, b) => b.errorPx - a.errorPx);
}
