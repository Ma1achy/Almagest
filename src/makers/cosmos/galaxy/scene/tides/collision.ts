import { Word, metaArchetype } from '../../../../../generated/abi.gen';
import { columnArea } from '../../physics/dust-budget';
import { packHalf2x16AsU32, RADIATIVE_SPLAT_3D_FLOATS, SplatArchetype } from '../../types';
import { smooth01 } from './sheet';
import { det3 } from './matrix';
import { symEigen3 } from './eigenbasis';
import { quatToMat3, mat3ToQuatXyzw } from './axes';
import { f16BitsToF32 } from './splat';

export const DUST_COLLISION = 0.85;
export const DUST_COLLISION_CELL = 2.0;
export const DUST_LANE_AGREE = [0.85, 0.97] as const;

export function collideDust(parts: { splats: Float32Array; count: number; flowDisturbance?: Float32Array }[]): void {
  type P = { buf: Float32Array; words: Uint32Array; o: number; dis: number };
  const items: P[] = [];
  for (const part of parts) {
    const words = new Uint32Array(part.splats.buffer, part.splats.byteOffset, part.count * RADIATIVE_SPLAT_3D_FLOATS);
    for (let i = 0; i < part.count; i++) {
      const o = i * RADIATIVE_SPLAT_3D_FLOATS;
      if (metaArchetype(words[o + Word.meta]!) !== SplatArchetype.FRACTAL_DUST) continue;
      items.push({ buf: part.splats, words, o, dis: part.flowDisturbance?.[i] ?? 1 });
    }
  }
  const n = items.length;
  if (n < 2) return;
  const shape = new Float64Array(n * 6);
  const vol = new Float64Array(n);
  const mass = new Float64Array(n);
  const majors = new Float64Array(n);
  const R = new Float64Array(9);
  for (let k = 0; k < n; k++) {
    const { buf, words, o } = items[k]!;
    const a = buf[o + Word.scale]!, b = buf[o + Word.scale + 1]!, c = buf[o + Word.scale + 2]!;
    quatToMat3(buf[o + Word.quat]!, buf[o + Word.quat + 1]!, buf[o + Word.quat + 2]!, buf[o + Word.quat + 3]!, R);
    const g = Math.cbrt(a * b * c);
    vol[k] = g;
    const va = (a / g) ** 2, vb = (b / g) ** 2, vc = (c / g) ** 2;
    let t = k * 6;
    for (let r = 0; r < 3; r++) {
      for (let q = r; q < 3; q++) {
        shape[t++] = R[r * 3]! * va * R[q * 3]! + R[r * 3 + 1]! * vb * R[q * 3 + 1]! + R[r * 3 + 2]! * vc * R[q * 3 + 2]!;
      }
    }
    mass[k] = Math.max(f16BitsToF32(words[o + Word.spec23]! & 0xffff), 0) * columnArea(a, b, c);
    majors[k] = Math.max(a, b, c);
  }
  const ell = Float64Array.from(majors).sort()[n >> 1]!;
  if (!(ell > 0)) return;
  const inv = 1 / (DUST_COLLISION_CELL * ell);
  let cap = 16;
  while (cap < 16 * n) cap <<= 1;
  const keys = new Int32Array(cap * 3);
  const slotOf = new Int32Array(cap).fill(-1);
  const grid = new Float64Array(8 * n * 7);
  let used = 0;
  const cells = new Int32Array(n * 8);
  const wts = new Float64Array(n * 8);
  for (let k = 0; k < n; k++) {
    const { buf, o } = items[k]!;
    let bx = 0, by = 0, bz = 0, fx = 0, fy = 0, fz = 0;
    for (let a = 0; a < 3; a++) {
      const u = buf[o + a]! * inv - 0.5;
      const f = Math.floor(u);
      if (a === 0) { bx = f; fx = u - f; } else if (a === 1) { by = f; fy = u - f; } else { bz = f; fz = u - f; }
    }
    for (let c = 0; c < 8; c++) {
      const ix = bx + (c & 1), iy = by + ((c >> 1) & 1), iz = bz + ((c >> 2) & 1);
      let h = (Math.imul(ix, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791)) & (cap - 1);
      while (slotOf[h]! >= 0 && (keys[h * 3] !== ix || keys[h * 3 + 1] !== iy || keys[h * 3 + 2] !== iz)) h = (h + 1) & (cap - 1);
      if (slotOf[h]! < 0) {
        slotOf[h] = used++;
        keys[h * 3] = ix;
        keys[h * 3 + 1] = iy;
        keys[h * 3 + 2] = iz;
      }
      cells[k * 8 + c] = slotOf[h]!;
      wts[k * 8 + c] = (c & 1 ? fx : 1 - fx) * ((c >> 1) & 1 ? fy : 1 - fy) * ((c >> 2) & 1 ? fz : 1 - fz);
    }
  }
  for (let k = 0; k < n; k++) {
    for (let c = 0; c < 8; c++) {
      const wk = mass[k]! * wts[k * 8 + c]!;
      if (!(wk > 0)) continue;
      const at = cells[k * 8 + c]! * 7;
      for (let t = 0; t < 6; t++) grid[at + t] = grid[at + t]! + wk * shape[k * 6 + t]!;
      grid[at + 6] = grid[at + 6]! + wk;
    }
  }
  const M = new Float64Array(9);
  const V = new Float64Array(9);
  const w = new Float64Array(3);
  const out = new Float64Array(n * 6);
  const acc = new Float64Array(6);
  for (let k = 0; k < n; k++) {
    if (!(items[k]!.dis > 0)) continue;
    acc.fill(0);
    let wsum = 0;
    for (let c = 0; c < 8; c++) {
      const at = cells[k * 8 + c]!;
      const wc = wts[k * 8 + c]!;
      for (let t = 0; t < 6; t++) acc[t] = acc[t]! + wc * grid[at * 7 + t]!;
      wsum += wc * grid[at * 7 + 6]!;
    }
    if (!(wsum > 0)) {
      out.set(shape.subarray(k * 6, k * 6 + 6), k * 6);
      continue;
    }
    for (let t = 0; t < 6; t++) acc[t] = acc[t]! / wsum;
    const det = acc[0]! * (acc[3]! * acc[5]! - acc[4]! * acc[4]!) - acc[1]! * (acc[1]! * acc[5]! - acc[4]! * acc[2]!) +
      acc[2]! * (acc[1]! * acc[4]! - acc[3]! * acc[2]!);
    const nrm = Math.cbrt(Math.max(det, 1e-30));
    M.set([acc[0]!, acc[1]!, acc[2]!, acc[1]!, acc[3]!, acc[4]!, acc[2]!, acc[4]!, acc[5]!]);
    symEigen3(M, V, w);
    const e1 = w[0]! >= w[1]! ? (w[0]! >= w[2]! ? 0 : 2) : w[1]! >= w[2]! ? 1 : 2;
    const { buf, o } = items[k]!;
    quatToMat3(buf[o + Word.quat]!, buf[o + Word.quat + 1]!, buf[o + Word.quat + 2]!, buf[o + Word.quat + 3]!, R);
    const sa = buf[o + Word.scale]!, sb = buf[o + Word.scale + 1]!, sc = buf[o + Word.scale + 2]!;
    const k1 = sa >= sb ? (sa >= sc ? 0 : 2) : sb >= sc ? 1 : 2;
    const agree = Math.abs(R[k1]! * V[e1]! + R[3 + k1]! * V[3 + e1]! + R[6 + k1]! * V[6 + e1]!);
    const s2 = [sa * sa, sb * sb, sc * sc].sort((x, y) => y - x);
    const wl = [...w].sort((x, y) => y - x);
    const order = (x: number, y: number) => smooth01(0, 0.2, (x - y) / Math.max(x + y, 1e-30));
    const keep = smooth01(DUST_LANE_AGREE[0], DUST_LANE_AGREE[1], agree) * order(s2[0]!, s2[1]!) * order(wl[0]!, wl[1]!);
    const pull = DUST_COLLISION * items[k]!.dis * (1 - keep);
    for (let t = 0; t < 6; t++) out[k * 6 + t] = shape[k * 6 + t]! + pull * (acc[t]! / nrm - shape[k * 6 + t]!);
  }
  for (let k = 0; k < n; k++) {
    const { buf, words, o, dis } = items[k]!;
    if (!(dis > 0)) continue;
    const t = out.subarray(k * 6, k * 6 + 6);
    const g2 = vol[k]! * vol[k]!;
    M.set([t[0]! * g2, t[1]! * g2, t[2]! * g2, t[1]! * g2, t[3]! * g2, t[4]! * g2, t[2]! * g2, t[4]! * g2, t[5]! * g2]);
    symEigen3(M, V, w);
    if (det3(V) < 0) {
      V[2] = -V[2]!;
      V[5] = -V[5]!;
      V[8] = -V[8]!;
    }
    const before = columnArea(buf[o + Word.scale]!, buf[o + Word.scale + 1]!, buf[o + Word.scale + 2]!);
    const sz = [0, 1, 2].map((i) => Math.max(Math.sqrt(Math.max(w[i]!, 0)), 1e-4));
    const after = columnArea(sz[0]!, sz[1]!, sz[2]!);
    if (after < before) {
      const grow = Math.sqrt(before / after);
      const k3 = sz[0]! <= sz[1]! ? (sz[0]! <= sz[2]! ? 0 : 2) : sz[1]! <= sz[2]! ? 1 : 2;
      for (let i = 0; i < 3; i++) if (i !== k3) sz[i] = sz[i]! * grow;
    } else {
      const packed = words[o + Word.spec23]!;
      words[o + Word.spec23] = packHalf2x16AsU32(f16BitsToF32(packed & 0xffff) * (before / after), f16BitsToF32(packed >>> 16));
    }
    const qn = mat3ToQuatXyzw(V);
    for (let i = 0; i < 3; i++) buf[o + Word.scale + i] = sz[i]!;
    for (let i = 0; i < 4; i++) buf[o + Word.quat + i] = qn[i]!;
  }
}
