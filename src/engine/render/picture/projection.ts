import { each } from '../../../core/math/geometry/components';
import { cross, dot, len, unit, type Vector3 } from '../../../core/math/vec';
import type { FlatView } from '../debug-picture/view';
import type { Bounds, Projection } from './target';

export function sight(view: FlatView, frame: number) {
  const { stride, floats } = view.rows;
  const axis = (at: number) => each(i => floats[stride * frame + at + i]!);
  const right = axis(8), down = axis(12), back = axis(16);
  const camera = (point: Vector3): Vector3 => [dot(right, point), dot(down, point), -dot(back, point)];
  const world = (point: Vector3): Vector3 => each(i => right[i]! * point[0] + down[i]! * point[1] - back[i]! * point[2]);
  const ray = ({ width, height, focalPx }: Projection, x: number, y: number) =>
    unit(each(i => right[i]! * (x + .5 - width / 2) + down[i]! * (y + .5 - height / 2) - back[i]! * focalPx));
  return { camera, world, ray, eye: view.eye(frame) };
}

export type Sight = ReturnType<typeof sight>;

export function frameSight(view?: FlatView): (index: number) => Sight {
  const cache = new Map<number, Sight>();
  return index => {
    let found = cache.get(index);
    if (!found) {
      found = view ? sight(view, index) : {
        eye: [0, 0, 0],
        camera: point => point,
        world: point => point,
        ray: ({ width, height, focalPx }, x, y) => unit([x + 0.5 - width / 2, y + 0.5 - height / 2, focalPx]),
      };
      cache.set(index, found);
    }
    return found;
  };
}

// source: extrema of the projection of a convex box lie at its vertices when all depths are positive.
export function bounds(view: Projection, axes: Sight, least: Vector3, edge: number): Bounds {
  const { width, height, focalPx } = view;
  let left = width, top = height, right = 0, bottom = 0;
  let front = false, behind = false;
  for (let i = 0; i < 8; i++) {
    const [x, y, depth] = axes.camera(each(k => least[k]! + ((i >> k) & 1) * edge));
    if (depth <= 0) { behind = true; continue; }
    front = true;
    const u = width / 2 + focalPx * x / depth, v = height / 2 + focalPx * y / depth;
    left = Math.min(left, u);
    right = Math.max(right, u);
    top = Math.min(top, v);
    bottom = Math.max(bottom, v);
  }
  return front && behind ? { left: 0, top: 0, right: width, bottom: height } : { left, right, top, bottom };
}

// source: Kay and Kajiya (1986), intersection of the three half-open slabs.
export function boxSpan(direction: Vector3, least: Vector3, edge: number, most?: Vector3) {
  let start = 0, end = Infinity;
  for (let i = 0; i < 3; i++) {
    const low = least[i]!, high = most ? most[i]! : low + edge, component = direction[i]!;
    if (!component) {
      if (low > 0 || high <= 0) return;
    } else {
      const a = low / component, b = high / component;
      start = Math.max(start, Math.min(a, b));
      end = Math.min(end, Math.max(a, b));
    }
  }
  if (end > start) return { start, end };
}

// source: perpendicular distance to the line and the Pythagorean theorem.
export function sphere(direction: Vector3, centre: Vector3, radius: number) {
  const side = len(cross(centre, direction));
  if (side >= radius) return;
  const half = Math.sqrt((radius - side) * (radius + side)), along = dot(centre, direction);
  if (along + half > 0) return { start: Math.max(0, along - half), end: along + half };
}
