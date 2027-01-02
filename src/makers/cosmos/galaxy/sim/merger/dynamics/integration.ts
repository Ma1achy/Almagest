import * as det from '../../../../../../core/math/det';
import { MERGER_DT } from '../settings';
import { accelFromGalaxy3D } from './gravity';
import type { MergerRun } from '../records';

export function tracerSteps({ inputs, orbit, cores, tracers }: MergerRun) {
  const { isolate } = inputs;
  const { gals } = orbit;
  const { coreTrackPos, coreTrackAcc, satHaloShare } = cores;
  const { nRefRings, nTracers, xs, vs, galArr, roleArr, refX, refV, refGal, refPhase, refPrevAng } = tracers;
  const refAcc: [number, number, number] = [0, 0, 0];
  const kickRef = (hStep: number): void => {
    for (let k = 0; k < nRefRings; k++) {
      const G = gals[refGal[k]! as 0 | 1];
      accelFromGalaxy3D(G, refX[k * 3]!, refX[k * 3 + 1]!, refX[k * 3 + 2]!, 1.0, refAcc);
      refV[k * 3] = refV[k * 3]! + refAcc[0] * hStep;
      refV[k * 3 + 1] = refV[k * 3 + 1]! + refAcc[1] * hStep;
      refV[k * 3 + 2] = refV[k * 3 + 2]! + refAcc[2] * hStep;
    }
  };
  const driftRef = (): void => {
    for (let k = 0; k < nRefRings; k++) {
      const G = gals[refGal[k]! as 0 | 1];
      for (let a = 0; a < 3; a++) refX[k * 3 + a] = refX[k * 3 + a]! + refV[k * 3 + a]! * MERGER_DT;
      const x = refX[k * 3]!, y = refX[k * 3 + 1]!, z = refX[k * 3 + 2]!;
      const ang = det.atan2(
        x * G.e2[0] + y * G.e2[1] + z * G.e2[2],
        x * G.e1[0] + y * G.e1[1] + z * G.e1[2],
      );
      let d = ang - refPrevAng[k]!;
      if (d > Math.PI) d -= 2.0 * Math.PI;
      else if (d < -Math.PI) d += 2.0 * Math.PI;
      refPhase[k] = refPhase[k]! + d;
      refPrevAng[k] = ang;
    }
  };

  const a0Out: [number, number, number] = [0, 0, 0];
  const a1Out: [number, number, number] = [0, 0, 0];

  const kickTracers = (stepK: number, hStep: number): void => {
    const co = stepK * 6;
    const c0x = coreTrackPos[co + 0]!, c0y = coreTrackPos[co + 1]!, c0z = coreTrackPos[co + 2]!;
    const c1x = coreTrackPos[co + 3]!, c1y = coreTrackPos[co + 4]!, c1z = coreTrackPos[co + 5]!;
    const wSat = satHaloShare[stepK]!;

    // Exact Toomre & Toomre (1972) host-core indirect tidal consistency:
    // Guarantees `d^2x/dt^2 === d^2c_g/dt^2` at `x = c_g` (eliminating fictitious core-sloshing when Chandrasekhar
    // friction brakes the halos!), smoothly handing off (`1 / (1 + (r / 1.35 r_max)^4)`) to pure inertial gravity in outer tails!
    accelFromGalaxy3D(gals[1], c0x - c1x, c0y - c1y, c0z - c1z, wSat, a0Out);
    accelFromGalaxy3D(gals[0], c1x - c0x, c1y - c0y, c1z - c0z, 1.0, a1Out);
    const ind0x = coreTrackAcc[co + 0]! - a0Out[0];
    const ind0y = coreTrackAcc[co + 1]! - a0Out[1];
    const ind0z = coreTrackAcc[co + 2]! - a0Out[2];
    const ind1x = coreTrackAcc[co + 3]! - a1Out[0];
    const ind1y = coreTrackAcc[co + 4]! - a1Out[1];
    const ind1z = coreTrackAcc[co + 5]! - a1Out[2];
    const invBindR20 = 1.0 / det.whole(1.35 * gals[0].rmax, 2);
    const invBindR21 = 1.0 / det.whole(1.35 * gals[1].rmax, 2);

    for (let i = 0; i < nTracers; i++) {
      const o = i * 3;
      const x = xs[o + 0]!;
      const y = xs[o + 1]!;
      const z = xs[o + 2]!;

      const dx0 = x - c0x, dy0 = y - c0y, dz0 = z - c0z;
      const dx1 = x - c1x, dy1 = y - c1y, dz1 = z - c1z;
      accelFromGalaxy3D(gals[0], dx0, dy0, dz0, 1.0, a0Out);
      accelFromGalaxy3D(gals[1], dx1, dy1, dz1, wSat, a1Out);

      const isG1 = galArr[i] === 1;
      if (isolate) {
        const own = isG1 ? a1Out : a0Out;
        vs[o + 0] = vs[o + 0]! + own[0] * hStep;
        vs[o + 1] = vs[o + 1]! + own[1] * hStep;
        vs[o + 2] = vs[o + 2]! + own[2] * hStep;
        continue;
      }
      const u2Bind = isG1
        ? (dx1 * dx1 + dy1 * dy1 + dz1 * dz1) * invBindR21
        : (dx0 * dx0 + dy0 * dy0 + dz0 * dz0) * invBindR20;
      const wBind = 1.0 / (1.0 + u2Bind * u2Bind);
      const ax = a0Out[0] + a1Out[0] + wBind * (isG1 ? ind1x : ind0x);
      const ay = a0Out[1] + a1Out[1] + wBind * (isG1 ? ind1y : ind0y);
      const az = a0Out[2] + a1Out[2] + wBind * (isG1 ? ind1z : ind0z);

      let vx = vs[o + 0]! + ax * hStep;
      let vy = vs[o + 1]! + ay * hStep;
      let vz = vs[o + 2]! + az * hStep;

      if (roleArr[i] === 3) {
        const d02 = (x - c0x) * (x - c0x) + (y - c0y) * (y - c0y) + (z - c0z) * (z - c0z);
        const d12 = (x - c1x) * (x - c1x) + (y - c1y) * (y - c1y) + (z - c1z) * (z - c1z);
        const G = d12 < d02 ? gals[1] : gals[0];
        const dMin = Math.sqrt(Math.min(d02, d12));
        if (dMin < G.rmax * 1.15) {
          const pc = Math.max(0, stepK - 1) * 6 + (d12 < d02 ? 3 : 0);
          const cc = co + (d12 < d02 ? 3 : 0);
          const invDt = stepK > 0 ? 1.0 / MERGER_DT : 0.0;
          const vCoreN =
            ((coreTrackPos[cc]! - coreTrackPos[pc]!) * G.n[0] +
              (coreTrackPos[cc + 1]! - coreTrackPos[pc + 1]!) * G.n[1] +
              (coreTrackPos[cc + 2]! - coreTrackPos[pc + 2]!) * G.n[2]) *
            invDt;
          const vnRel = vx * G.n[0] + vy * G.n[1] + vz * G.n[2] - vCoreN;
          const dampZ = 1.0 - Math.min(0.45 * hStep, 0.12);
          const dvN = vnRel * (dampZ - 1.0);
          vx += dvN * G.n[0];
          vy += dvN * G.n[1];
          vz += dvN * G.n[2];
        }
      }

      vs[o + 0] = vx;
      vs[o + 1] = vy;
      vs[o + 2] = vz;
    }
  };
  return { kickRef, driftRef, kickTracers };
}
