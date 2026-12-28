import { randF32 } from '../../../../../../core/random/rng';
import { STREAM_PHOTO_STELLAR, STREAM_PHOTO_VARIATION } from '../../../../../../universe/stream/names';
import { SplatArchetype, SplatComponent } from '../../../types';
import { quatFromTangentAndNormal } from '../../disc/rotation';
import type { stellarPlan } from './allocation';

const ID_JET = 700000;

export function emitJet(plan: ReturnType<typeof stellarPlan>) {
  const {
    writer, ctx, totalStellarLum1e6LsunR, exactBudgetMode, jetVal,
    fJet, nJetMax, p, seed
  } = plan;
  if (nJetMax > 0 && fJet > 1e-6 && (exactBudgetMode || jetVal > 1e-4)) {
    const gJet = exactBudgetMode ? 1.0 : Math.pow(jetVal, 0.60);
    const nEff = gJet * nJetMax;
    const nActive = exactBudgetMode ? nJetMax : Math.min(nJetMax, Math.ceil(nEff));
    if (nActive > 0) {
      const totJetLum = totalStellarLum1e6LsunR * fJet;
      const azJet = randF32(seed, STREAM_PHOTO_VARIATION, 800, 0) * Math.PI * 2.0;
      const tiltJet = ((p.jetTiltDeg ?? 18) * Math.PI) / 180;
      const dx = Math.sin(tiltJet) * Math.cos(azJet);
      const dy = Math.sin(tiltJet) * Math.sin(azJet);
      const dz = Math.cos(tiltJet);
      const e1x = -Math.sin(azJet);
      const e1y = Math.cos(azJet);
      const e1z = 0;
      const e2x = dy * e1z - dz * e1y;
      const e2y = dz * e1x - dx * e1z;
      const e2z = dx * e1y - dy * e1x;
      const jetLenBase = 1.55 + 1.40 * ctx.wEllip;
      const jetLen = jetLenBase * (0.22 + 0.98 * Math.pow(jetVal, 0.58));
      // source: M87 shock knots HST-1, D, E/F, Knot A, B, C
      const knotFracs = [0.07, 0.21, 0.36, 0.52, 0.65, 0.77];

      let jWMaxSum = 0.0;
      const jRecs = new Float32Array(nActive * 8);

      for (let i = 0; i < nJetMax; i++) {
        const id = ID_JET + i;
        const isLobe = i % 5 === 4;
        const isCounter = !isLobe && i % 5 === 3;
        const sgn = isLobe ? (i % 2 === 0 ? 1.0 : -1.0) : isCounter ? -1.0 : 1.0;
        const u1 = randF32(seed, STREAM_PHOTO_STELLAR, id, 0);
        const u2 = randF32(seed, STREAM_PHOTO_STELLAR, id, 1);
        const u3 = randF32(seed, STREAM_PHOTO_STELLAR, id, 2);

        const kIdx = i % knotFracs.length;
        const isKnot = !isLobe && !isCounter && i % 4 === 0;
        const t = isLobe
          ? 0.80 + 0.36 * u1
          : isKnot
            ? knotFracs[kIdx]! + (u1 - 0.5) * 0.024
            : 0.04 + 0.82 * Math.pow(u1, 0.86);

        const knotBoost = isKnot ? (kIdx === 0 ? 3.4 : kIdx === 3 ? 3.8 : 2.3) : 1.0;
        const w = isLobe
          ? 0.42 * (1.15 - 0.4 * (t - 0.8))
          : (isCounter ? 0.012 : 1.0) * knotBoost * (0.72 + 0.85 * (1.0 - 0.55 * t));
        jWMaxSum += w;

        if (i < nActive) {
          const rho = isLobe
            ? 0.16 + 0.24 * (t - 0.78)
            : isKnot
              ? kIdx === 0
                ? 0.010
                : 0.016 + 0.022 * t
              : 0.013 + 0.042 * t + 0.14 * Math.pow(t, 4);
          const helixAng = u2 * Math.PI * 2.0 + 4.8 * t;
          const rad = rho * jetLen * Math.sqrt(u3);
          const bend = 0.11 * jetLen * Math.pow(Math.max(t - 0.5, 0), 2.4);
          const x =
            sgn * dx * t * jetLen +
            (e1x * Math.cos(helixAng) + e2x * Math.sin(helixAng)) * rad +
            e1x * bend;
          const y =
            sgn * dy * t * jetLen +
            (e1y * Math.cos(helixAng) + e2y * Math.sin(helixAng)) * rad +
            e1y * bend;
          const z =
            sgn * dz * t * jetLen +
            (e1z * Math.cos(helixAng) + e2z * Math.sin(helixAng)) * rad +
            e2z * bend * 0.5;

          const o = i * 8;
          jRecs[o + 0] = x;
          jRecs[o + 1] = y;
          jRecs[o + 2] = z;
          jRecs[o + 3] = isLobe
            ? 0.16 * Math.max(jetLen * 0.45, 0.5)
            : isKnot
              ? kIdx === 0
                ? 0.018
                : 0.042
              : 0.085 + 0.09 * Math.pow(t, 3);
          jRecs[o + 4] = isLobe
            ? 0.13 * Math.max(jetLen * 0.45, 0.5)
            : isKnot
              ? kIdx === 0
                ? 0.012
                : 0.022
              : 0.018 + 0.075 * Math.pow(t, 4);
          jRecs[o + 5] = sgn;
          jRecs[o + 6] = w;
          jRecs[o + 7] = isLobe ? 7.15 : 6.40;
        }
      }

      const denomJ = Math.max(jWMaxSum, 1e-12);
      for (let i = 0; i < nActive; i++) {
        const o = i * 8;
        const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nEff - i, 0.0), 1.0);
        const lum = entrance * ((totJetLum * (jRecs[o + 6] ?? 1)) / denomJ);
        if (lum <= 1e-9) continue;
        const sgn = jRecs[o + 5] ?? 1;
        const qJ = quatFromTangentAndNormal(sgn * dx, sgn * dy, sgn * dz, e1x, e1y, e1z);
        writer.emit({
          x: jRecs[o + 0] ?? 0,
          y: jRecs[o + 1] ?? 0,
          z: jRecs[o + 2] ?? 0,
          sx: jRecs[o + 3] ?? 0.07,
          sy: jRecs[o + 4] ?? 0.025,
          sz: jRecs[o + 4] ?? 0.025,
          qx: qJ[0],
          qy: qJ[1],
          qz: qJ[2],
          qw: qJ[3],
          lum1e6Lsun: lum,
          u0: jRecs[o + 7] ?? 6.42,
          u1: -0.45,
          tauV0: 0,
          microDetail: 0.95,
          dustOrNeb: 0.06,
          clsId: 2,
          component: SplatComponent.HALO,
          archetype: SplatArchetype.AGN_OUTFLOW,
          seedId: ID_JET + i,
        });
      }
    }
  }
}
