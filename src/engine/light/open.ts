/**
 * How much of the sky each corner of a mesh sees, for any kind whose text says it (`GpuPart.sky`): eaves, courts, narrow streets, rooms, caves and the ground in a wood are as dark as
 * their share of the sky makes them. Worked out where the mesh is made, in a worker: what stands near is laid into boxes by the area of its faces, finer near a corner and coarser far
 * from it, and rays go out from the corner through them. The land hides nothing here: a face turned to it is lit from it (surface/item-light.wgsl).
 */
export type V3 = readonly [number, number, number];
/** Rows of a 3 x 4 matrix. */
type Rows = readonly number[];
/** Triangles with one material each; `s`: what is worked out, for each corner. */
export interface OpenMesh { corners: number; triangles: number; p: ArrayLike<number>; n: ArrayLike<number>; f: ArrayLike<number>; m: ArrayLike<number>; s?: ArrayLike<number> }
export interface OpenScene { meshes: readonly OpenMesh[]; copies: Iterable<{ mesh: number; m: Rows }> }
const placeOn = (m: Rows, x: number, y: number, z: number): [number, number, number] => [m[0]! * x + m[1]! * y + m[2]! * z + m[3]!, m[4]! * x + m[5]! * y + m[6]! * z + m[7]!, m[8]! * x + m[9]! * y + m[10]! * z + m[11]!];

/** The finest box, m; as many steps, each twice as wide; boxes of a block each way. */
const H = 0.25, LEVELS = 5, B = 8;
/** How far a ray goes, m. */
const FAR = 40;
/** What is farther from the eye than this is taken as free, m; the finest boxes are laid to the second of these. */
export const SKY_REACH = 260, NEAR = 45;

class Cover {
  private readonly at: { h: number; lo: V3; n: number[]; blocks: (Float32Array | undefined)[] }[] = [];
  constructor(private readonly eye: V3, lo: V3, hi: V3) { for (let l = 0; l < LEVELS; l++) { const h = H * 2 ** l; this.at.push({ h, lo, n: [0, 1, 2].map(c => Math.max(1, Math.ceil((hi[c]! - lo[c]!) / (h * B)) + 1)), blocks: [] }); } }
  add(x: number, y: number, z: number, area: number): void {
    const { h, lo, n, blocks } = this.at[this.near(x, y, z) ? 0 : 1]!, i = Math.floor((x - lo[0]) / h), j = Math.floor((y - lo[1]) / h), k = Math.floor((z - lo[2]) / h), a = i >> 3, b = j >> 3, c = k >> 3; if (i < 0 || j < 0 || k < 0 || a >= n[0]! || b >= n[1]! || c >= n[2]!) return;
    (blocks[(c * n[1]! + b) * n[0]! + a] ??= new Float32Array(B ** 3))[((k & 7) * B + (j & 7)) * B + (i & 7)]! += area / (h * h);
  }
  near(x: number, y: number, z: number): boolean { return (x - this.eye[0]) ** 2 + (y - this.eye[1]) ** 2 + (z - this.eye[2]) ** 2 < NEAR * NEAR; }
  /** The wider boxes from the finest, once all is in. */
  widen(): void {
    for (let l = 1; l < LEVELS; l++) {
      const from = this.at[l - 1]!, to = this.at[l]!;
      from.blocks.forEach((q, at) => {
        const a = at % from.n[0]!, b = Math.floor(at / from.n[0]!) % from.n[1]!, c = Math.floor(at / from.n[0]! / from.n[1]!), out = to.blocks[((c >> 1) * to.n[1]! + (b >> 1)) * to.n[0]! + (a >> 1)] ??= new Float32Array(B ** 3), o = (((c & 1) * B + (b & 1)) * B + (a & 1)) * B / 2;
        for (let i = 0; i < q!.length; i++) if (q![i]) out[o + ((i >> 7) * B + (i >> 4 & 3)) * B + (i >> 1 & 3)]! += q![i]! / 4;
      });
    }
  }
  /** Share of light that passes the box round a point. */
  passes(l: number, x: number, y: number, z: number): number {
    const { h, lo, n, blocks } = this.at[l]!, i = Math.floor((x - lo[0]) / h), j = Math.floor((y - lo[1]) / h), k = Math.floor((z - lo[2]) / h), a = i >> 3, b = j >> 3, c = k >> 3; if (i < 0 || j < 0 || k < 0 || a >= n[0]! || b >= n[1]! || c >= n[2]!) return 1;
    const block = blocks[(c * n[1]! + b) * n[0]! + a]; return block ? Math.max(0, 1 - 1.1 * block[((k & 7) * B + (j & 7)) * B + (i & 7)]!) : 1;
  }
}
/** Ways over a face, spread so that each stands for as much light: on the face's axes, the third its normal. */
const MANY = 64, WAYS: readonly V3[] = Array.from({ length: MANY }, (_, i) => { const r = Math.sqrt((i + 0.5) / MANY), a = i * 2.399963; return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)]; });
/** Where each looks, m along it, and in boxes of which width: finer near the face, and never one so wide that the face itself is in it. */
const LOOKS: readonly (readonly (readonly (readonly [t: number, level: number])[])[])[] = [0, 1].map(at => WAYS.map(([, , z]) => { const o: [number, number][] = []; for (let t = 0.6 * H * 2 ** at; t < FAR;) { const s = Math.min(LEVELS - 1, Math.max(at, Math.floor(Math.log2(Math.min(0.2 * t, 0.9 * (1.05 * H * 2 ** at + t * z)) / H)))); o.push([t, s]); t += H * 2 ** s; } return o; }));
function free(cover: Cover, p: V3, n: V3, skip: number): number {
  const at = cover.near(...p) ? 0 : 1, h = H * 2 ** at;
  const l = Math.abs(n[2]) < 0.9 ? Math.hypot(n[0], n[1]) : Math.hypot(n[1], n[2]), a: V3 = Math.abs(n[2]) < 0.9 ? [-n[1] / l, n[0] / l, 0] : [0, n[2] / l, -n[1] / l], b: V3 = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
  // Out of the boxes that the face itself is in: a bevel's normal leads along its wall as much as out of it.
  let from = 1.05 * h, best = -1; for (let k = 0; k < 3; k++) { const f = (1.05 + 0.55 * k) * h, c = cover.passes(at, p[0] + n[0] * f, p[1] + n[1] * f, p[2] + n[2] * f); if (c > best) { best = c; from = f; } if (c > 0.6) break; }
  const px = p[0] + n[0] * from, py = p[1] + n[1] * from, pz = p[2] + n[2] * from; let sum = 0, many = 0;
  for (let w = 0; w < MANY; w += skip) {
    const [x, y, z] = WAYS[w]!, dx = a[0] * x + b[0] * y + n[0] * z, dy = a[1] * x + b[1] * y + n[1] * z, dz = a[2] * x + b[2] * y + n[2] * z; let left = 1;
    for (const [t, level] of LOOKS[at]![w]!) { left *= cover.passes(level, px + dx * t, py + dy * t, pz + dz * t); if (left < 0.02) { left = 0; break; } }
    sum += left; many++;
  }
  return sum / many;
}
/** Gives every mesh the share of the sky at its corners (`s`), of the first few of its copies near the eye. `passes`: what share of the light goes on through a material, 1 for panes and small lamps. */
export function skied(l: OpenScene, eye: V3, passes: (material: number) => number): void {
  const lo: V3 = [eye[0] - SKY_REACH, eye[1] - SKY_REACH, eye[2] - 60], cover = new Cover(eye, lo, [eye[0] + SKY_REACH, eye[1] + SKY_REACH, eye[2] + 260]), by = new Map<number, Rows[]>(), balls = l.meshes.map((): readonly number[] | null => null);
  const inside = (x: number, y: number) => Math.abs(x - eye[0]) < SKY_REACH && Math.abs(y - eye[1]) < SKY_REACH;
  for (const { mesh, m } of l.copies) {
    const M = l.meshes[mesh]!; if (!M.triangles) continue; const B = balls[mesh] ??= ballOf(M), [x, y] = placeOn(m, B[0]!, B[1]!, B[2]!), r = B[3]! * Math.max(Math.hypot(m[0]!, m[4]!, m[8]!), Math.hypot(m[1]!, m[5]!, m[9]!), Math.hypot(m[2]!, m[6]!, m[10]!));
    if (Math.abs(x - eye[0]) < SKY_REACH + r && Math.abs(y - eye[1]) < SKY_REACH + r) (by.get(mesh) ?? by.set(mesh, []).get(mesh)!).push(m);
  }
  const close = (x: number, y: number, z: number, r: number) => (x - eye[0]) ** 2 + (y - eye[1]) ** 2 + (z - eye[2]) ** 2 < (NEAR + r) ** 2;
  for (const [mesh, all] of by) {
    const M = l.meshes[mesh]!; if (all.length < 5) { for (const m of all) facesOf(M, passes, m, close, (x, y, z, area) => { cover.add(x, y, z, area); }); continue; }
    const P = gathered(M, passes);
    for (const m of all) { const grow = Math.cbrt(Math.abs(m[0]! * (m[5]! * m[10]! - m[6]! * m[9]!) - m[1]! * (m[4]! * m[10]! - m[6]! * m[8]!) + m[2]! * (m[4]! * m[9]! - m[5]! * m[8]!))); for (let i = 0; i < P.length; i += 4) { const q = placeOn(m, P[i]!, P[i + 1]!, P[i + 2]!); cover.add(q[0], q[1], q[2], P[i + 3]! * grow * grow); } }
  }
  cover.widen(); const had = new Map<number, number>();
  l.meshes.forEach((M, mesh) => {
    const all = by.get(mesh); if (!all) return;
    const some = all.length < 3 ? all : [all[0]!, all[all.length >> 1]!, all.at(-1)!], s = new Float32Array(M.corners), done = new Uint8Array(M.corners);
    for (let t = 0; t < M.triangles; t++) for (let c = 0; c < 3; c++) {
      const i = M.f[3 * t + c]!; if (done[i]) continue; done[i] = 1;
      // A little toward the triangle's middle: a corner itself often stands in the next wall.
      const a = 3 * i, b = 3 * M.f[3 * t + (c + 1) % 3]!, d = 3 * M.f[3 * t + (c + 2) % 3]!, to = [0, 1, 2].map(k => (M.p[b + k]! + M.p[d + k]! - 2 * M.p[a + k]!) / 3), far = Math.hypot(to[0]!, to[1]!, to[2]!), in_ = far ? Math.min(0.3, 0.5 / far) : 0;
      for (const m of some) {
        const q = placeOn(m, M.p[a]! + in_ * to[0]!, M.p[a + 1]! + in_ * to[1]!, M.p[a + 2]! + in_ * to[2]!); if (!inside(q[0], q[1])) { s[i]! += 1; continue; }
        const x = M.n[a]!, y = M.n[a + 1]!, z = M.n[a + 2]!, nx = m[0]! * x + m[1]! * y + m[2]! * z, ny = m[4]! * x + m[5]! * y + m[6]! * z, nz = m[8]! * x + m[9]! * y + m[10]! * z, g = Math.hypot(nx, ny, nz) || 1, n: V3 = [nx / g, ny / g, nz / g];
        const away = Math.hypot(q[0] - eye[0], q[1] - eye[1], q[2] - eye[2]), per = away < 40 ? 3 : away < 100 ? 1.5 : 0.75;   // asked at as many places a metre
        const key = ((((Math.round(per * (q[0] - lo[0])) * 2048 + Math.round(per * (q[1] - lo[1]))) * 2048 + Math.round(per * Math.min(Math.max(q[2] - lo[2], 0), 600))) * 4 + (away < 40 ? 0 : away < 100 ? 1 : 2)) * 512) + (Math.round(3 * n[0]) + 3) * 49 + (Math.round(3 * n[1]) + 3) * 7 + Math.round(3 * n[2]) + 3;
        let v = had.get(key); if (v === undefined) { v = free(cover, q, n, away < 60 ? 3 : 5); /* Where little is seen each way counts. */ if (v < 0.25 && away < 30) v = free(cover, q, n, 1); /* A cloth is lit from both sides. */ if (passes(M.m[t]!) > 0) v = (v + free(cover, q, [-n[0], -n[1], -n[2]], 5)) / 2; had.set(key, v); } s[i]! += v;
      }
      s[i]! /= some.length;
    }
    M.s = s;
  });
}
const ballOf = (M: OpenMesh): readonly number[] => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < 3 * M.corners; i++) { lo[i % 3] = Math.min(lo[i % 3]!, M.p[i]!); hi[i % 3] = Math.max(hi[i % 3]!, M.p[i]!); } return [...lo.map((x, c) => (x + hi[c]!) / 2), Math.hypot(...hi.map((x, c) => x - lo[c]!)) / 2]; };
/** A copy's faces as points with an area, none wider than a box. */
function facesOf(M: OpenMesh, passes: (material: number) => number, m: Rows | null, near: (x: number, y: number, z: number, r: number) => boolean, put: (x: number, y: number, z: number, area: number) => void): void {
  const P = m ? new Float64Array(3 * M.corners) : M.p;
  if (m) for (let i = 0; i < M.corners; i++) (P as Float64Array).set(placeOn(m, M.p[3 * i]!, M.p[3 * i + 1]!, M.p[3 * i + 2]!), 3 * i);
  for (let t = 0; t < M.triangles; t++) {
    const stops = 1 - passes(M.m[t]!); if (stops <= 0) continue;
    const a = 3 * M.f[3 * t]!, b = 3 * M.f[3 * t + 1]!, c = 3 * M.f[3 * t + 2]!, ax = P[a]!, ay = P[a + 1]!, az = P[a + 2]!, ux = P[b]! - ax, uy = P[b + 1]! - ay, uz = P[b + 2]! - az, vx = P[c]! - ax, vy = P[c + 1]! - ay, vz = P[c + 2]! - az;
    const area = 0.5 * stops * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx), U = Math.hypot(ux, uy, uz), V = Math.hypot(vx, vy, vz), W = Math.hypot(ux - vx, uy - vy, uz - vz), long = Math.max(U, V, W), step = near(ax, ay, az, long) ? 0.7 * H : 1.4 * H; if (!(area > 0)) continue;
    if (long < step) { put(ax + (ux + vx) / 3, ay + (uy + vy) / 3, az + (uz + vz) / 3, area); continue; }
    // Rows from its longest side to the corner over it, of equal area each: a long thin face has few. The widest, hills and ground, are laid more thinly.
    const [o, p, q] = long === U ? [a, b, c] : long === V ? [a, c, b] : [b, c, a], rows = Math.min(200, Math.ceil(2 * area / stops / long / step));
    for (let j = 0; j < rows; j++) {
      const v = 1 - Math.sqrt(1 - (j + 0.5) / rows), many = Math.min(200, Math.ceil(long * (1 - v) / step)), part = area / (rows * many);
      for (let i = 0; i < many; i++) { const g = (i + 0.5) / many * (1 - v), h = 1 - v - g; put(P[o]! * h + P[p]! * g + P[q]! * v, P[o + 1]! * h + P[p + 1]! * g + P[q + 1]! * v, P[o + 2]! * h + P[p + 2]! * g + P[q + 2]! * v, part); }
    }
  }
}
/** The same of a mesh with many copies, gathered on its own axes, one point for each small box of it. */
function gathered(M: OpenMesh, passes: (material: number) => number): Float64Array {
  const at = new Map<number, number[]>(), step = 0.7 * H;
  facesOf(M, passes, null, () => true, (x, y, z, area) => { const key = ((Math.floor(x / step) + 65536) * 131072 + Math.floor(y / step) + 65536) * 131072 + Math.floor(z / step) + 65536, o = at.get(key); if (o) { o[0]! += x * area; o[1]! += y * area; o[2]! += z * area; o[3]! += area; } else at.set(key, [x * area, y * area, z * area, area]); });
  const o = new Float64Array(4 * at.size); let i = 0; for (const [x, y, z, area] of at.values()) { o[i++] = x! / area!; o[i++] = y! / area!; o[i++] = z! / area!; o[i++] = area!; }
  return o;
}
