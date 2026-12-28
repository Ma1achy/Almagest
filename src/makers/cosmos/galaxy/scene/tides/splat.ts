import { VolumeKind } from '../../types';
import { Word, withComponent } from '../../../../../generated/abi.gen';
import { columnArea } from '../../physics/dust-budget';
import { packHalf2x16AsU32, SplatArchetype, SplatComponent } from '../../types';
import { newMapSample, type DeformationMap, type RelaxRole } from './map';
import { symEigen3, canonicalDegenerateBasis } from './eigenbasis';
import { mul3, transpose3, det3, polarWorkspace, rebuildDeformation, svdOfDeformation, boundNeedle, covarianceOf, sandwich } from './matrix';
import { quatToMat3, mat3ToQuatXyzw, isConvected, convectAxes } from './axes';
import { DUST_TAU_GAIN_MAX, FLOW_ANISOTROPY_MAX, DUST_ALIGN, flowDisturbance, alignDustToFlow, flowProbe, boundFlowStretch } from './dust';

export const EMITTER_SCALE = 0.55;

export function f16BitsToF32(h: number): number {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >>> 10) & 0x1f;
  const m = h & 0x3ff;
  if (e === 0) return s * Math.pow(2, -14) * (m / 1024);
  if (e === 31) return m === 0 ? s * Infinity : NaN;
  return s * Math.pow(2, e - 15) * (1 + m / 1024);
}

function writeRigidAxes(
  buf: Float32Array, o: number, sx: number, sy: number, sz: number, s: number, q: readonly number[],
) {
  buf[o + Word.scale] = Math.max(sx * s, 1e-4);
  buf[o + Word.scale + 1] = Math.max(sy * s, 1e-4);
  buf[o + Word.scale + 2] = Math.max(sz * s, 1e-4);
  buf[o + Word.quat] = q[0]!;
  buf[o + Word.quat + 1] = q[1]!;
  buf[o + Word.quat + 2] = q[2]!;
  buf[o + Word.quat + 3] = q[3]!;
}

export function splatWorkspace() {
  const smp = newMapSample();
  const workspace = polarWorkspace();
  const Rq = new Float64Array(9);
  const M = new Float64Array(9);
  const S = new Float64Array(9);
  const V = new Float64Array(9);
  const w = new Float64Array(3);
  const C0 = new Float64Array(9);
  const C = new Float64Array(9);
  const Jb = new Float64Array(9);
  const Sr = new Float64Array(9);
  const probe = flowProbe();
  return { smp, workspace, Rq, M, S, V, w, C0, C, Jb, Sr, probe };
}

export function writeMappedSplat(
  work: ReturnType<typeof splatWorkspace>, map: DeformationMap, px: number, py: number, pz: number,
  buf: Float32Array, words: Uint32Array, o: number, hot: boolean, role: RelaxRole, archetype: number,
  comp: number, pop: number, disturbance: Float32Array | undefined, index: number,
) {
  const { smp, workspace, Rq, M, S, V, w, C0, C, Jb, Sr, probe } = work;
  const tidal = smp.tidal ?? (smp.unbound ? 1 : 0);
  const rigidShape = map.kind === 'rigid' || hot;

  const sx = buf[o + Word.scale]!;
  const sy = buf[o + Word.scale + 1]!;
  const sz = buf[o + Word.scale + 2]!;
  quatToMat3(buf[o + Word.quat]!, buf[o + Word.quat + 1]!, buf[o + Word.quat + 2]!, buf[o + Word.quat + 3]!, Rq);

  const isotropic = sx === sy && sy === sz;
  if (!rigidShape && !isotropic && isConvected(archetype)) {
    if (convectAxes(smp.J, Rq, sx, sy, sz, M)) {
      const q = mat3ToQuatXyzw(M);
      const s = map.scale;
      writeRigidAxes(buf, o, sx, sy, sz, s, q);
      return;
    }
  }

  if (rigidShape || isConvected(archetype)) {
    if (!rigidShape) map.map(px, py, pz, true, smp);
    const s = map.scale;
    for (let k = 0; k < 9; k++) M[k] = smp.J[k]! / s;
    const q = mat3ToQuatXyzw(mul3(M, Rq, S));
    writeRigidAxes(buf, o, sx, sy, sz, s, q);
    return;
  }

  const dust = archetype === SplatArchetype.FRACTAL_DUST;
  const relax = smp.relax ?? 0;
  const Jflow = relax > 0 && smp.Jflow ? smp.Jflow : smp.J;
  covarianceOf(Rq, sx, sy, sz, C0);
  C.set(C0);
  const settled = relax >= 1 && smp.Jrelax !== undefined;
  if (settled) {
    if (dust && disturbance) disturbance[index] = 1;
  } else if (svdOfDeformation(Jflow, map.scale, workspace)) {
    if (dust) {
      const dis = flowDisturbance(Jflow, map.scale, smp.stretch);
      alignDustToFlow(C, sx, sy, sz, workspace, DUST_ALIGN * dis);
      if (disturbance) disturbance[index] = Math.max(dis, relax);
    }
    boundFlowStretch(map, px, py, pz, C, workspace, probe, relax > 0 ? undefined : smp.x);
    rebuildDeformation(Jb, map.scale, workspace);
  } else {
    map.map(px, py, pz, true, smp);
    Jb.set(smp.J);
  }
  if (!settled) sandwich(Jb, C, S);
  if (relax > 0 && smp.Jrelax) {
    sandwich(smp.Jrelax, C0, Sr);
    if (role === 'star') {
      const g2 = Math.cbrt(Math.max(det3(C0), 0));
      mul3(smp.Jrelax, transpose3(smp.Jrelax, Sr), M);
      for (let k = 0; k < 9; k++) Sr[k] = g2 * M[k]!;
    }
    if (settled) S.set(Sr);
    else for (let k = 0; k < 9; k++) S[k] = S[k]! + relax * (Sr[k]! - S[k]!);
  }
  symEigen3(S, V, w);
  boundNeedle(w, sx, sy, sz, FLOW_ANISOTROPY_MAX);
  canonicalDegenerateBasis(V, w);
  if (det3(V) < 0) {
    V[2] = -V[2]!;
    V[5] = -V[5]!;
    V[8] = -V[8]!;
  }
  const q = mat3ToQuatXyzw(V);
  buf[o + Word.scale] = Math.max(Math.sqrt(Math.max(w[0]!, 0)), 1e-4);
  buf[o + Word.scale + 1] = Math.max(Math.sqrt(Math.max(w[1]!, 0)), 1e-4);
  buf[o + Word.scale + 2] = Math.max(Math.sqrt(Math.max(w[2]!, 0)), 1e-4);
  buf[o + Word.quat] = q[0];
  buf[o + Word.quat + 1] = q[1];
  buf[o + Word.quat + 2] = q[2];
  buf[o + Word.quat + 3] = q[3];

  if (dust) {
    const before = map.scale * map.scale * columnArea(sx, sy, sz);
    const after = columnArea(buf[o + Word.scale]!, buf[o + Word.scale + 1]!, buf[o + Word.scale + 2]!);
    const ratio = before / Math.max(after, 1e-30);
    if (ratio > DUST_TAU_GAIN_MAX) {
      const grow = Math.sqrt(ratio / DUST_TAU_GAIN_MAX);
      const a = buf[o + Word.scale]!, b = buf[o + Word.scale + 1]!, c = buf[o + Word.scale + 2]!;
      const k3 = a <= b ? (a <= c ? 0 : 2) : b <= c ? 1 : 2;
      for (let k = 0; k < 3; k++) if (k !== k3) buf[o + Word.scale + k] = buf[o + Word.scale + k]! * grow;
    }
    const gain = Math.min(ratio, DUST_TAU_GAIN_MAX) * (map.dustRemaining ?? 1);
    const packed = words[o + Word.spec23]!;
    words[o + Word.spec23] = packHalf2x16AsU32(f16BitsToF32(packed & 0xffff) * gain, f16BitsToF32(packed >>> 16));
  }

  if (tidal > 0 && comp === SplatComponent.DISC) {
    if (tidal > 0.5) words[o + Word.meta] = withComponent(pop, SplatComponent.TIDAL);
    if (archetype === VolumeKind.STELLAR && map.tailAgeYr > 0) {
      const packed = words[o + Word.spec01]!;
      const logAge = f16BitsToF32(packed & 0xffff);
      const logZ = f16BitsToF32(packed >>> 16);
      words[o + Word.spec01] = packHalf2x16AsU32(Math.log10(Math.pow(10, logAge) + Math.min(1, 2 * tidal) * map.tailAgeYr), logZ);
    }
  }
}
