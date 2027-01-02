import { projectPoint3DToScreen, type CameraState } from '../../engine/render/camera/flight/state';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { Seconds } from '../../core/units';
import { smoothstep01 } from '../../core/math/smooth';
import { faded } from '../../engine/render/debug-picture/cells';
import type { FlatScene } from '../../engine/render/debug-picture/scene';
import { systemMarkPx } from '../../engine/render/level/system';
import { ARRIVES_S, passes, type Passing } from '../../engine/run/level/passing';

// source: engine/render/glyphs/dots.ts, seven rows of capitals and two for tails. flight-label.ts writes two pixels per dot.
const DOT_PX = 2, HEIGHT_PX = 9 * DOT_PX;
// source: ESTIMATE, a name stays at its side until it runs this far into another or over the edge of the picture
const STAYS_PX = 3 * DOT_PX;
// source: ESTIMATE, a name is gone when the middle of its body comes to the edge of the picture
const EDGE_PX = 2 * HEIGHT_PX;
// source: OURS, a name goes from its side in half an arrival and comes at the other in the other half
const EASES_S: Seconds = ARRIVES_S / 2;
const SIDES = 8, NOWHERE = -1;

interface Box { left: number; top: number; right: number; bottom: number }
interface Name {
  id: string; atM: Vec3; text: string; colour: number; share: number; xPx: number; yPx: number; radiusPx: number; depthM: number;
}
interface Stand { side: number; share: number }

function offsetAt(side: number, gap: number, width: number): readonly [dx: number, dy: number] {
  const right = gap, left = -gap - width, beside = -HEIGHT_PX / 2, above = -gap - HEIGHT_PX, below = gap;
  switch (side) {
    case 0: return [right, beside];
    case 1: return [left, beside];
    case 2: return [-width / 2, above];
    case 3: return [-width / 2, below];
    case 4: return [right, above];
    case 5: return [left, above];
    case 6: return [right, below];
    default: return [left, below];
  }
}

const meets = (a: Box, b: Box, byPx: number) => a.left + byPx < b.right && a.right - byPx > b.left && a.top + byPx < b.bottom && a.bottom - byPx > b.top;

export class SystemNames {
  private readonly occupied: Box[] = [];
  private readonly names: Name[] = [];
  private stands = new Map<string, Stand>();
  private drawnS?: Seconds;
  eases = false;

  begin() {
    this.occupied.length = 0;
    this.names.length = 0;
  }

  add(camera: CameraState, focalPx: number, id: string, atM: Vec3, radiusM: number, text: string, colour: number, share: number, orbitM?: number) {
    const point = projectPoint3DToScreen(camera, ...atM);
    if (!point) return;
    const [xPx, yPx, depthM] = point;
    if (depthM <= radiusM || xPx < 0 || xPx > camera.width || yPx < 0 || yPx > camera.height) return;
    // source: project the sphere's tangent cone. Off axis the ellipse centre shifts away from the optical axis.
    const slope = radiusM / Math.sqrt(depthM * depthM - radiusM * radiusM);
    const offPx = Math.max(Math.abs(xPx - camera.width / 2), Math.abs(yPx - camera.height / 2));
    const radiusPx = slope * (Math.hypot(focalPx, offPx, offPx * slope) + offPx * slope);
    const half = Math.max(systemMarkPx / 2, radiusPx);
    this.occupied.push({ left: xPx - half, top: yPx - half, right: xPx + half, bottom: yPx + half });
    share *= smoothstep01(0, EDGE_PX, Math.min(xPx, camera.width - xPx, yPx, camera.height - yPx));
    if (orbitM !== undefined) share *= smoothstep01(HEIGHT_PX, 2 * HEIGHT_PX, 2 * orbitM * focalPx / depthM);
    if (!(faded(colour, share) >>> 24)) return;
    this.names.push({ id, atM, text, colour, share, xPx, yPx, depthM, radiusPx });
  }

  draw(out: FlatScene, frame: number, camera: CameraState, earlier: readonly SystemNames[], passing?: Passing) {
    this.names.sort((a, b) => b.radiusPx - a.radiusPx || a.depthM - b.depthM);
    const beforeS = this.drawnS, goes = (share: number, to: number) => passes(passing, share, to, beforeS, EASES_S);
    const before = this.stands, stands = new Map<string, Stand>(), held = new Map<string, Box>();
    this.drawnS = passing?.nowS;
    this.eases = false;
    const placed = this.names.map(name => {
      const width = out.textWidth(name.text, DOT_PX), gap = Math.ceil(Math.max(systemMarkPx / 2, name.radiusPx)) + 2 * DOT_PX;
      const box = (side: number): Box => {
        const [dx, dy] = offsetAt(side, gap, width), left = name.xPx + dx, top = name.yPx + dy;
        return { left, top, right: left + width, bottom: top + HEIGHT_PX };
      };
      const stand = before.get(name.id) ?? { side: NOWHERE, share: 0 };
      if (stand.side !== NOWHERE) held.set(name.id, box(stand.side));
      return { name, width, gap, box, stand };
    });
    for (const { name, width, gap, box, stand } of placed) {
      held.delete(name.id);
      const open = (at: Box, byPx: number) => at.left >= -byPx && at.top >= -byPx && at.right <= camera.width + byPx && at.bottom <= camera.height + byPx
        && !this.occupied.some(b => meets(at, b, byPx)) && !earlier.some(names => names.occupied.some(b => meets(at, b, byPx)));
      let wanted = NOWHERE;
      if (stand.side !== NOWHERE && open(box(stand.side), STAYS_PX)) wanted = stand.side;
      for (const polite of [true, false]) for (let side = 0; side < SIDES && wanted === NOWHERE; side++) {
        const at = box(side);
        if (open(at, 0) && !(polite && [...held.values()].some(b => meets(at, b, 0)))) wanted = side;
      }
      let { side, share } = stand;
      if (side === wanted) share = wanted === NOWHERE ? 0 : goes(share, 1);
      else {
        share = goes(share, 0);
        if (!share) { side = wanted; share = wanted === NOWHERE ? 0 : goes(0, 1); }
      }
      if (wanted !== NOWHERE && share < 1 || side !== wanted) this.eases = true;
      for (const taken of new Set([side, wanted])) if (taken !== NOWHERE) {
        const { left, top, right, bottom } = box(taken);
        this.occupied.push({ left: left - DOT_PX, top: top - DOT_PX, right: right + DOT_PX, bottom: bottom + DOT_PX });
      }
      stands.set(name.id, { side, share });
      const ink = side === NOWHERE ? 0 : faded(name.colour, name.share * share);
      if (ink >>> 24) out.text(frame, name.atM, name.text, ink, ...offsetAt(side, gap, width), DOT_PX);
    }
    this.stands = stands;
  }
}
