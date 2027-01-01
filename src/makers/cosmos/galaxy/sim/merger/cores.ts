import * as det from '../../../../../core/math/det';
import { slowerFraction } from '../../../../../core/physics/dynamics/friction';
import { MERGER_DT, MERGER_MAX_STEPS, MERGER_FUTURE_TIME, SAT_HALO_EXCESS, MINOR_RATIO } from './settings';
import { clamp, circularSpeed3D, localHaloBaryonDensity } from './dynamics/gravity';
import { mergerInputs } from './inputs';
import { initialOrbit } from './dynamics/orbit';

export function traceCores(inputs: ReturnType<typeof mergerInputs>, orbit: ReturnType<typeof initialOrbit>) {
  const { isolate, q, mStage, mFric } = inputs;
  const { iOrb, jOrb, gals, pairRadialAccelMag, ox, oy, ovx, ovy, t0 } = orbit;
  const MtBary = gals[0].mass + gals[1].mass;
  const muPair = (gals[0].mass * gals[1].mass) / MtBary;
  const w0 = -gals[1].mass / MtBary;
  const w1 = gals[0].mass / MtBary;

  const c0 = [
    w0 * (ox * iOrb[0] + oy * jOrb[0]),
    w0 * (ox * iOrb[1] + oy * jOrb[1]),
    w0 * (ox * iOrb[2] + oy * jOrb[2]),
    w0 * (ovx * iOrb[0] + ovy * jOrb[0]),
    w0 * (ovx * iOrb[1] + ovy * jOrb[1]),
    w0 * (ovx * iOrb[2] + ovy * jOrb[2]),
  ];
  const c1 = [
    w1 * (ox * iOrb[0] + oy * jOrb[0]),
    w1 * (ox * iOrb[1] + oy * jOrb[1]),
    w1 * (ox * iOrb[2] + oy * jOrb[2]),
    w1 * (ovx * iOrb[0] + ovy * jOrb[0]),
    w1 * (ovx * iOrb[1] + ovy * jOrb[1]),
    w1 * (ovx * iOrb[2] + ovy * jOrb[2]),
  ];
  const c0Init = c0.slice();
  const c1Init = c1.slice();

  const stepsChosen = clamp(Math.ceil((mStage + t0) / MERGER_DT), 12, MERGER_MAX_STEPS - 280);
  const stepsFuture = Math.min(Math.ceil(MERGER_FUTURE_TIME / MERGER_DT), MERGER_MAX_STEPS - stepsChosen);
  const totalSteps = stepsChosen + stepsFuture;

  const coreTrackPos = new Float32Array((totalSteps + 1) * 6);
  const coreTrackAcc = new Float32Array((totalSteps + 1) * 6);
  const satHaloShare = new Float32Array(totalSteps + 1);
  let curSatShare = 1.0;
  let nPeri = 0;
  let firstPeriStep = totalSteps + 1;
  const periRadii: number[] = [];
  const apoRadii: number[] = [];
  let prevSep2 = Infinity;
  let prevSep1 = det.hypot(c1[0]! - c0[0]!, c1[1]! - c0[1]!, c1[2]! - c0[2]!);

  const writeCorePos = (k: number): void => {
    const o = k * 6;
    coreTrackPos[o + 0] = c0[0]!;
    coreTrackPos[o + 1] = c0[1]!;
    coreTrackPos[o + 2] = c0[2]!;
    coreTrackPos[o + 3] = c1[0]!;
    coreTrackPos[o + 4] = c1[1]!;
    coreTrackPos[o + 5] = c1[2]!;
    satHaloShare[k] = curSatShare;
  };

  /**
   * Momentum-conserving (`M0 * dv0 + M1 * dv1 === 0`) convolved 3-component core-core gravity
   * + Chandrasekhar (1943) dynamical friction against overlapping dark-matter & baryonic halos!
   */
  const kickCores = (stepK: number, dtStep: number): void => {
    // Isolated reference: no core-core gravity or friction, so each core drifts uniformly.
    if (isolate) return;
    const dx = c1[0]! - c0[0]!;
    const dy = c1[1]! - c0[1]!;
    const dz = c1[2]! - c0[2]!;
    const r = det.hypot(dx, dy, dz);
    const invR = r > 1e-7 ? 1.0 / r : 0.0;
    const fRad = -muPair * pairRadialAccelMag(r) * invR;

    let fx1 = fRad * dx;
    let fy1 = fRad * dy;
    let fz1 = fRad * dz;

    if (mFric > 1e-5) {
      const dvx = c1[3]! - c0[3]!;
      const dvy = c1[4]! - c0[4]!;
      const dvz = c1[5]! - c0[5]!;
      const vRel2 = dvx * dvx + dvy * dvy + dvz * dvz;
      const vRel = Math.sqrt(vRel2);
      if (vRel > 1e-6) {
        const rho0 = localHaloBaryonDensity(gals[0], r, 1.0);
        const rho1 = localHaloBaryonDensity(gals[1], r, curSatShare);
        const vc0 = circularSpeed3D(gals[0], Math.max(r, 0.2));
        const vc1 = circularSpeed3D(gals[1], Math.max(r, 0.2), curSatShare);
        const sigEff = Math.max(0.7071 * det.hypot(vc0, vc1) * 0.75, 0.22);
        const xMax = vRel / (1.41421356 * sigEff);
        const fChand = Math.max(
          slowerFraction(xMax),
          0.02,
        );
        const lnLambda = det.log(1.0 + r / Math.max(0.30 * gals[0].rd, 0.08));
        const mEff1 = gals[1].mass * (1.0 + 0.55 * curSatShare);
        const mEff0 = gals[0].mass * 1.55;
        const dragCoeff =
          4.0 *
          Math.PI *
          mFric *
          0.38 *
          lnLambda *
          (mEff1 * mEff1 * rho0 + mEff0 * mEff0 * rho1 * (q * q)) *
          (fChand / det.pow(vRel2 + 0.28, 1.5));
        const coreMergeDamp =
          nPeri >= 1 && r < 0.42 * gals[0].rd
            ? mFric * 1.45 * gals[1].mass * (1.0 - r / (0.42 * gals[0].rd))
            : 0.0;
        const totDrag = Math.min(dragCoeff + coreMergeDamp, (0.65 * gals[1].mass) / Math.max(dtStep, 1e-4));
        fx1 -= totDrag * dvx;
        fy1 -= totDrag * dvy;
        fz1 -= totDrag * dvz;
      }
    }

    const invM0 = 1.0 / gals[0].mass;
    const invM1 = 1.0 / gals[1].mass;
    const ao = stepK * 6;
    coreTrackAcc[ao + 0] = -fx1 * invM0;
    coreTrackAcc[ao + 1] = -fy1 * invM0;
    coreTrackAcc[ao + 2] = -fz1 * invM0;
    coreTrackAcc[ao + 3] = fx1 * invM1;
    coreTrackAcc[ao + 4] = fy1 * invM1;
    coreTrackAcc[ao + 5] = fz1 * invM1;
    c0[3]! -= fx1 * invM0 * dtStep;
    c0[4]! -= fy1 * invM0 * dtStep;
    c0[5]! -= fz1 * invM0 * dtStep;
    c1[3]! += fx1 * invM1 * dtStep;
    c1[4]! += fy1 * invM1 * dtStep;
    c1[5]! += fz1 * invM1 * dtStep;
  };

  writeCorePos(0);
  kickCores(0, MERGER_DT * 0.5);
  for (let st = 0; st < totalSteps; st++) {
    c0[0]! += c0[3]! * MERGER_DT;
    c0[1]! += c0[4]! * MERGER_DT;
    c0[2]! += c0[5]! * MERGER_DT;
    c1[0]! += c1[3]! * MERGER_DT;
    c1[1]! += c1[4]! * MERGER_DT;
    c1[2]! += c1[5]! * MERGER_DT;

    const curSep = det.hypot(c1[0]! - c0[0]!, c1[1]! - c0[1]!, c1[2]! - c0[2]!);
    if (!isolate && st >= 2 && prevSep1 > 0.12) {
      if (prevSep1 < prevSep2 && prevSep1 <= curSep) {
        if (nPeri === 0) firstPeriStep = st;
        nPeri++;
        periRadii.push(prevSep1);
        curSatShare =
          q < MINOR_RATIO
            ? (1.0 + SAT_HALO_EXCESS * det.pow(0.45, nPeri)) / (1.0 + SAT_HALO_EXCESS)
            : Math.max(0.45, det.pow(0.76, nPeri));
      } else if (prevSep1 > prevSep2 && prevSep1 >= curSep && nPeri >= 1) {
        apoRadii.push(prevSep1);
      }
    }
    prevSep2 = prevSep1;
    prevSep1 = curSep;

    writeCorePos(st + 1);
    kickCores(st + 1, st === totalSteps - 1 ? MERGER_DT * 0.5 : MERGER_DT);
  }
  return {
    MtBary, c0Init, c1Init, stepsChosen, stepsFuture, totalSteps,
    coreTrackPos, coreTrackAcc, satHaloShare, firstPeriStep, periRadii,
    apoRadii
  };
}
