import * as det from '../../../../../../core/math/det';
import { HASH_GRID_N, HASH_GRID_SPAN, MERGER_SFR_ENHANCEMENT_CAP, GAS_DEPLETION_TIME_MYR, SHOCK_RATE_SCALE } from '../settings';
import type { MergerRun } from '../records';

// source: Privon et al. (2013), Antennae first pericentre to coalescence takes 330 Myr for 3.84 simulation units.
export const MERGER_TIME_UNIT_MYR = 330 / 3.84;

export function sfrEnhancementFromShock(rate: number): number {
  return 1.0 + (MERGER_SFR_ENHANCEMENT_CAP - 1.0) * det.tanh(Math.max(rate, 0.0) / SHOCK_RATE_SCALE);
}

export function gasCollisions({ inputs, orbit, cores, tracers }: MergerRun) {
  const { isolate, q } = inputs;
  const { gals } = orbit;
  const { coreTrackPos, firstPeriStep } = cores;
  const { xs, vs, galArr, nGasTotal, gasStart, gasShock, gasDens } = tracers;
  let curShockRate = 0.0;
  let excessGasConsumed = 0.0;
  const nCells = HASH_GRID_N * HASH_GRID_N * HASH_GRID_N;
  const cellHead = new Int32Array(nCells);
  const nextGas = new Int32Array(Math.max(nGasTotal, 1));
  const cellMass = new Float32Array(nCells);
  const cellComX = new Float32Array(nCells);
  const cellComY = new Float32Array(nCells);
  const cellComZ = new Float32Array(nCells);
  cellHead.fill(-1);
  const touched = new Int32Array(Math.max(nGasTotal, 1));
  let nTouched = 0;

  const runCollisionalGasAndTailSelfGravity = (stepK: number, dtColl: number): void => {
    if (nGasTotal <= 0) return;
    const co = stepK * 6;
    const c0x = coreTrackPos[co + 0]!, c0y = coreTrackPos[co + 1]!, c0z = coreTrackPos[co + 2]!;
    const c1x = coreTrackPos[co + 3]!, c1y = coreTrackPos[co + 4]!, c1z = coreTrackPos[co + 5]!;
    const pairSep = det.hypot(c1x - c0x, c1y - c0y, c1z - c0z);
    const tidalActive =
      !isolate && (stepK >= firstPeriStep || pairSep < 1.85 * (gals[0].rd + gals[1].rd) * 1.35);
    const midBx = 0.5 * (c0x + c1x);
    const midBy = 0.5 * (c0y + c1y);
    const midBz = 0.5 * (c0z + c1z);

    for (let k = 0; k < nTouched; k++) {
      const cid = touched[k]!;
      cellHead[cid] = -1;
      cellMass[cid] = 0;
      cellComX[cid] = 0;
      cellComY[cid] = 0;
      cellComZ[cid] = 0;
    }
    nTouched = 0;

    const invCell = HASH_GRID_N / (2.0 * HASH_GRID_SPAN);
    const hColl = 0.22;
    const hColl2 = hColl * hColl;

    const decay = det.exp(-dtColl / 0.88);
    for (let g = 0; g < nGasTotal; g++) {
      gasShock[g] = gasShock[g]! * decay;
      gasDens[g] = 1.0;

      const idx = gasStart + g;
      const o = idx * 3;
      const gx = Math.floor((xs[o]! - midBx + HASH_GRID_SPAN) * invCell);
      const gy = Math.floor((xs[o + 1]! - midBy + HASH_GRID_SPAN) * invCell);
      const gz = Math.floor((xs[o + 2]! - midBz + HASH_GRID_SPAN) * invCell);
      if (gx >= 0 && gx < HASH_GRID_N && gy >= 0 && gy < HASH_GRID_N && gz >= 0 && gz < HASH_GRID_N) {
        const cid = (gz * HASH_GRID_N + gy) * HASH_GRID_N + gx;
        if (cellHead[cid] === -1) touched[nTouched++] = cid;
        nextGas[g] = cellHead[cid]!;
        cellHead[cid] = g;
        const mG = galArr[idx] === 0 ? 1.0 : q;
        cellMass[cid] = cellMass[cid]! + mG;
        cellComX[cid] = cellComX[cid]! + mG * xs[o]!;
        cellComY[cid] = cellComY[cid]! + mG * xs[o + 1]!;
        cellComZ[cid] = cellComZ[cid]! + mG * xs[o + 2]!;
      } else {
        nextGas[g] = -1;
      }
    }

    let stepShockEnergy = 0.0;
    let nuclearGasCount = 0;

    for (let g = 0; g < nGasTotal; g++) {
      const idxI = gasStart + g;
      const oi = idxI * 3;
      const xi = xs[oi]!, yi = xs[oi + 1]!, zi = xs[oi + 2]!;
      const galI = galArr[idxI]!;
      const mI = galI === 0 ? 1.0 : q;

      const dCoreI =
        galI === 0
          ? det.hypot(xi - c0x, yi - c0y, zi - c0z)
          : det.hypot(xi - c1x, yi - c1y, zi - c1z);
      if (dCoreI < 0.24 * gals[galI]!.rd) {
        nuclearGasCount++;
      }

      const gx = Math.floor((xi - midBx + HASH_GRID_SPAN) * invCell);
      const gy = Math.floor((yi - midBy + HASH_GRID_SPAN) * invCell);
      const gz = Math.floor((zi - midBz + HASH_GRID_SPAN) * invCell);
      if (gx < 1 || gx >= HASH_GRID_N - 1 || gy < 1 || gy >= HASH_GRID_N - 1 || gz < 1 || gz >= HASH_GRID_N - 1) {
        continue;
      }

      let localNeighbors = 0.0;
      let sgAx = 0.0, sgAy = 0.0, sgAz = 0.0;
      const isOuterTail = dCoreI > 1.35 * gals[galI]!.rd;

      for (let dz = -1; dz <= 1; dz++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const cid = ((gz + dz) * HASH_GRID_N + (gy + dy)) * HASH_GRID_N + (gx + dx);
            const cM = cellMass[cid]!;
            if (isOuterTail && cM > 2.5 * mI) {
              const cmx = cellComX[cid]! / cM - xi;
              const cmy = cellComY[cid]! / cM - yi;
              const cmz = cellComZ[cid]! / cM - zi;
              const d2c = cmx * cmx + cmy * cmy + cmz * cmz + 0.025;
              const fSg = (0.0042 * cM) / (d2c * Math.sqrt(d2c));
              sgAx += cmx * fSg;
              sgAy += cmy * fSg;
              sgAz += cmz * fSg;
            }

            let h = cellHead[cid]!;
            let guard = 0;
            while (h >= 0 && guard < 18) {
              guard++;
              if (h > g) {
                const idxJ = gasStart + h;
                const oj = idxJ * 3;
                const rx = xs[oj]! - xi;
                const ry = xs[oj + 1]! - yi;
                const rz = xs[oj + 2]! - zi;
                const r2 = rx * rx + ry * ry + rz * rz;
                if (r2 < hColl2 && r2 > 1e-8) {
                  const rDist = Math.sqrt(r2);
                  const wKern = 1.0 - rDist / hColl;
                  localNeighbors += wKern;
                  gasDens[h] = gasDens[h]! + wKern;

                  const ux = rx / rDist;
                  const uy = ry / rDist;
                  const uz = rz / rDist;
                  const dvx = vs[oj]! - vs[oi]!;
                  const dvy = vs[oj + 1]! - vs[oi + 1]!;
                  const dvz = vs[oj + 2]! - vs[oi + 2]!;
                  const vNorm = dvx * ux + dvy * uy + dvz * uz;

                  const galJ = galArr[idxJ]!;
                  const interGal = galI !== galJ;
                  if ((!interGal && !tidalActive) || (interGal && isolate)) {
                    h = nextGas[h]!;
                    continue;
                  }
                  const vSound = interGal ? 0.045 : 0.24;
                  if (vNorm < -vSound) {
                    const mJ = galJ === 0 ? 1.0 : q;
                    const invMtot = 1.0 / (mI + mJ);
                    const eta = (interGal ? 0.72 : 0.42) * wKern;
                    const dvDiss = eta * (vNorm + vSound);
                    vs[oi]! += mJ * invMtot * dvDiss * ux;
                    vs[oi + 1]! += mJ * invMtot * dvDiss * uy;
                    vs[oi + 2]! += mJ * invMtot * dvDiss * uz;
                    vs[oj]! -= mI * invMtot * dvDiss * ux;
                    vs[oj + 1]! -= mI * invMtot * dvDiss * uy;
                    vs[oj + 2]! -= mI * invMtot * dvDiss * uz;

                    const eShock = 0.5 * (vNorm * vNorm) * wKern * (interGal ? 3.2 : 1.1);
                    gasShock[g] = gasShock[g]! + eShock;
                    gasShock[h] = gasShock[h]! + eShock;
                    stepShockEnergy += eShock;
                  }
                }
              }
              h = nextGas[h]!;
            }
          }
        }
      }

      gasDens[g] = gasDens[g]! + localNeighbors;
      if (isOuterTail) {
        vs[oi]! += sgAx * dtColl;
        vs[oi + 1]! += sgAy * dtColl;
        vs[oi + 2]! += sgAz * dtColl;
      }
    }

    const meanShock = stepShockEnergy / Math.max(nGasTotal * 0.06, 1.0);
    const nucFrac = tidalActive ? nuclearGasCount / Math.max(nGasTotal, 1) : 0.0;
    const instRate = meanShock + 1.35 * Math.max(nucFrac - 0.065, 0.0);
    curShockRate = tidalActive ? curShockRate * 0.80 + instRate * 0.20 : 0.0;
    excessGasConsumed +=
      ((sfrEnhancementFromShock(curShockRate) - 1.0) * dtColl * MERGER_TIME_UNIT_MYR) / GAS_DEPLETION_TIME_MYR;
  };
  return { runCollisionalGasAndTailSelfGravity, get shockRate() { return curShockRate; }, get gasConsumed() { return excessGasConsumed; } };
}
