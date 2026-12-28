import { VolumeKind } from '../../../types';
import { randF32 } from '../../../../../../core/random/rng';
import { STREAM_PHOTO_STELLAR } from '../../../../../../universe/stream/names';
import { SplatComponent } from '../../../types';
import { BAR_TIP_R, smoothstep01 } from '../../galaxy-field';
import { boxMullerF32, quatFromTangentAndNormal } from '../../disc/rotation';
import { evalDiscWarpZ } from '../../disc/warp';
import { evalTngStellarPopulation } from '../../disc/features';
import type { stellarPlan } from './allocation';

const ID_RING = 300000;

export function emitRings(plan: ReturnType<typeof stellarPlan>) {
  let {
    writer, ctx, totalStellarLum1e6LsunR, exactBudgetMode, barVal,
    innerRing, outerRing, nuclearRing, ringVal, wRing, discMass, nRingMax,
    p, seed, stellarML
  } = plan;
  if (nRingMax > 0 && wRing > 1e-6 && (exactBudgetMode || ringVal > 1e-4)) {
    const gRing = 1;
    const nRingEff = gRing * nRingMax;
    const nRingActive = exactBudgetMode ? nRingMax : Math.min(nRingMax, Math.ceil(nRingEff));
    if (nRingActive > 0) {
      const rBarRef = Math.max(p.barLen, 0.25) * BAR_TIP_R;
      const rInnerBase = 0.38 * (1.0 - ctx.wBar) + ctx.wBar * Math.max(p.ringR, rBarRef);
      const rInnerSmooth = Math.max(p.ringR, 0.28) * (1.0 - ctx.wBar) + rInnerBase * ctx.wBar;
      const resonances = !p.unrestricted && barVal > 0 ? ctx.rings : null;
      const slots = Math.min(8, Math.max(1, Math.ceil(p.nRings)));
      const slot = (i: number) => p.unrestricted ? smoothstep01(i % slots, i % slots + 1, p.nRings) : i % 3 === 2 ? .78 * outerRing :
        i % 9 === 1 ? .7 * nuclearRing : 1.12 * innerRing;
      const cB = Math.cos(ctx.barAngleRad);
      const sB = Math.sin(ctx.barAngleRad);
      const isR1Perp = (seed & 1) === 0;
      const totRingLum = totalStellarLum1e6LsunR * wRing;

      let ringWActive = 0.0;
      for (let i = 0; i < nRingActive; i++) {
        const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nRingEff - i, 0.0), 1.0);
        ringWActive += entrance * slot(i);
      }
      const denomRing = Math.max(ringWActive, 1e-12);

      for (let i = 0; i < nRingActive; i++) {
        const id = ID_RING + i;
        const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nRingEff - i, 0.0), 1.0);
        const lum = entrance * totRingLum * slot(i) / denomRing;
        if (lum <= 1e-9) continue;
        const outer = !p.unrestricted && i % 3 === 2;
        const nucleus = !p.unrestricted && i % 9 === 1;
        const rMajor = nucleus ? (resonances?.x2 ?? .17 * rBarRef) : outer
          ? (resonances?.outer ?? Math.min(rInnerSmooth * 2.19, 3.25))
          : (resonances?.inner ?? rInnerSmooth * (p.unrestricted ? 1 + .52 * (i % slots) : 1));
        const qAxis = outer ? 0.82 : 1.0 - 0.12 * ctx.wBar;
        const aEll = outer && isR1Perp ? rMajor * qAxis : rMajor;
        const bEll = outer && isR1Perp ? rMajor : rMajor * qAxis;

        const th = 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_STELLAR, id, 0);
        const gR = boxMullerF32(
          randF32(seed, STREAM_PHOTO_STELLAR, id, 1),
          randF32(seed, STREAM_PHOTO_STELLAR, id, 2),
        );
        const gZ = boxMullerF32(
          randF32(seed, STREAM_PHOTO_STELLAR, id, 3),
          randF32(seed, STREAM_PHOTO_STELLAR, id, 4),
        );
        const radSpread = 1.0 + gR * (outer ? 0.055 : 0.062);
        const lx = aEll * radSpread * Math.cos(th);
        const ly = bEll * radSpread * Math.sin(th);
        const x = cB * lx - sB * ly;
        const y = sB * lx + cB * ly;
        const r = Math.hypot(x, y);
        const phi = Math.atan2(y, x);
        const hzRing = Math.max(p.thick * 0.46, 0.015);
        const z = evalDiscWarpZ(ctx, r, phi) + gZ * hzRing;

        const ltx = -aEll * Math.sin(th);
        const lty = bEll * Math.cos(th);
        const qT = quatFromTangentAndNormal(cB * ltx - sB * lty, sB * ltx + cB * lty, 0);
        const [logAge, logZ] = evalTngStellarPopulation(
          ctx,
          r,
          Math.abs(gZ) * p.thick,
          outer ? 0.45 : 0.68,
          randF32(seed, STREAM_PHOTO_STELLAR, id, 5),
        );

        discMass -= lum * stellarML(logAge, logZ) / totalStellarLum1e6LsunR;
        writer.volumeCell({
          x,
          y,
          z,
          sx: (nucleus ? .052 : .118) * Math.sqrt(rMajor),
          sy: 0.052 * Math.sqrt(rMajor),
          sz: hzRing,
          qx: qT[0],
          qy: qT[1],
          qz: qT[2],
          qw: qT[3],
          lum1e6Lsun: lum,
          u0: logAge,
          u1: logZ,
          tauV0: 0,
          microDetail: 0,
          dustOrNeb: 0,
          clsId: 1,
          component: SplatComponent.RING,
          archetype: VolumeKind.STELLAR,
          seedId: id,
        });
      }
    }
  }
  return discMass;
}
