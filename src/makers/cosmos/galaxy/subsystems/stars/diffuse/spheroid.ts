import { VolumeKind } from '../../../types';
import { randF32 } from '../../../../../../core/random/rng';
import { STREAM_PHOTO_STELLAR } from '../../../../../../universe/stream/names';
import { SplatComponent } from '../../../types';
import { smoothstep01 } from '../../galaxy-field';
import { boxMullerF32 } from '../../disc/rotation';
import type { SplatBufferWriter } from '../../writer';
import { solveSersicMge15 } from './profile';
import type { stellarPlan } from './allocation';

export function sampleSpheroid(opts: {
  writer: SplatBufferWriter;
  seed: number;
  idBase: number;
  nSplats: number;
  totalLum: number;
  cx: number;
  cy: number;
  cz: number;
  rEff: number;
  sersicN: number;
  qFlat: number;
  prolate: boolean;
  coreBreak: number;
  baseAngleRad: number;
  twistDeg: number;
  bpPeanut?: number;
  component: number;
}): void {
  const {
    writer,
    seed,
    idBase,
    nSplats,
    totalLum,
    cx,
    cy,
    cz,
    rEff,
    sersicN,
    qFlat,
    prolate,
    coreBreak,
    baseAngleRad,
    twistDeg,
    component,
  } = opts;
  const bp = opts.bpPeanut ?? 0;
  if (nSplats <= 0 || totalLum <= 1e-10) return;

  const shells = solveSersicMge15(sersicN, rEff, coreBreak);
  const K = shells.length;
  const counts = new Int32Array(K);
  for (let i = 0; i < nSplats; i++) {
    const k = i < K ? (i + 10) % K :
      Math.min(K - 1, Math.floor(K * Math.sqrt((i - K + .5) / (nSplats - K))));
    counts[k]!++;
  }

  let activeLumFrac = 0.0;
  for (let k = 0; k < K; k++) {
    if (counts[k]! > 0) activeLumFrac += shells[k]!.lumFrac;
  }
  const lumNorm = 1.0 / Math.max(activeLumFrac, 1e-12);
  for (let k = 0; k < K; k++) {
    const m = counts[k]!;
    if (m <= 0) continue;
    const sh = shells[k]!;
    const shellLum = totalLum * sh.lumFrac * lumNorm;
    const lumEach = shellLum / m;

    const qClamped = Math.min(Math.max(qFlat, 0.22), 1.0);
    const axA = sh.sigma;
    const axB = prolate ? sh.sigma * qClamped : sh.sigma * (0.92 + 0.08 * qClamped);
    const axC = prolate ? sh.sigma * qClamped * 0.96 : sh.sigma * qClamped;

    const twistRad = ((twistDeg * (k / Math.max(K - 1, 1) - 0.35)) * Math.PI) / 180;
    const paShell = baseAngleRad + twistRad;
    const cPa = Math.cos(paShell);
    const sPa = Math.sin(paShell);
    const beta = m < 8 ? 0.84 : m < 24 ? 0.72 : 0.62;
    const posStd = Math.sqrt(Math.max(1.0 - beta * beta, 0.0));
    const rawOff = new Float64Array(m * 3);

    for (let j = 0; j < m; j++) {
      if (j % 2 === 1) {
        rawOff[j * 3 + 0] = -rawOff[(j - 1) * 3 + 0]!;
        rawOff[j * 3 + 1] = -rawOff[(j - 1) * 3 + 1]!;
        rawOff[j * 3 + 2] = -rawOff[(j - 1) * 3 + 2]!;
      } else if (j === m - 1) {
        rawOff[j * 3 + 0] = 0;
        rawOff[j * 3 + 1] = 0;
        rawOff[j * 3 + 2] = 0;
      } else {
        const sId = idBase + k * 512 + j;
        rawOff[j * 3 + 0] = boxMullerF32(
          randF32(seed, STREAM_PHOTO_STELLAR, sId, 0),
          randF32(seed, STREAM_PHOTO_STELLAR, sId, 1),
        );
        rawOff[j * 3 + 1] = boxMullerF32(
          randF32(seed, STREAM_PHOTO_STELLAR, sId, 2),
          randF32(seed, STREAM_PHOTO_STELLAR, sId, 3),
        );
        rawOff[j * 3 + 2] = boxMullerF32(
          randF32(seed, STREAM_PHOTO_STELLAR, sId, 4),
          randF32(seed, STREAM_PHOTO_STELLAR, sId, 5),
        );
      }
    }

    let vx = 0;
    let vy = 0;
    let vz = 0;
    for (let j = 0; j < m; j++) {
      vx += rawOff[j * 3 + 0]! * rawOff[j * 3 + 0]!;
      vy += rawOff[j * 3 + 1]! * rawOff[j * 3 + 1]!;
      vz += rawOff[j * 3 + 2]! * rawOff[j * 3 + 2]!;
    }
    const nx = posStd / Math.max(Math.sqrt(vx / m), 0.35);
    const ny = posStd / Math.max(Math.sqrt(vy / m), 0.35);
    const nz = posStd / Math.max(Math.sqrt(vz / m), 0.35);

    const bpGate = bp > 1e-3 ? bp * Math.exp(-Math.pow(sh.sigma / Math.max(1.35 * rEff, 0.12), 2)) : 0.0;

    for (let j = 0; j < m; j++) {
      const id = idBase + k * 512 + j;

      const lx = rawOff[j * 3 + 0]! * nx * axA;
      const ly = rawOff[j * 3 + 1]! * ny * axB;
      let lz = rawOff[j * 3 + 2]! * nz * axC;
      if (bpGate > 1e-4) {
        const xb = Math.abs(lx) / Math.max(0.55 * rEff, 0.08);
        const lobe = bpGate * xb * xb * Math.exp(-0.55 * xb * xb);
        lz = lz * (1.0 + 0.55 * lobe);
      }
      const wx = cx + cPa * lx - sPa * ly;
      const wy = cy + sPa * lx + cPa * ly;
      const wz = cz + lz;
      writer.population({
        x: wx, y: wy, z: wz, lum1e6Lsun: lumEach,
        u0: 10, u1: 0, tauV0: 0, microDetail: 0, dustOrNeb: 0,
        clsId: 0, component, archetype: VolumeKind.STELLAR, seedId: id,
      }, Math.max(.003, sh.sigma / Math.cbrt(m)));
    }
  }
}

const ID_BULGE = 0;
const ID_HALO = 100000;

export function emitSpheroids(plan: ReturnType<typeof stellarPlan>) {
  const { writer, ctx, totalStellarLum1e6LsunR, wBulge, wHalo, nBulge, nHalo, p, seed } = plan;
  if (nBulge > 0 && wBulge > 1e-6) {
    const rEff = Math.max(p.bulgeSize * (1.0 + 0.45 * ctx.wEllip), 0.06);
    sampleSpheroid({
      writer,
      seed,
      idBase: ID_BULGE,
      nSplats: nBulge,
      totalLum: totalStellarLum1e6LsunR * wBulge,
      cx: 0,
      cy: 0,
      cz: 0,
      rEff,
      sersicN: p.sersicN,
      qFlat: p.bulgeFlat,
      prolate: Boolean(p.prolate),
      coreBreak: p.coreBreak ?? 0,
      baseAngleRad: ctx.barAngleRad,
      twistDeg: p.isophoteTwistDeg ?? 0,
      bpPeanut: (p.bpPseudobulge ?? 0) * (1.0 - 0.65 * ctx.wBar),
      component: SplatComponent.BULGE,
    });
  }

  if (nHalo > 0 && wHalo > 1e-6) {
    const wIcl = smoothstep01(0.0, 0.65, p.gcSwarm ?? 0);
    sampleSpheroid({
      writer,
      seed: (seed ^ 0x9e3779b9) >>> 0,
      idBase: ID_HALO,
      nSplats: nHalo,
      totalLum: totalStellarLum1e6LsunR * wHalo,
      cx: 0,
      cy: 0,
      cz: 0,
      rEff: 1.75 + 0.90 * wIcl,
      sersicN: 1.6 + 0.80 * wIcl,
      qFlat: Math.max(p.bulgeFlat * 0.95, 0.52),
      prolate: Boolean(p.prolate),
      coreBreak: 0.25,
      baseAngleRad: ctx.barAngleRad + 0.18,
      twistDeg: (p.isophoteTwistDeg ?? 0) * 0.5,
      component: SplatComponent.HALO,
    });
  }
}
