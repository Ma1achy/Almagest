/**
 * A room of cells laid out for the light (cells.wgsl): every kind's triangles in a tree of boxes, and the copies in one more over them. The split is the first pass's (tracer.cpp, build):
 * twelve bins, the least surface. What a leaf holds stands in a row, so nobody needs a list of numbers in between.
 */
import type { Mesh } from './shell';
import type { Copy, Room } from './rooms';

/** `nodes`: eight words each: low corner, first; high corner, how many (0: the two children stand at first and first + 1). `order`: the items as the leaves hold them. */
interface Tree { nodes: Float32Array; order: Uint32Array; count: number }
const BINS = 12;
/** `box`: low and high corner of each item. */
export function build(box: Float32Array, n = box.length / 6, most = 3): Tree {
  const order = Uint32Array.from({ length: n }, (_, i) => i), nodes = new Float32Array(16 * Math.max(1, n)), whole = new Uint32Array(nodes.buffer), jobs: number[] = [0, 0, n]; let count = 1;
  const cnt = new Uint32Array(BINS), lo = new Float64Array(3 * BINS), hi = new Float64Array(3 * BINS), right = new Float64Array(BINS), L = [0, 0, 0], H = [0, 0, 0], cl = [0, 0, 0], ch = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0];
  const area = () => { const x = b[0]! - a[0]!, y = b[1]! - a[1]!, z = b[2]! - a[2]!; return x * y + y * z + z * x; }, none = () => { for (let k = 0; k < 3; k++) { a[k] = Infinity; b[k] = -Infinity; } }, take = (q: number) => { for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k]!, lo[3 * q + k]!); b[k] = Math.max(b[k]!, hi[3 * q + k]!); } };
  while (jobs.length) {
    const to = jobs.pop()!, from = jobs.pop()!, me = jobs.pop()!; let mid = -1;
    for (let k = 0; k < 3; k++) { L[k] = cl[k] = Infinity; H[k] = ch[k] = -Infinity; }
    for (let i = from; i < to; i++) { const o = 6 * order[i]!; for (let k = 0; k < 3; k++) { const x = box[o + k]!, y = box[o + 3 + k]!, c = x + y; if (x < L[k]!) L[k] = x; if (y > H[k]!) H[k] = y; if (c < cl[k]!) cl[k] = c; if (c > ch[k]!) ch[k] = c; } }
    if (to - from > most) {
      let best = Infinity, axis = -1, cut = 0;
      for (let k = 0; k < 3; k++) {
        const wide = ch[k]! - cl[k]!; if (wide < 1e-9) continue; cnt.fill(0); lo.fill(Infinity); hi.fill(-Infinity);
        for (let i = from; i < to; i++) { const o = 6 * order[i]!, q = Math.min(BINS - 1, Math.trunc((box[o + k]! + box[o + 3 + k]! - cl[k]!) / wide * BINS)); cnt[q]!++; for (let j = 0; j < 3; j++) { if (box[o + j]! < lo[3 * q + j]!) lo[3 * q + j] = box[o + j]!; if (box[o + 3 + j]! > hi[3 * q + j]!) hi[3 * q + j] = box[o + 3 + j]!; } }
        none(); let m = 0; for (let q = BINS - 1; q > 0; q--) { if (cnt[q]) { take(q); m += cnt[q]!; } right[q] = m ? m * area() : -1; }
        none(); m = 0; for (let q = 1; q < BINS; q++) { if (cnt[q - 1]) { take(q - 1); m += cnt[q - 1]!; } if (!m || right[q]! < 0) continue; const c = m * area() + right[q]!; if (c < best) { best = c; axis = k; cut = q; } }
      }
      if (axis >= 0) { const wide = ch[axis]! - cl[axis]!; let i = from, j = to - 1; while (i <= j) { const o = 6 * order[i]!; if (Math.min(BINS - 1, Math.trunc((box[o + axis]! + box[o + 3 + axis]! - cl[axis]!) / wide * BINS)) < cut) i++; else { const s = order[i]!; order[i] = order[j]!; order[j--] = s; } } mid = i; }
      // All in one place: by halves, so that no leaf is long.
      if (!(mid > from && mid < to)) mid = (from + to) >> 1;
    }
    nodes.set(L, 8 * me); nodes.set(H, 8 * me + 4);
    if (mid < 0) { whole[8 * me + 3] = from; whole[8 * me + 7] = to - from; } else { whole[8 * me + 3] = count; whole[8 * me + 7] = 0; jobs.push(count, from, mid, count + 1, mid, to); count += 2; }
  }
  return { nodes: nodes.slice(0, 8 * count), order, count };
}

const TAU = 2 ** 16 - 1;
/** A direction in 32 bits, folded out of an eight-sided ball. */
function folded(x: number, y: number, z: number): number {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / s, v = y / s; if (z < 0) { const a = (1 - Math.abs(v)) * (u < 0 ? -1 : 1), b = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); u = a; v = b; }
  return (Math.round((u * .5 + .5) * TAU) | Math.round((v * .5 + .5) * TAU) << 16) >>> 0;
}
/** What the card is given. `nodes`: the copies' tree first, then each kind's. `corners`, eight words each: place, there; normal, wear, the drive's face and thinness in 16 bits each, spare. `tris`: three corners each. `rows`: four rows a copy, four a stuff, two a glow (cells.wgsl). */
export interface Laid { nodes: Float32Array<ArrayBuffer>; corners: Float32Array<ArrayBuffer>; tris: Uint32Array<ArrayBuffer>; rows: Float32Array<ArrayBuffer>; copies: number; stuffs: number; glows: number; deep: number; low: number[]; high: number[] }
interface KindLaid { tree: Tree; corners: Float32Array; tris: Uint32Array; n: number }
function layKind(m: Mesh): KindLaid {
  const n = m.t.length / 3, all = m.p.length / 3, normal = new Float32Array(3 * all), box = new Float32Array(6 * n), p = m.p, t = m.t;
  for (let i = 0; i < n; i++) {
    const a = 3 * t[3 * i]!, b = 3 * t[3 * i + 1]!, c = 3 * t[3 * i + 2]!, ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!, vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!, x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const q of [a, b, c]) { normal[q]! += x; normal[q + 1]! += y; normal[q + 2]! += z; }
    for (let k = 0; k < 3; k++) { box[6 * i + k] = Math.min(p[a + k]!, p[b + k]!, p[c + k]!); box[6 * i + 3 + k] = Math.max(p[a + k]!, p[b + k]!, p[c + k]!); }
  }
  // Only corners that a triangle has.
  const tree = build(box), name = new Int32Array(all).fill(-1), tris = new Uint32Array(3 * n), corners = new Float32Array(8 * all), whole = new Uint32Array(corners.buffer); let k = 0;
  const share = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * TAU);
  tree.order.forEach((was, i) => { for (let j = 0; j < 3; j++) { const v = t[3 * was + j]!; if (name[v]! < 0) { name[v] = k; const o = 8 * k++; corners.set([p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!, m.w[4 * v + 2]!], o); whole[o + 4] = folded(normal[3 * v]!, normal[3 * v + 1]!, normal[3 * v + 2]!); corners[o + 5] = m.w[4 * v]!; whole[o + 6] = (share(m.w[4 * v + 1]!) | share(m.w[4 * v + 3]!) << 16) >>> 0; } tris[3 * i + j] = name[v]!; } });
  return { tree, corners: corners.slice(0, 8 * k), tris, n: k };
}
export function lay(r: Room): Laid {
  const kinds = r.kinds.map(layKind), boxes = new Float32Array(6 * r.copies.length);
  r.copies.forEach((c, i) => {
    const b = kinds[c.kind]!.tree.nodes, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let q = 0; q < 8; q++) { const v = [0, 1, 2].map(k => b[k + (q >> k & 1 ? 4 : 0)]!); for (let k = 0; k < 3; k++) { const x = c.at[k]! + c.r * (c.turn[0][k]! * v[0]! + c.turn[1][k]! * v[1]! + c.turn[2][k]! * v[2]!); lo[k] = Math.min(lo[k]!, x); hi[k] = Math.max(hi[k]!, x); } }
    boxes.set([...lo, ...hi].map((x, k) => x + (k < 3 ? -1e-4 : 1e-4)), 6 * i);
  });
  const top = build(boxes, r.copies.length, 1), nodeAt: number[] = [], cornerAt: number[] = [], triAt: number[] = []; let n = top.count, c = 0, t = 0;
  for (const k of kinds) { nodeAt.push(n); cornerAt.push(c); triAt.push(t); n += k.tree.count; c += k.n; t += k.tris.length / 3; }
  const nodes = new Float32Array(8 * n), whole = new Uint32Array(nodes.buffer), corners = new Float32Array(8 * c), tris = new Uint32Array(3 * t);
  // Words are moved as words: a number that is a count must not pass through arithmetic.
  whole.set(new Uint32Array(top.nodes.buffer), 0);
  kinds.forEach((k, i) => { const from = new Uint32Array(k.tree.nodes.buffer), o = 8 * nodeAt[i]!; whole.set(from, o); for (let q = 0; q < k.tree.count; q++) whole[o + 8 * q + 3]! += whole[o + 8 * q + 7] ? triAt[i]! : nodeAt[i]!; new Uint32Array(corners.buffer).set(new Uint32Array(k.corners.buffer), 8 * cornerAt[i]!); tris.set(k.tris.map(v => v + cornerAt[i]!), 3 * triAt[i]!); });
  const rows: number[] = [], copy = (q: Copy) => { rows.push(...q.at, q.r, ...q.turn[0], nodeAt[q.kind]!, ...q.turn[1], q.stuff, ...q.turn[2], 0); };
  top.order.forEach(i => copy(r.copies[i]!));
  for (const s of r.stuffs) rows.push(s.type, s.R0, s.rough, s.vary, s.through, s.ior, s.sig, s.g, ...s.alb, s.bump, ...s.abs, s.bumpk);
  for (const g of r.glows) rows.push(...g.at, g.r, ...g.rgb, 0);
  const edge = (s: number) => [0, 1, 2].map(k => r.glows.reduce((a, g) => s < 0 ? Math.min(a, g.at[k]! - 3 * g.r) : Math.max(a, g.at[k]! + 3 * g.r), -s * 1e9));
  return { nodes, corners, tris, rows: Float32Array.from(rows), copies: r.copies.length, stuffs: r.stuffs.length, glows: r.glows.length, deep: r.deep, low: edge(-1), high: edge(1) };
}
