/**
 * Which way is up on a body that is no ball, and how strongly it pulls. The pull is that of its whole solid shape, of one density, less what its turning takes: summed once over the
 * faces and edges of a coarse shape (Werner and Scheeres 1997: exact for a body of flat faces) and kept at the nodes of a cube. Landing, walking, standing things, dust and maps ask here.
 * On a ball up is the way from the middle, and that very vector comes back.
 */
import { onFace, direction, faceOf } from './cube';
import { sheet, unevenOf, world, type Land } from './relief';
import { add, cross, dot, len, scale, unit } from './noise';
import type { V3 } from '../light';

const G = 6.6743e-11;
/** What is asked of a body: a sphere of the scene has it all. `spin`: seconds a turn takes; its pole is the ground's own z. */
export interface Pulls { land?: Land; radiusM: number; gravity?: number; spin?: { periodS: number } }
/** Cells along a side of a face of the shape that pulls, and of the places where the pull is kept. */
const SHAPE = 12, KEPT = 16;

export interface PullField { /** m s-2 at a place of the ground, on its own axes: the way things fall. */ at(d: V3): V3; density: number; /** The middle of its mass from the ground's middle, m. */ middle: V3 }

/** Of any shape that each way from its middle meets once. `far`: m from the middle to the ground that way. `mass`: kg. */
export function pullOf(far: (d: V3) => number, mass: number, periodS = Infinity): PullField {
  // Corners on the cube's nodes, shared by the faces that meet there.
  const names = new Map<string, number>(), points: V3[] = [], corner = (f: number, i: number, j: number) => {
    const p = onFace(f, 2 * i / SHAPE - 1, 2 * j / SHAPE - 1), key = p.map(x => Math.round(x * SHAPE)).join(); let n = names.get(key);
    if (n === undefined) { const d = unit(p); names.set(key, n = points.push(scale(d, far(d))) - 1); }
    return n;
  };
  const faces: [number, number, number][] = [];
  for (let f = 0; f < 6; f++) for (let j = 0; j < SHAPE; j++) for (let i = 0; i < SHAPE; i++) {
    const a = corner(f, i, j), b = corner(f, i + 1, j), c = corner(f, i + 1, j + 1), d = corner(f, i, j + 1);
    for (const t of (i + j) % 2 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]) {
      const [p, q, r] = t.map(n => points[n]!) as [V3, V3, V3], out = dot(cross(add(q, scale(p, -1)), add(r, scale(p, -1))), p) > 0;
      faces.push((out ? t : [t[0], t[2], t[1]]) as [number, number, number]);
    }
  }
  let six = 0, middle: V3 = [0, 0, 0];
  const normals = faces.map(([a, b, c]) => { const p = points[a]!, q = points[b]!, r = points[c]!, v = dot(p, cross(q, r)); six += v; middle = add(middle, scale(add(add(p, q), r), v / 4)); return unit(cross(add(q, scale(p, -1)), add(r, scale(p, -1)))); });
  middle = scale(middle, 1 / six); const density = 6 * mass / six;
  // Every edge belongs to two faces.
  const edges = new Map<string, { a: number; b: number; of: number[] }>();
  faces.forEach((t, f) => t.forEach((a, k) => { const b = t[(k + 1) % 3]!, key = a < b ? `${a},${b}` : `${b},${a}`, e = edges.get(key); if (e) e.of.push(f); else edges.set(key, { a, b, of: [f] }); }));
  const pairs = [...edges.values()].map(({ a, b, of }) => {
    const e = add(points[b]!, scale(points[a]!, -1)), l = len(e), way = scale(e, 1 / l);
    // Square to the edge in each face, outward from it.
    const side = of.map((f, k) => scale(cross(way, normals[f]!), k ? -1 : 1));
    return { a, b, l, n: of.map(f => normals[f]!), side };
  });
  const sum = (p: V3): V3 => {
    const r = points.map(q => add(q, scale(p, -1))), l = r.map(len), g: V3 = [0, 0, 0];
    for (const { a, b, l: e, n, side } of pairs) {
      const L = Math.log((l[a]! + l[b]! + e) / Math.max(l[a]! + l[b]! - e, 1e-12 * e));
      for (let k = 0; k < 2; k++) { const s = L * dot(side[k]!, r[a]!), m = n[k]!; g[0] -= s * m[0]; g[1] -= s * m[1]; g[2] -= s * m[2]; }
    }
    faces.forEach(([a, b, c], f) => {
      const A = r[a]!, B = r[b]!, C = r[c]!, up = dot(A, cross(B, C)), w = 2 * Math.atan2(up, l[a]! * l[b]! * l[c]! + l[a]! * dot(B, C) + l[b]! * dot(C, A) + l[c]! * dot(A, B)), s = w * dot(normals[f]!, A), m = normals[f]!;
      g[0] += s * m[0]; g[1] += s * m[1]; g[2] += s * m[2];
    });
    return scale(g, G * density);
  };
  const turn = (2 * Math.PI / periodS) ** 2, kept = new Float64Array(6 * (KEPT + 1) ** 2 * 3);
  for (let f = 0, o = 0; f < 6; f++) for (let j = 0; j <= KEPT; j++) for (let i = 0; i <= KEPT; i++, o += 3) {
    const d = direction(f, 2 * i / KEPT - 1, 2 * j / KEPT - 1), p = scale(d, far(d) * 1.001), g = sum(p);
    kept.set([g[0] + turn * (p[0] - middle[0]), g[1] + turn * (p[1] - middle[1]), g[2]], o);
  }
  return { density, middle, at: d => {
    const { face, u, v } = faceOf(d), x = (u + 1) / 2 * KEPT, y = (v + 1) / 2 * KEPT, i = Math.min(Math.floor(x), KEPT - 1), j = Math.min(Math.floor(y), KEPT - 1), s = x - i, t = y - j, W = KEPT + 1, o = 3 * (face * W * W + j * W + i);
    return [0, 1, 2].map(k => (kept[o + k]! * (1 - s) + kept[o + 3 + k]! * s) * (1 - t) + (kept[o + 3 * W + k]! * (1 - s) + kept[o + 3 * W + 3 + k]! * s) * t) as V3;
  } };
}

const fields = new WeakMap<Land, Map<string, PullField>>();
/** Of an uneven body; null on a ball. The first call takes some tenths of a second. */
export function pullField(body: Pulls): PullField | null {
  const { land, radiusM: R } = body; if (!land || !unevenOf(land, R)) return null;
  let all = fields.get(land); if (!all) fields.set(land, all = new Map());
  const key = `${R} ${body.spin?.periodS}`; let f = all.get(key);
  if (!f) {
    // Its ground at every 32nd of a face, as the coarsest pages have it.
    const N = 32, w = world(land, R), h = [0, 1, 2, 3, 4, 5].map(face => sheet(w, face, 0, 0, 0, 2 * N + 1, 2 * N + 1).h), far = (d: V3) => {
      const { face, u, v } = faceOf(d), x = (u + 1) * N, y = (v + 1) * N, i = Math.min(Math.floor(x), 2 * N - 1), j = Math.min(Math.floor(y), 2 * N - 1), s = x - i, t = y - j, W = 2 * N + 1, H = h[face]!, o = j * W + i;
      return R + (H[o]! * (1 - s) + H[o + 1]! * s) * (1 - t) + (H[o + W]! * (1 - s) + H[o + W + 1]! * s) * t;
    };
    all.set(key, f = pullOf(far, (body.gravity ?? land.gravity) * R * R / G, body.spin?.periodS));
  }
  return f;
}
/** The way up at a place, both unit vectors on the ground's own axes: against the pull. */
export function upAt(body: Pulls, place: V3): V3 {
  const f = pullField(body); if (!f) return place;
  const g = f.at(place), l = len(g); return l > 0 ? scale(g, -1 / l) : place;
}
/** How strongly things fall there, m s-2. */
export const pullAt = (body: Pulls, place: V3): number => { const f = pullField(body); return f ? len(f.at(place)) : body.gravity ?? body.land?.gravity ?? 0; };
