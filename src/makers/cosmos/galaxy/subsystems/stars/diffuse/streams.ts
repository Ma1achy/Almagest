import { VolumeKind } from '../../../types';
import { randF32 } from '../../../../../../core/random/rng';
import { STREAM_PHOTO_STELLAR, STREAM_PHOTO_VARIATION } from '../../../../../../universe/stream/names';
import { SplatComponent } from '../../../types';
import { smoothstep01 } from '../../galaxy-field';
import { boxMullerF32, quatFromTangentAndNormal } from '../../disc/rotation';
import type { stellarPlan } from './allocation';

const ID_STREAMS = 850000;
const ID_OUTER_TAIL = 900000;

export function emitStreams(plan: ReturnType<typeof stellarPlan>) {
  const {
    writer, totalStellarLum1e6LsunR, exactBudgetMode, streamVal, fStreams,
    nStreamMax, p, seed
  } = plan;
  if (nStreamMax > 0 && fStreams > 1e-6 && (exactBudgetMode || streamVal > 1e-4)) {
    const gSt = exactBudgetMode ? 1.0 : Math.pow(streamVal, 0.65);
    const nEff = gSt * nStreamMax;
    const nActive = exactBudgetMode ? nStreamMax : Math.min(nStreamMax, Math.ceil(nEff));
    if (nActive > 0) {
      const orbits = [0, 1].map((q) => {
        const R0 = 2.25 + 1.15 * randF32(seed, STREAM_PHOTO_VARIATION, 840 + q, 0);
        const span = 2.35 + 1.45 * randF32(seed, STREAM_PHOTO_VARIATION, 840 + q, 1);
        const a0 = 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, 840 + q, 2);
        const tilt = 0.28 + 0.55 * randF32(seed, STREAM_PHOTO_VARIATION, 840 + q, 3);
        const mu = Math.cbrt(
          Math.pow(10, -4.1 + 1.15 * randF32(seed, STREAM_PHOTO_VARIATION, 840 + q, 4)),
        );
        return { R0, span, a0, tilt, mu };
      });
      const forceSingle = p.streamCount === 1;
      const wOrb1 = forceSingle ? 0.0 : p.streamCount === 2 ? 1.0 : smoothstep01(0.15, 0.65, streamVal);
      const totStreamLum = totalStellarLum1e6LsunR * fStreams;

      let stWMax = 0.0;
      for (let i = 0; i < nStreamMax; i++) {
        const orbIdx = forceSingle ? 0 : i % 2;
        const tEst = randF32(seed, STREAM_PHOTO_STELLAR, ID_STREAMS + i, 0) * 2.0 - 1.0;
        const endTaper = Math.cos(0.5 * Math.PI * tEst * 0.92);
        stWMax += (orbIdx === 0 ? 1.0 : wOrb1) * endTaper;
      }
      const denomSt = Math.max(stWMax, 1e-8);

      for (let i = 0; i < nActive; i++) {
        const id = ID_STREAMS + i;
        const orbIdx = forceSingle ? 0 : i % 2;
        const orbW = orbIdx === 0 ? 1.0 : wOrb1;
        if (!exactBudgetMode && orbW <= 1e-4) continue;
        const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nEff - i, 0.0), 1.0);
        const orb = orbits[orbIdx]!;
        const t = randF32(seed, STREAM_PHOTO_STELLAR, id, 0) * 2.0 - 1.0;
        const gLat = boxMullerF32(
          randF32(seed, STREAM_PHOTO_STELLAR, id, 1),
          randF32(seed, STREAM_PHOTO_STELLAR, id, 2),
        );
        const gLift = boxMullerF32(
          randF32(seed, STREAM_PHOTO_STELLAR, id, 3),
          randF32(seed, STREAM_PHOTO_STELLAR, id, 4),
        );
        const halfW = Math.max(0.45 * orb.R0 * orb.mu, 0.022);
        const tidalOff = (1.5 * orb.R0 * orb.mu) / Math.cbrt(2.0);
        const ang = orb.a0 + orb.span * 0.55 * t;
        const R =
          orb.R0 +
          Math.sign(t) * Math.min(1.0, Math.abs(t) / 0.14) * tidalOff +
          gLat * halfW * 0.48;
        const yOrb = R * Math.sin(ang);
        const zOrb = gLift * halfW * 0.42;
        const cT = Math.cos(orb.tilt);
        const sT = Math.sin(orb.tilt);
        const wx = R * Math.cos(ang);
        const wy = yOrb * cT - zOrb * sT;
        const wz = yOrb * sT + zOrb * cT;
        const q = quatFromTangentAndNormal(-Math.sin(ang), Math.cos(ang) * cT, Math.cos(ang) * sT);
        const endTaper = Math.cos(0.5 * Math.PI * t * 0.92);
        const lum =
          entrance * ((totStreamLum * Math.max(orbW, exactBudgetMode ? 1e-4 : 0)) / denomSt) * endTaper;

        writer.volumeCell({
          x: wx,
          y: wy,
          z: wz,
          sx: 0.15,
          sy: Math.min(Math.max(halfW * 0.85, 0.020), 0.042),
          sz: Math.min(Math.max(halfW * 0.72, 0.018), 0.036),
          qx: q[0],
          qy: q[1],
          qz: q[2],
          qw: q[3],
          lum1e6Lsun: lum,
          u0: 9.78,
          u1: -0.92,
          tauV0: 0,
          microDetail: 0,
          dustOrNeb: 0,
          clsId: 0,
          component: SplatComponent.STREAM,
          archetype: VolumeKind.STELLAR,
          seedId: id,
        });
      }
    }
  }
}

export function emitTail(plan: ReturnType<typeof stellarPlan>) {
  const {
    writer, ctx, totalStellarLum1e6LsunR, exactBudgetMode, tailVal,
    fOuterTail, nTailMax, seed
  } = plan;
  if (nTailMax > 0 && fOuterTail > 1e-6 && (exactBudgetMode || tailVal > 1e-4)) {
    const gTl = exactBudgetMode ? 1.0 : Math.pow(tailVal, 0.65);
    const nEff = gTl * nTailMax;
    const nActive = exactBudgetMode ? nTailMax : Math.min(nTailMax, Math.ceil(nEff));
    const tailStartAng = 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_VARIATION, 920, 0);
    const lumEach = (totalStellarLum1e6LsunR * fOuterTail) / Math.max(nTailMax, 1);
    for (let i = 0; i < nActive; i++) {
      const id = ID_OUTER_TAIL + i;
      const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nEff - i, 0.0), 1.0);
      const fj = randF32(seed, STREAM_PHOTO_STELLAR, id, 0);
      const gLat = boxMullerF32(
        randF32(seed, STREAM_PHOTO_STELLAR, id, 1),
        randF32(seed, STREAM_PHOTO_STELLAR, id, 2),
      );
      const R3 = 2.05 + 2.95 * fj;
      const t3 = tailStartAng + ctx.winding * 1.65 * fj;
      const wx = R3 * Math.cos(t3) + gLat * 0.11 * (0.4 + fj);
      const wy = R3 * Math.sin(t3) + 0.55 * fj * fj + gLat * 0.11 * (0.4 + fj);
      const wz = 0.38 * fj * (1.1 - 0.4 * fj) + gLat * 0.05;
      const q = quatFromTangentAndNormal(-Math.sin(t3), Math.cos(t3) + 0.35 * fj, 0.15);

      writer.volumeCell({
        x: wx,
        y: wy,
        z: wz,
        sx: 0.19 + 0.12 * fj,
        sy: 0.080 + 0.045 * fj,
        sz: 0.050,
        qx: q[0],
        qy: q[1],
        qz: q[2],
        qw: q[3],
        lum1e6Lsun: entrance * lumEach * (1.25 - 0.65 * fj),
        u0: 8.75 + 0.85 * fj,
        u1: -0.28,
        tauV0: 0,
        microDetail: 0,
        dustOrNeb: 0,
        clsId: 1,
        component: SplatComponent.TIDAL,
        archetype: VolumeKind.STELLAR,
        seedId: id,
      });
    }
  }
}
