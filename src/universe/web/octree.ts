import * as det from '../../core/math/det';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { encodeCellKey53, vtCellIndex, vtCellSize, VT_INTERIOR } from './lattice';

export interface TreeCell { level: number; lo: Vec3; edge: number; owner: number; missing: boolean }
export interface TreeEye { eye: Vec3; pix: number; cone?: { dir: Vec3; cos: number } }
export interface RootRun { first: number; dims: Vec3; lo: Vec3; level: number }
export interface BrickBranch {
  root: RootRun;
  eyes: readonly TreeEye[];
  finest(node: number, level: number): number;
  split(node: number): number;
}

export interface CellWindow {
  level: number;
  lo: Vec3;
  side: number;
  take(x: number, y: number, z: number, owner: number): void;
}

export interface CellView<W extends CellWindow = CellWindow> {
  windows: readonly W[];
  eye: Vec3;
  focalPx: number;
}

export type FrameWalk = (view: CellView) => void;

function reads(eyes: readonly TreeEye[], x: number, y: number, z: number, edge: number) {
  const voxel = edge / (2 * VT_INTERIOR);
  for (const { eye, cone, pix } of eyes) {
    const dx = x * edge - eye[0], dy = y * edge - eye[1], dz = z * edge - eye[2];
    const a = Math.max(dx, 0, -dx - edge), b = Math.max(dy, 0, -dy - edge), c = Math.max(dz, 0, -dz - edge);
    if (!(voxel >= pix * Math.sqrt(a*a + b*b + c*c))) continue;
    if (cone) {
      const u = x * edge + edge / 2 - eye[0], v = y * edge + edge / 2 - eye[1], w = z * edge + edge / 2 - eye[2];
      const d = det.hypot(u, v, w), r = edge * Math.sqrt(3) / 2;
      if (d > r) {
        const cos = (u * cone.dir[0] + v * cone.dir[1] + w * cone.dir[2]) / d;
        if (det.acos(Math.min(1, Math.max(-1, cos))) - det.asin(r / d) > det.acos(cone.cos)) continue;
      }
    }
    return true;
  }
  return false;
}

function inside(root: RootRun, x: number, y: number, z: number) {
  const [a, b, c] = root.lo;
  return x >= a && x < a + root.dims[0] && y >= b && y < b + root.dims[1] && z >= c && z < c + root.dims[2];
}

function outside(root: RootRun | undefined, w: CellWindow) {
  const step = root ? det.two(w.level - root.level) : 1;
  const [a, b, c] = w.lo, end = w.side - 1;
  if (root && step >= 1 && inside(root, a / step, b / step, c / step) &&
    inside(root, (a + end) / step, (b + end) / step, (c + end) / step)) return;
  for (let k = 0; k < w.side; k++) for (let j = 0; j < w.side; j++) for (let i = 0; i < w.side; i++) {
    const x = a + i, y = b + j, z = c + k;
    if (!root || step < 1 || !inside(root, x / step, y / step, z / step)) w.take(x, y, z, -1);
  }
}

function descend(w: CellWindow, step: number, x: number, y: number, z: number, owner: number) {
  const a = w.lo[0], dx = x * step - a;
  if (dx >= w.side || dx <= -step) return;
  const b = w.lo[1], dy = y * step - b;
  if (dy >= w.side || dy <= -step) return;
  const c = w.lo[2], dz = z * step - c;
  if (dz >= w.side || dz <= -step) return;
  const right = Math.min(w.side, dx + step), back = Math.min(w.side, dy + step), top = Math.min(w.side, dz + step);
  for (let k = Math.max(0, dz); k < top; k++) for (let j = Math.max(0, dy); j < back; j++)
    for (let i = Math.max(0, dx); i < right; i++) w.take(a + i, b + j, c + k, owner);
}

export function walkOctree(view?: CellView, branches: readonly BrickBranch[] = [], world = 0) {
  if (view) for (const w of view.windows) outside(branches[world]?.root, w);
  for (let i = 0; i < branches.length; i++) walkBranch(branches[i]!, i === world ? view?.windows : undefined);
}

function walkBranch(branch: BrickBranch, windows?: readonly CellWindow[]) {
  const { root, eyes } = branch;
  const { dims, lo } = root;
  const queue: number[] = [];
  let level = root.level, start = 0, stop = 0;
  for (;;) {
    const edge = vtCellSize(level);
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    let sameLevel = false;
    const steps = windows?.map(w => {
      const step = det.two(w.level - level);
      if (step === 1) sameLevel = true;
      x0 = Math.min(x0, Math.floor(w.lo[0] / step));
      y0 = Math.min(y0, Math.floor(w.lo[1] / step));
      z0 = Math.min(z0, Math.floor(w.lo[2] / step));
      x1 = Math.max(x1, Math.ceil((w.lo[0] + w.side) / step));
      y1 = Math.max(y1, Math.ceil((w.lo[1] + w.side) / step));
      z1 = Math.max(z1, Math.ceil((w.lo[2] + w.side) / step));
      return step;
    });
    const visit = (n: number, x: number, y: number, z: number) => {
      const finest = branch.finest(n, level);
      const child = level < finest && reads(eyes, x, y, z, edge) ? branch.split(n) : 0;
      if (child) queue.push(child, 2*x, 2*y, 2*z);
      if (!windows || (child && !sameLevel) || x < x0 || x >= x1 || y < y0 || y >= y1 || z < z0 || z >= z1) return;
      for (let i = 0; i < windows.length; i++) {
        const step = steps![i]!;
        if (step === 1 || (!child && step > 1)) descend(windows[i]!, step, x, y, z, n);
      }
    };
    if (level === root.level) {
      let n = root.first;
      for (let z = 0; z < dims[2]; z++) for (let y = 0; y < dims[1]; y++) for (let x = 0; x < dims[0]; x++)
        visit(n++, lo[0] + x, lo[1] + y, lo[2] + z);
    } else {
      for (; start < stop; start += 4) {
        const first = queue[start]!, x = queue[start+1]!, y = queue[start+2]!, z = queue[start+3]!;
        for (let i = 0; i < 8; i++) visit(first + i, x + (i & 1), y + ((i >> 1) & 1), z + (i >> 2));
      }
    }
    if (stop === queue.length) break;
    stop = queue.length;
    level++;
  }
}

export interface Neighbourhood extends CellWindow { owners: Int32Array }

const distanceOrder = Array.from({ length: 125 }, (_, index) => {
  const x = index % 5, y = Math.floor(index / 5) % 5, z = Math.floor(index / 25);
  return { index, x, y, z, distance: det.whole(x-2, 2) + det.whole(y-2, 2) + det.whole(z-2, 2) };
}).sort((a, b) => a.distance - b.distance);

export function twoRings(level: number, fx: number, fy: number, fz: number,
  accept: (x: number, y: number, z: number) => boolean): Neighbourhood {
  const lo: Vec3 = [vtCellIndex(fx, level) - 2, vtCellIndex(fy, level) - 2, vtCellIndex(fz, level) - 2];
  const owners = new Int32Array(distanceOrder.length);
  return { level, lo, side: 5, owners, take(x, y, z, owner) {
    if (accept(x, y, z)) owners[x-lo[0] + 5*(y-lo[1] + 5*(z-lo[2]))] = owner + 2;
  } };
}

export function visitCells<W extends Neighbourhood>(view: CellView<W>,
  emit: (w: W, x: number, y: number, z: number, key53: number, owner: number) => boolean,
  walk: FrameWalk = walkOctree) {
  walk(view);
  for (const w of view.windows) {
    for (const d of distanceOrder) {
      const owner = w.owners[d.index]!;
      if (!owner) continue;
      const x = w.lo[0] + d.x, y = w.lo[1] + d.y, z = w.lo[2] + d.z;
      if (!emit(w, x, y, z, encodeCellKey53(w.level, x, y, z), owner - 2)) return;
    }
  }
}
