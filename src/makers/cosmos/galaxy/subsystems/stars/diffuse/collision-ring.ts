import { ringSpoke } from '../../lanes';
import { VolumeKind } from '../../../types';
import { randF32 } from '../../../../../../core/random/rng';
import { STREAM_PHOTO_STELLAR, STREAM_PHOTO_VARIATION } from '../../../../../../universe/stream/names';
import { SplatComponent } from '../../../types';
import { boxMullerF32, quatFromTangentAndNormal } from '../../disc/rotation';
import { sampleSpheroid } from './spheroid';
import type { stellarPlan } from './allocation';

const ID_COLL_RING = 500000;

export function emitCollisionRing(plan: ReturnType<typeof stellarPlan>) {
  const {
    writer, ctx, totalStellarLum1e6LsunR, exactBudgetMode, collVal,
    fColl, nCollMax, seed
  } = plan;
  if (nCollMax > 0 && fColl > 1e-6 && (exactBudgetMode || collVal > 1e-4)) {
    const gColl = exactBudgetMode ? 1.0 : Math.pow(collVal, 0.65);
    const nEff = gColl * nCollMax;
    const nActive = exactBudgetMode ? nCollMax : Math.min(nCollMax, Math.ceil(nEff));
    const totCollLum = totalStellarLum1e6LsunR * fColl;

    const nIntruder = Math.min(Math.max(12, Math.round(nCollMax * 0.08)), Math.floor(nActive * 0.25));
    const nRingPool = Math.max(1, nCollMax - nIntruder);
    const nRingActive = Math.max(0, nActive - nIntruder);
    if (nIntruder > 0 && nActive >= nIntruder) {
      sampleSpheroid({
        writer,
        seed: (seed + 35040) >>> 0,
        idBase: ID_COLL_RING + 45000,
        nSplats: nIntruder,
        totalLum: totCollLum * 0.08 * gColl,
        cx: -2.25,
        cy: 0.96,
        cz: 0.34,
        rEff: 0.19,
        sersicN: 2.6,
        qFlat: 0.76,
        prolate: false,
        coreBreak: 0,
        baseAngleRad: -0.4,
        twistDeg: 0,
        component: SplatComponent.BULGE,
      });
    }

    // Off-centre impact geometry (Lynds & Toomre 1976; Appleton & Struck-Marcell 1996):
    // Outer ring centre displaced by (+0.24, -0.09) relative to golden S0 nucleus + inner ring, elliptically compressed (q = 0.85)!
    const cxRim = 0.24;
    const cyRim = -0.09;
    const rRimBase = 2.34;
    const qRim = 0.85;
    const paRim = 0.34;
    const cPa = Math.cos(paRim);
    const sPa = Math.sin(paRim);
    const rInner = 0.56;
    const nSpokes = 14;
    const spokeAngles = new Float64Array(nSpokes);
    const spokeCurv = new Float64Array(nSpokes);
    for (let s = 0; s < nSpokes; s++) {
      const jAng = (randF32(seed, STREAM_PHOTO_VARIATION, 710 + s, 0) - 0.5) * 0.34;
      spokeAngles[s] = (2.0 * Math.PI * s) / nSpokes + jAng;
      spokeCurv[s] = 0.42 + 0.46 * randF32(seed, STREAM_PHOTO_VARIATION, 710 + s, 1);
    }

    const lumEach = (totCollLum * 0.92) / nRingPool;
    for (let i = 0; i < nRingActive; i++) {
      const id = ID_COLL_RING + i;
      const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nEff - (nIntruder + i), 0.0), 1.0);
      const uType = randF32(seed, STREAM_PHOTO_STELLAR, id, 0);
      const g1 = boxMullerF32(
        randF32(seed, STREAM_PHOTO_STELLAR, id, 1),
        randF32(seed, STREAM_PHOTO_STELLAR, id, 2),
      );
      const gZ = boxMullerF32(
        randF32(seed, STREAM_PHOTO_STELLAR, id, 3),
        randF32(seed, STREAM_PHOTO_STELLAR, id, 4),
      );
      const uPhi = randF32(seed, STREAM_PHOTO_STELLAR, id, 5);
      const uClump = randF32(seed, STREAM_PHOTO_STELLAR, id, 6);

      let wx = 0;
      let wy = 0;
      let wz = gZ * 0.022;
      let logAge = 7.15;
      let sx = 0.095;
      let sy = 0.032;
      let tang = 0;
      let wMod = 1.0;

      if (uType < 0.56) {
        const beadIdx = Math.floor(uPhi * 18.0);
        const beadCenter = ((beadIdx + 0.5) / 18.0) * 2.0 * Math.PI + 0.09 * Math.sin(beadIdx * 2.7 + seed);
        const phi = uClump < 0.68 ? beadCenter + g1 * 0.065 : 2.0 * Math.PI * uPhi;
        const dr = g1 > 0 ? g1 * 0.018 : -Math.abs(g1) * 0.16 * Math.pow(uClump, 0.7);
        const rLoc = rRimBase + dr + 0.04 * Math.sin(3.0 * phi + 1.1);
        const lx = rLoc * Math.cos(phi);
        const ly = rLoc * qRim * Math.sin(phi);
        wx = cxRim + cPa * lx - sPa * ly;
        wy = cyRim + sPa * lx + cPa * ly;
        const dxT = -Math.sin(phi);
        const dyT = qRim * Math.cos(phi);
        tang = Math.atan2(sPa * dxT + cPa * dyT, cPa * dxT - sPa * dyT);
        logAge = 6.45 + 2.45 * Math.max(-dr, 0.0);
        const crescent = 1.0 + 0.36 * Math.cos(phi - 0.55);
        const notch = 0.55 + 0.65 * Math.max(Math.sin(phi * 9.0 + Math.cos(phi * 4.0)), -0.35);
        wMod = crescent * notch;
        sx = 0.092;
        sy = dr > -0.03 ? 0.022 : 0.045;
      } else if (uType < 0.75) {
        const phi = 2.0 * Math.PI * uPhi;
        const r = rInner * (1.0 + 0.08 * Math.cos(2.0 * phi - 0.4)) + g1 * 0.048;
        wx = r * Math.cos(phi);
        wy = r * Math.sin(phi);
        tang = phi + Math.PI * 0.5;
        logAge = 9.38 + 0.25 * (uClump - 0.5);
        sx = 0.095;
        sy = 0.044;
      } else {
        const spIdx = i % nSpokes;
        const frac = Math.pow(uPhi, 0.92);
        const branchShift = frac > 0.45 && (i & 3) === 0 ? (frac - 0.45) * 0.26 * ((i & 4) ? 1 : -1) : 0.0;
        const phiIn = spokeAngles[spIdx]! + branchShift;
        const phiOut = phiIn + ctx.winding * spokeCurv[spIdx]! * Math.log(1.0 + 2.8 * frac) + g1 * 0.024;
        const { x, y, txS, tyS } = ringSpoke(rInner, phiIn, rRimBase, phiOut, qRim, cxRim, cyRim, cPa, sPa, ctx.winding, frac);
        wx = x;
        wy = y;
        tang = Math.atan2(tyS, txS);
        logAge = 8.15 + 1.15 * (1.0 - frac);
        sx = 0.098;
        sy = 0.022;
        wMod = 0.75 + 0.55 * Math.sin(frac * 9.5 + spIdx);
      }

      const q = quatFromTangentAndNormal(Math.cos(tang), Math.sin(tang), 0);
      writer.volumeCell({
        x: wx,
        y: wy,
        z: wz,
        sx,
        sy,
        sz: 0.022,
        qx: q[0],
        qy: q[1],
        qz: q[2],
        qw: q[3],
        lum1e6Lsun: entrance * lumEach * wMod,
        u0: Math.min(logAge, 9.85),
        u1: -0.25,
        tauV0: 0,
        microDetail: 0,
        dustOrNeb: 0.0,
        clsId: logAge < 8.0 ? 1 : 0,
        component: SplatComponent.RING,
        archetype: VolumeKind.STELLAR,
        seedId: id,
      });
    }
  }
}
