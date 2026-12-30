import { rigidPlace } from './placement';
import { VolumeKind } from '../types';
import { Word, metaComponent, metaArchetype } from '../../../../generated/abi.gen';
import { RADIATIVE_SPLAT_3D_FLOATS, SplatArchetype, SplatComponent } from '../types';
import { newMapSample, type DeformationMap, type MapSample, type Mat3, type RelaxRole, type Vec3 } from './tides/map';
import { mat3ToQuatXyzw, quatToMat3 } from './tides/axes';
import { mul3 } from './tides/matrix';
import { smooth01, TidalSheet } from './tides/sheet';
import { splatWorkspace, writeMappedSplat } from './tides/splat';

export * from './tides/map';
export * from './tides/eigenbasis';
export { quatToMat3 } from './tides/axes';

export function isHotComponent(component: number): boolean {
  return component === SplatComponent.BULGE || component === SplatComponent.HALO;
}

export type Transport = 'rigid' | 'material' | 'pattern';

export function canonicalToDiscBasis(e1: Vec3, e2: Vec3, n: Vec3, winding: 1 | -1): Mat3 {
  const sY = -winding;
  return new Float64Array([
    e1[0], sY * e2[0], sY * n[0],
    e1[1], sY * e2[1], sY * n[1],
    e1[2], sY * e2[2], sY * n[2],
  ]);
}

export class RigidMap implements DeformationMap {
  readonly kind = 'rigid' as const;
  readonly tailAgeYr = 0;
  get place() { return rigidPlace(this.rot, this.origin, this.scale); }
  constructor(
    private readonly origin: Vec3,
    private readonly rot: Mat3,
    readonly scale: number,
  ) {}

  map(px: number, py: number, pz: number, _hot: boolean, out: MapSample): void {
    const R = this.rot;
    const s = this.scale;
    for (let a = 0; a < 3; a++) {
      out.x[a] = this.origin[a]! + s * (R[a * 3]! * px + R[a * 3 + 1]! * py + R[a * 3 + 2]! * pz);
    }
    for (let k = 0; k < 9; k++) out.J[k] = s * R[k]!;
    out.stretch = 1;
    out.unbound = false;
  }
}

const UNBOUND_STRETCH = [1.5, 2.2] as const;

export class TidalMap extends TidalSheet implements DeformationMap {
  map(px: number, py: number, pz: number, hot: boolean, out: MapSample, positionOnly = false,
    role: RelaxRole = 'gas', seed = 0): void {
    const { rot: R, simPerCanonical: s, coreSim: c, frameCentre: fc, frameScale: sc } = this.m;
    if (hot) {
      for (let a = 0; a < 3; a++) {
        const q = s * (R[a * 3]! * px + R[a * 3 + 1]! * py + R[a * 3 + 2]! * pz);
        out.x[a] = (c[a]! + q - fc[a]!) * sc;
      }
      if (positionOnly) return;
      for (let k = 0; k < 9; k++) out.J[k] = sc * s * R[k]!;
      out.stretch = 1;
      out.unbound = false;
      out.tidal = 0;
      out.relax = 0;
      return;
    }
    this.sheet(px, py);
    const P = this.P, jx = this.jx, jy = this.jy;
    const [nx, ny, nz] = this.nrm;
    const stretch = this.stretchScratch;
    const zs = s * pz;
    const rho = this.relaxAcc;
    const xr = this.xr, Jr = this.Jr;
    if (rho > 0) this.relaxed(px, py, pz, role, seed, xr, Jr);
    const mx = P[0] + nx * zs, my = P[1] + ny * zs, mz = P[2] + nz * zs;
    out.x[0] = (mx + rho * (xr[0] - mx) - fc[0]) * sc;
    out.x[1] = (my + rho * (xr[1] - my) - fc[1]) * sc;
    out.x[2] = (mz + rho * (xr[2] - mz) - fc[2]) * sc;
    if (positionOnly) return;
    const J = out.J;
    J[0] = sc * jx[0]; J[1] = sc * jy[0]; J[2] = sc * s * nx;
    J[3] = sc * jx[1]; J[4] = sc * jy[1]; J[5] = sc * s * ny;
    J[6] = sc * jx[2]; J[7] = sc * jy[2]; J[8] = sc * s * nz;
    if (rho > 0) {
      const Jf = (out.Jflow ??= new Float64Array(9));
      const Jq = (out.Jrelax ??= new Float64Array(9));
      for (let k = 0; k < 9; k++) {
        Jf[k] = J[k]!;
        Jq[k] = sc * Jr[k]!;
        J[k] = J[k]! + rho * (Jq[k]! - J[k]!);
      }
    }
    out.relax = rho;
    out.stretch = stretch;
    const dr = Math.hypot(P[0] - c[0], P[1] - c[1], P[2] - c[2]);
    const tidal = smooth01(UNBOUND_STRETCH[0], UNBOUND_STRETCH[1], stretch) *
      smooth01(0.8 * this.m.jacobiR, 1.2 * this.m.jacobiR, dr);
    out.tidal = tidal * (1 - rho);
    out.unbound = out.tidal > 0.5;
  }
}

export function deformSplatRange(
  buf: Float32Array,
  words: Uint32Array,
  start: number,
  end: number,
  map: DeformationMap,
  disturbance?: Float32Array,
): void {
  const work = splatWorkspace();
  const { smp } = work;
  for (let i = start; i < end; i++) {
    const o = i * RADIATIVE_SPLAT_3D_FLOATS;
    const pop = words[o + Word.meta]!;
    const comp = metaComponent(pop);
    if (comp === SplatComponent.FOREGROUND_STAR) continue;
    const archetype = metaArchetype(pop);
    const hot = isHotComponent(comp);
    const px = buf[o]!;
    const py = buf[o + Word.pos + 1]!;
    const pz = buf[o + Word.pos + 2]!;
    const role: RelaxRole = archetype === SplatArchetype.FRACTAL_DUST || archetype === SplatArchetype.HII_NEBULA ||
      archetype === VolumeKind.CLUSTER ? 'gas' : 'star';
    map.map(px, py, pz, hot, smp, false, role, words[o + Word.seed_id]!);
    buf[o] = smp.x[0];
    buf[o + Word.pos + 1] = smp.x[1];
    buf[o + Word.pos + 2] = smp.x[2];
    writeMappedSplat(work, map, px, py, pz, buf, words, o, hot, role, archetype, comp, pop, disturbance, i - start);
  }
}

export function mapPoint(map: DeformationMap, p: Vec3, hot: boolean, out: MapSample = newMapSample()): MapSample {
  map.map(p[0], p[1], p[2], hot, out);
  return out;
}

export function placeBaseCatalogue(buf: Float32Array, count: number, map: DeformationMap): void {
  if (count <= 0) return;
  const words = new Uint32Array(buf.buffer, buf.byteOffset, buf.length);
  const sample = newMapSample();
  const rq = new Float64Array(9);
  const m = new Float64Array(9);
  const outMat = new Float64Array(9);
  const s = map.scale;

  const placeOne = (i: number, writeAxes: boolean) => {
    const o = i * RADIATIVE_SPLAT_3D_FLOATS;
    const comp = metaComponent(words[o + Word.meta]!);
    if (comp === SplatComponent.FOREGROUND_STAR) return;
    const hot = isHotComponent(comp);
    const px = buf[o]!, py = buf[o + 1]!, pz = buf[o + 2]!;
    map.map(px, py, pz, hot, sample, !writeAxes, 'star', words[o + Word.seed_id]!);
    buf[o] = sample.x[0];
    buf[o + 1] = sample.x[1];
    buf[o + 2] = sample.x[2];
    if (!writeAxes) return;
    const sx = buf[o + Word.scale]!, sy = buf[o + Word.scale + 1]!, sz = buf[o + Word.scale + 2]!;
    quatToMat3(buf[o + Word.quat]!, buf[o + Word.quat + 1]!, buf[o + Word.quat + 2]!, buf[o + Word.quat + 3]!, rq);
    if (map.kind !== 'rigid' && !hot) map.map(px, py, pz, true, sample);
    for (let k = 0; k < 9; k++) m[k] = sample.J[k]! / s;
    const q = mat3ToQuatXyzw(mul3(m, rq, outMat));
    buf[o + Word.scale] = Math.max(sx * s, 1e-4);
    buf[o + Word.scale + 1] = Math.max(sy * s, 1e-4);
    buf[o + Word.scale + 2] = Math.max(sz * s, 1e-4);
    buf[o + Word.quat] = q[0];
    buf[o + Word.quat + 1] = q[1];
    buf[o + Word.quat + 2] = q[2];
    buf[o + Word.quat + 3] = q[3];
  };

  if (!(map instanceof TidalMap) || count < 2) {
    for (let i = 0; i < count; i++) placeOne(i, true);
    return;
  }
  placeOne(0, true);
  for (let i = 1; i < count; i++) {
    const o = i * RADIATIVE_SPLAT_3D_FLOATS;
    if (metaComponent(words[o + Word.meta]!) === SplatComponent.FOREGROUND_STAR) continue;
    placeOne(i, false);
    for (let j = 0; j < 3; j++) words[o + Word.scale + j] = words[Word.scale + j]!;
    for (let j = 0; j < 4; j++) words[o + Word.quat + j] = words[Word.quat + j]!;
  }
}
