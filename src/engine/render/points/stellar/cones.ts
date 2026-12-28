import { cameraFocalPx, cameraFrame, cameraRotationMatrix, type CameraState } from '../../camera/flight/state';
import { MIN_VOLUME_SIGMA, SCENE_RD } from '../../../../core/physics/dynamics/units';
import { stellarBudget } from '../../../../makers/cosmos/galaxy/physics/galaxy-model';
import { f16BitsToF32 } from '../../../../makers/cosmos/galaxy/presets/procedural/index';
import { metaArchetype, metaFlags, VolumeKind, SplatArchetype, withArchetype, Word, RADIATIVE_SPLAT_3D_FLOATS as stride } from '../../../../makers/cosmos/galaxy/types';
import { fieldLF, stellarBins } from '../../../../makers/cosmos/galaxy/scene/stellar/luminosity';
import { galaxyScale } from '../../../../makers/cosmos/galaxy/scene/units';
import { hash } from '../../../../makers/cosmos/galaxy/scene/stellar/tree';
import { smooth, FIELD_CAP } from '../../../../makers/cosmos/galaxy/scene/stellar/projection';
import { projectedFraction } from '../../camera/flight/stellar';
import { type StellarPackets } from './footprint.gpu';

export const REUSE_MARGIN = 0.15;
export const SUPERSET_CAP = 2 * FIELD_CAP;

export function axes(s: Float32Array, o: number, floor: number) {
  const q = o + Word.quat;
  const inv = 1 / Math.hypot(s[q]!, s[q + 1]!, s[q + 2]!, s[q + 3]!);
  const x = s[q]! * inv,
    y = s[q + 1]! * inv,
    z = s[q + 2]! * inv,
    w = s[q + 3]! * inv;
  const a = Math.max(floor, s[o + Word.scale]!),
    b = Math.max(floor, s[o + Word.scale + 1]!),
    c = Math.max(floor, s[o + Word.scale + 2]!);
  return [
    (1 - 2 * (y * y + z * z)) * a,
    2 * (x * y - z * w) * b,
    2 * (x * z + y * w) * c,
    2 * (x * y + z * w) * a,
    (1 - 2 * (x * x + z * z)) * b,
    2 * (y * z - x * w) * c,
    2 * (x * z - y * w) * a,
    2 * (y * z + x * w) * b,
    (1 - 2 * (x * x + y * y)) * c,
  ];
}
type Frame = { origin: readonly number[]; shift: number; r: ArrayLike<number> };
export type Cone = { wx: number; wy: number; records: Float32Array; frame: Frame; blocks?: Float64Array };
export type StellarCones = { reserved: number; cones: (Cone & { bin: number; full?: boolean })[] };
export type StellarRefill = { bin: number; wx: number; wy: number; frame: Frame };

export const BLOCK = 64;
export function blocksOf(cone: Pick<Cone, 'records' | 'blocks'>): Float64Array {
  if (cone.blocks) return cone.blocks;
  const q = cone.records, n = q.length / stride;
  const out = new Float64Array(4 * Math.ceil(n / BLOCK));
  for (let k = 0, o = 0; k < n; k += BLOCK, o += 4) {
    const end = Math.min(n, k + BLOCK) * stride;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (let i = k * stride; i < end; i += stride) {
      const x = q[i]! + q[i + 8]!, y = q[i + 1]! + q[i + 9]!, z = q[i + 2]! + q[i + 10]!;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    out[o] = (x0 + x1) / 2; out[o + 1] = (y0 + y1) / 2; out[o + 2] = (z0 + z1) / 2;
    out[o + 3] = Math.sqrt(dx * dx + dy * dy + dz * dz) / 2;
  }
  return cone.blocks = out;
}

export type Listed = Pick<Cone, 'records' | 'blocks'>;
export function placer({ origin, shift, r }: Frame, wx: number, wy: number) {
  const [ox, oy, oz] = origin as [number, number, number];
  const r0 = r[0]!, r1 = r[1]!, r2 = r[2]!;
  const r3 = r[3]!, r4 = r[4]!, r5 = r[5]!;
  const r6 = r[6]!, r7 = r[7]!, r8 = r[8]!;
  const sx = Math.sqrt(1 + wx * wx) * (1 + 1e-9), sy = Math.sqrt(1 + wy * wy) * (1 + 1e-9);
  return (m: Float64Array, o: number) => {
    const x = m[o]! - ox, y = m[o + 1]! - oy, z = m[o + 2]! - oz, radius = m[o + 3]!;
    const distance = shift - x * r6 - y * r7 - z * r8;
    const slack = 1e-12 * (Math.abs(shift) + Math.abs(x) + Math.abs(y) + Math.abs(z));
    const ix = wx * distance - Math.abs(x * r0 + y * r1 + z * r2);
    const iy = wy * distance - Math.abs(x * r3 + y * r4 + z * r5);
    const ax = radius * sx + slack, ay = radius * sy + slack;
    return ix < -ax || iy < -ay ? -1 : ix > ax && iy > ay ? 1 : 0;
  };
}
export function crowds(list: Listed | undefined, place: ReturnType<typeof placer>, room: number) {
  if (!list) return false;
  const m = blocksOf(list), n = list.records.length / stride;
  if (n < room) return false;
  let sure = 0;
  for (let k = 0, o = 0; k < n && sure < room; k += BLOCK, o += 4)
    if (place(m, o) > 0) sure += Math.min(BLOCK, n - k);
  return sure >= room;
}

export function catalogue(data: StellarPackets, lf: ReturnType<typeof fieldLF>) {
  const s = data.splats,
    u = new Uint32Array(s.buffer, s.byteOffset, s.length);
  const roots = [];
  const pc = galaxyScale(data.structureCtx.params) * 1000;
  for (let i = 0; i < data.count; i++) {
    const o = i * stride,
      meta = u[o + Word.meta]!,
      arch = metaArchetype(meta);
    if (
      metaFlags(meta) & 7 ||
      arch !== VolumeKind.STELLAR
    )
      continue;
    const log = s[o + Word.log_amp]!,
      spec = u[o + Word.spec01]!;
    const lum = log > 20 ? log : Math.log1p(Math.exp(log));
    const age = f16BitsToF32(spec & 65535);
    const bins = stellarBins(lum, age, f16BitsToF32(spec >>> 16), lf);
    const seed = hash(data.structureCtx.params.seed ^ u[o + Word.seed_id]! ^ Math.imul(i, 0x9e3779b9));
    roots.push({
      association: {
        seed,
        radiusPc: 4 * pc * Math.max(s[o + Word.scale]!, s[o + Word.scale + 1]!, s[o + Word.scale + 2]!),
        strength: 0.29 + 0.49 * smooth((9.7 - age) / 2),
      },
      x: s[o + Word.pos]!,
      y: s[o + Word.pos + 1]!,
      z: s[o + Word.pos + 2]!,
      spec,
      bins,
      axes: axes(s, o, MIN_VOLUME_SIGMA),
      seed,
      meta: withArchetype(meta, SplatArchetype.POINT_STAR),
    });
  }
  return roots;
}

export function covers(cone: Cone, origin: readonly number[], shift: number, r: ArrayLike<number>, wx: number, wy: number,
  box: readonly number[]) {
  const { origin: o, shift: sc, r: c } = cone.frame;
  const ex = origin[0]! + shift * r[6]!, ey = origin[1]! + shift * r[7]!, ez = origin[2]! + shift * r[8]!;
  let near = Infinity, far = -Infinity;
  for (let i = 0; i < 8; i++) {
    const d = r[6]! * (ex - box[i & 1 ? 3 : 0]!) + r[7]! * (ey - box[i & 2 ? 4 : 1]!) + r[8]! * (ez - box[i & 4 ? 5 : 2]!);
    near = Math.min(near, d);
    far = Math.max(far, d);
  }
  if (far <= 0) return true;
  near = Math.max(near, 0);
  for (const t of [near, far]) for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const ax = sx * wx * t, ay = sy * wy * t;
    const x = ex + ax * r[0]! + ay * r[3]! - t * r[6]! - o[0]!,
      y = ey + ax * r[1]! + ay * r[4]! - t * r[7]! - o[1]!,
      z = ez + ax * r[2]! + ay * r[5]! - t * r[8]! - o[2]!;
    const d = sc - (c[6]! * x + c[7]! * y + c[8]! * z);
    if (d < 0 || Math.abs(c[0]! * x + c[1]! * y + c[2]! * z) > cone.wx * d ||
      Math.abs(c[3]! * x + c[4]! * y + c[5]! * z) > cone.wy * d) return false;
  }
  return true;
}

export function extent(roots: ReturnType<typeof catalogue>) {
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const { x, y, z, axes: m } of roots) {
    [x, y, z].forEach((p, i) => {
      const reach = 4 * (Math.abs(m[3 * i]!) + Math.abs(m[3 * i + 1]!) + Math.abs(m[3 * i + 2]!));
      box[i] = Math.min(box[i]!, p - reach);
      box[i + 3] = Math.max(box[i + 3]!, p + reach);
    });
  }
  return box;
}

export function populations(data: StellarPackets, camera: CameraState, reserved: number, prefetch = false) {
  const distant = projectedFraction(camera);
  const params = data.structureCtx.params;
  if (
    !distant ||
    !(reserved >= 0 && reserved < 1) ||
    params.enableCameraStars === false ||
    params.scaffoldOnly ||
    params.nStellar < 1000 ||
    !(params.intrinsicLum1e6LsunR > 0)
  )
    return undefined;
  const { origin, shift, axial } = cameraFrame(camera);
  const focal = cameraFocalPx(camera);
  const frame: Frame = { origin: [...origin], shift, r: Array.from(cameraRotationMatrix(camera)) };
  const pitch = axial / focal;
  const reference = (params.intrinsicLum1e6LsunR * 1e6 * Math.exp(-2)) / (2 * Math.PI * SCENE_RD ** 2);
  const lf = fieldLF(reserved);
  const ml = stellarBudget(params).stellarMass / (params.intrinsicLum1e6LsunR * 1e6);
  return { frame, bins: lf.map(({ share, power: l }, b) => {
    const density = reference * (b === lf.length - 1 ? ml / 0.4 : share / (100 * l));
    const onset = b === lf.length - 1 ? 4 : 6;
    const focus = prefetch ? onset * axial * Math.sqrt(density) : focal;
    const spacing = 1 / (pitch * Math.sqrt(density));
    return { share, wx: (camera.width / 2 + 12) / focus, wy: (camera.height / 2 + 12) / focus,
      fade: distant * smooth((spacing - onset) / (onset === 4 ? 2 : 10)) };
  }) };
}
