import { broken } from '../../../core/result';
import type { SurfaceError } from '../../../makers/shared/records/things';
import type { Faces } from '../../run/things/solid';
import type { Vector3 } from '../solid/geometry/vec';
import { distance } from '../../../makers/land/terrain/relief/shape';
import { distanceTo } from './partition';

/** `share`: how much of its place each pair of triangles covers. */
export interface Surface extends Faces { light?: Float32Array; mark?: Float32Array; share?: number }
// source: crowds/cover.wgsl, a part shows at a place where its own lot there lies under its share
export const coverLot = (part: number, place: number): number => { let h = Math.imul(part + 1, 374761393) ^ Math.imul(place + 7, 668265263); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
export const identical: SurfaceError = { omittedM: 0, forwardM: 0, reverseM: 0, lengthM: 0, rmsM: 0, projectedM: 0, appearanceM: 0, light: 0, coverage: 0 };

export function measuredM(e: SurfaceError, distributed = false) {
  return Math.max(distributed ? e.projectedM : e.lengthM, e.appearanceM);
}

export function bounds(surfaces: readonly Surface[]) {
  const lo: Vector3 = [Infinity, Infinity, Infinity], hi: Vector3 = [-Infinity, -Infinity, -Infinity];
  for (const { p, f } of surfaces) for (const v of f) for (let k = 0; k < 3; k++) {
    const x = p[3 * v + k]!;
    if (x < lo[k]!) lo[k] = x;
    if (x > hi[k]!) hi[k] = x;
  }
  const centreM = lo.map((x, i) => (x + hi[i]!) / 2) as Vector3;
  const widthM = Math.max(...hi.map((x, i) => x - lo[i]!));
  return { centreM, widthM };
}

export function projection(side: number, centreM: Vector3, widthM: number, axis: number, capture: boolean | 'faces' | 'kinds' = false) {
  const visible = capture === true ? new Float32Array(9 * side * side) : undefined, facing = capture === 'kinds' ? new Float32Array(side * side) : undefined, marked = facing && new Float32Array(side * side), faces = capture && !facing ? new Int32Array(side * side).fill(-1) : undefined;
  const depth = new Float32Array(side * side).fill(-Infinity), light = new Float32Array(side * side);
  const x = (axis + 1) % 3, y = (axis + 2) % 3, scale = side / widthM;
  const ox = side / 2 - centreM[x]! * scale, oy = side / 2 - centreM[y]! * scale;
  function draw({ p, f, light: sky, mark, share = 1 }: Surface, contributions?: Float64Array) {
    const weights = contributions && new Float32Array(depth.length * 3);
    const triangles = contributions && new Uint32Array(depth.length);
    for (let t = 0; t < f.length; t += 3) {
      const a = 3 * f[t]!, b = 3 * f[t + 1]!, c = 3 * f[t + 2]!;
      const ax = ox + p[a + x]! * scale, ay = oy + p[a + y]! * scale;
      const bx = ox + p[b + x]! * scale, by = oy + p[b + y]! * scale;
      const cx = ox + p[c + x]! * scale, cy = oy + p[c + y]! * scale;
      const ux = bx - ax, uy = by - ay, vx = cx - ax, vy = cy - ay, det = ux * vy - uy * vx;
      if (!det) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - .5)), x1 = Math.min(side - 1, Math.max(ax, bx, cx) - .5);
      const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - .5)), y1 = Math.min(side - 1, Math.max(ay, by, cy) - .5);
      if (x0 > x1 || y0 > y1) continue;
      const z = p[a + axis]!, uz = p[b + axis]! - z, vz = p[c + axis]! - z;
      // source: Lambert cosine law, unit irradiance from the viewing direction.
      const nx = (uy * vz - uz * vy) * scale, ny = (uz * vx - ux * vz) * scale;
      const cosine = Math.abs(det) / Math.sqrt(nx * nx + ny * ny + det * det);
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
        const u = ((i + .5 - ax) * vy - (j + .5 - ay) * vx) / det;
        const v = ((j + .5 - ay) * ux - (i + .5 - ax) * uy) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const d = z + u * uz + v * vz, at = j * side + i;
        if (d <= depth[at]! || share < 1 && coverLot(t / 3 >> 1, at) >= share) continue;
        depth[at] = d;
        if (faces) faces[at] = t / 3;
        if (weights && triangles) {
          triangles[at] = t;
          weights[3 * at] = cosine * (1 - u - v);
          weights[3 * at + 1] = cosine * u;
          weights[3 * at + 2] = cosine * v;
        }
        if (visible) for (let k = 0; k < 3; k++) {
          visible[at * 9 + k] = p[a + k]!;
          visible[at * 9 + k + 3] = p[b + k]!;
          visible[at * 9 + k + 6] = p[c + k]!;
        }
        if (facing) { facing[at] = cosine; marked![at] = mark ? mark[a / 3]! * (1 - u - v) + mark[b / 3]! * u + mark[c / 3]! * v : 0; }
        light[at] = cosine * (sky ? sky[a / 3]! * (1 - u - v) + sky[b / 3]! * u + sky[c / 3]! * v : 1);
      }
    }
    if (contributions && weights && triangles) {
      for (let i = 0; i < depth.length; i++) if (depth[i]! > -Infinity) {
        for (let k = 0; k < 3; k++) contributions[f[triangles[i]! + k]!]! += weights[3 * i + k]!;
      }
    }
  }
  function sum() {
    let area = 0, flux = 0;
    for (let i = 0; i < depth.length; i++) if (depth[i]! > -Infinity) { area++; flux += light[i]!; }
    return { area, flux, depth };
  }
  function clear() { depth.fill(-Infinity); light.fill(0); faces?.fill(-1); visible?.fill(0); }
  return { draw, sum, clear, depth, light, visible, faces, facing, marked };
}

// source: Nyquist and Shannon, a part shows where two pixels lie across it
// source: MEASURED on five small plants (1 January 2027): 96 pixels told 3 to 7 mm where 1536 told 0.1 to 0.7, and 384 and 768 come within 0.6 and 0.3 mm of those
const LEAST_PX = 96, MOST_PX = 512;
export const sideFor = (widthM: number, partM: number): number => Math.min(MOST_PX, Math.max(LEAST_PX, Math.ceil(2 * widthM / partM)));

export const appearance = (a: Surface, b: Surface, partM = Infinity) => appearanceAcross(a, b, sideFor(bounds([a, b]).widthM, partM));
export function appearanceAcross(a: Surface, b: Surface, side: number) {
  const { centreM, widthM } = bounds([a, b]);
  return compareViews([0, 1, 2].map(axis => {
    const see = (mesh: Surface) => {
      const image = projection(side, centreM, widthM, axis);
      image.draw(mesh);
      return image.sum();
    };
    return [see(a), see(b)] as const;
  }), widthM / side);
}

type View = ReturnType<ReturnType<typeof projection>['sum']>;

function displacementM(views: readonly (readonly [View, View])[], from: 0 | 1, pixelM: number) {
  let total = 0, sum = 0;
  for (const pair of views) {
    const a = pair[from], b = pair[from === 0 ? 1 : 0];
    if (!a.area) continue;
    const side = Math.sqrt(a.depth.length);
    total += a.area;
    if (!b.area) {
      sum += a.area * side ** 2;
      continue;
    }
    const gaps = distance(i => b.depth[i]! > -Infinity, side, side, 1, 1);
    for (let i = 0; i < gaps.length; i++) if (a.depth[i]! > -Infinity) sum += gaps[i]! ** 2;
  }
  return total ? pixelM * Math.sqrt(sum / total) : 0;
}

export function compareViews(views: readonly (readonly [View, View])[], pixelM: number) {
  let area = 0, flux = 0, areaChange = 0, fluxChange = 0;
  for (const [full, other] of views) {
    area += full.area; flux += full.flux;
    areaChange += Math.abs(full.area - other.area);
    fluxChange += Math.abs(full.flux - other.flux);
  }
  const share = (change: number, total: number) => total ? change / total : Number(change > 0);
  // source: root mean square change of equivalent disc radius for projected area and Lambert flux.
  const gapM = (field: 'area' | 'flux') => pixelM * Math.sqrt(views.reduce((sum, [a, b]) =>
    sum + (Math.sqrt(a[field]) - Math.sqrt(b[field])) ** 2, 0) / (Math.PI * views.length));
  const projectedM = Math.max(displacementM(views, 0, pixelM), displacementM(views, 1, pixelM));
  return { light: share(fluxChange, flux), coverage: share(areaChange, area), appearanceM: Math.max(gapM('flux'), gapM('area')), projectedM };
}

function directed({ p, f }: Surface, target: Surface, samples: number) {
  if (!f.length) return { far: 0, rms: 0 };
  if (!target.f.length) return { far: Infinity, rms: Infinity };
  const distance = distanceTo(target), point: Vector3 = [0, 0, 0];
  let far = 0, sum = 0, total = 0;
  const count = Math.min(samples, f.length / 3);
  if (count * 3 < f.length) {
    const tested = new Uint8Array(p.length / 3);
    for (const v of f) {
      if (tested[v]) continue;
      tested[v] = 1;
      point[0] = p[3 * v]!; point[1] = p[3 * v + 1]!; point[2] = p[3 * v + 2]!;
      far = Math.max(far, distance(point));
    }
  }
  const divisions = Math.max(2, Math.floor(Math.sqrt(samples / count)));
  for (let i = 0; i < count; i++) {
    const t = 3 * Math.floor((i + .5) * (f.length / 3) / count);
    const a = 3 * f[t]!, b = 3 * f[t + 1]!, c = 3 * f[t + 2]!;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
    const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const area = Math.sqrt((uy * vz - uz * vy) ** 2 + (uz * vx - ux * vz) ** 2 + (ux * vy - uy * vx) ** 2);
    if (!area) continue;
    function probe(u: number, v: number) {
      point[0] = p[a]! + ux * u + vx * v;
      point[1] = p[a + 1]! + uy * u + vy * v;
      point[2] = p[a + 2]! + uz * u + vz * v;
      const d = distance(point);
      far = Math.max(far, d); sum += area * d * d; total += area;
    }
    for (let j = 0; j <= divisions; j++) for (let k = 0; k <= divisions - j; k++) probe(j / divisions, k / divisions);
    if (divisions % 3) probe(1 / 3, 1 / 3);
  }
  return { far, rms: total ? Math.sqrt(sum / total) : 0 };
}

export function measure(near: Surface, other: Surface, samples = 2048, views?: ReturnType<typeof compareViews>): SurfaceError {
  if (!Number.isInteger(samples) || samples < 1) broken('Sample at least one triangle on each surface', RangeError);
  if (near === other || !near.f.length && !other.f.length) return identical;
  const a = directed(near, other, samples), b = directed(other, near, samples);
  return { omittedM: 0, forwardM: a.far, reverseM: b.far, lengthM: Math.max(a.far, b.far), rmsM: Math.max(a.rms, b.rms), ...views ?? appearance(near, other) };
}

export function worst(errors: SurfaceError[]): SurfaceError {
  const result = { ...identical };
  for (const e of errors) for (const k of Object.keys(result) as (keyof SurfaceError)[]) result[k] = Math.max(result[k], e[k]);
  return result;
}

export function omissionM(base: Surface, extra: Surface): number {
  const p = new Float32Array(base.p.length + extra.p.length), f = new Uint32Array(base.f.length + extra.f.length);
  p.set(base.p); p.set(extra.p, base.p.length);
  f.set(base.f);
  for (let i = 0; i < extra.f.length; i++) f[i + base.f.length] = extra.f[i]! + base.p.length / 3;
  return Math.max(directed(extra, base, 2048).far, appearance({ p, f }, base).appearanceM);
}
