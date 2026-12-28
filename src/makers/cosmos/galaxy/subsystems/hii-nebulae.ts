import { knotDraws, rimBead, polarKnot, barEllipse } from './knots';
import { dustLane } from './lanes';
import type { showcaseGas } from '../generator/gas/hii-nebulae';
import { randF32 } from '../../../../core/random/rng';
import { STREAM_PHOTO_KNOTS } from '../../../../universe/stream/names';
import { barHook, barTipRadius, evalSpiralKinematics, smoothstep01, spiralArmAngleAtR, type GalaxyStructureContext } from './galaxy-field';
import { quatFromTangentAndNormal } from './disc/rotation';
import { evalYoungMidplaneZ } from './disc/warp';
import { evalFlocculentResponse, sampleSfComplexHub } from './disc/features';
import { evalSpurPoint } from './disc/spurs';
import { type ObRootDonor } from './stars/star-clusters';
import { SplatBufferWriter } from './writer';
import { emitIonisedGas } from './ionised';
import { HII_STRIDE } from './strides';
import { writeRegions } from './anchors';

function wrapAnglePi(a: number): number {
  return ((((a + Math.PI) % (2.0 * Math.PI)) + 2.0 * Math.PI) % (2.0 * Math.PI)) - Math.PI;
}

let hiiScratchCap = 0;
let hiiF32 = new Float32Array(0);

function ensureHiiScratch(n: number): Float32Array {
  if (n > hiiScratchCap) {
    hiiScratchCap = Math.max(n, 2048);
    hiiF32 = new Float32Array(hiiScratchCap * HII_STRIDE);
  }
  return hiiF32;
}

/**
 * Subsystem 2: Stratified Wind-Blown Stromgren H II Nebulae (`ARCHETYPE_HII_NEBULA`).
 * - Smooth rank-gated emergence from `sfActivity = 0.00` (eliminates the `knots = 0.14` deadzone & cliff!).
 * - Roberts (1969) / Egusa+09 downstream drift from the concave dust shock + bimodal feather rollup-tip beading.
 * - Orthogonal x2 ILR nuclear starburst ring with Kenney+92 twin-peaks inflow hotspots.
 * - Registers Giant H II anchors (`kind = 2`) in `ctx.anchors` for `16x..4096x` sub-nebula & OB trapezia resolution!
 */
export function emitHiiNebulaeSubsystem(
  writer: SplatBufferWriter,
  ctx: GalaxyStructureContext,
  nMaxPool: number,
  totalNebLum1e6LsunR: number,
  sfActivity = 1.0,
  exactBudgetMode = false,
  donors?: readonly ObRootDonor[],
  showcase?: typeof showcaseGas,
): void {
  if (nMaxPool <= 0 || totalNebLum1e6LsunR <= 1e-9) return;
  const p = ctx.params;
  if (p.subjectMode === 'star' || p.subjectMode === 'artefact') return;

  if (ctx.gas) return emitIonisedGas(writer, ctx, nMaxPool, totalNebLum1e6LsunR, sfActivity, exactBudgetMode, donors, showcase);
  if (ctx.equilibriumGas) return;
  const sfClamped = Math.min(Math.max(sfActivity, 0.0), 1.0);
  const gActivate = exactBudgetMode ? 1.0 : Math.pow(sfClamped, 0.72);
  const nEff = gActivate * nMaxPool;
  const nActive = exactBudgetMode ? nMaxPool : Math.min(nMaxPool, Math.ceil(nEff));
  if (nActive <= 0) return;

  const seed = p.seed >>> 0;
  const chi = ctx.winding;
  const qRad = p.quenchRadius ?? 0;
  const qAct = smoothstep01(0.0, 0.22, qRad);
  const evalQuench = (rCur: number): number => {
    const sig = 1.0 / (1.0 + Math.exp(-(rCur - qRad) / 0.16));
    return 1.0 - qAct * (1.0 - sig);
  };

  const ram = Math.min(Math.max(p.ramPressure ?? 0, 0), 1.0);
  const coll = Math.min(Math.max(p.collisionalRing ?? 0, 0), 1.0);
  const polar = Math.min(Math.max(p.polarRing ?? 0, 0), 1.0);
  const sep = p.mergerSep ?? 0;
  const sepStr = smoothstep01(0.0, 0.45, sep);
  const vdi = p.clumpVdi ?? 0;
  const wEllDusty = ctx.wEllip * smoothstep01(0.25, 0.65, p.dust) * (1.0 - smoothstep01(0.0, 0.35, polar));

  const scratch = ensureHiiScratch(nMaxPool);
  let wMaxSum = 0.0;

  for (let i = 0; i < nMaxPool; i++) {
    const id = 10000 + i;
    const uMode = randF32(seed, STREAM_PHOTO_KNOTS, id, 0);
    const { u1, u2, g1, g2, g3 } = knotDraws(seed, id);
    const uPareto = randF32(seed, STREAM_PHOTO_KNOTS, id, 9);
    const age = 6.12 + 0.42 * randF32(seed, STREAM_PHOTO_KNOTS, id, 10);
    const tHiiDyn = Math.pow(10.0, age - 6.0) * 0.05; // source: Scene clock, one time unit is about 20 Myr.

    let x = 0;
    let y = 0;
    let z = 0;
    let size = 0.032;
    let weight = 1.0;
    let q: [number, number, number, number] = [0, 0, 0, 1];
    let logZ = 0.02;

    if (wEllDusty > 1e-3 && uMode < wEllDusty) {
      const rEff = Math.max(p.bulgeSize * (1.0 + 0.42 * ctx.wEllip), 0.08);
      const r = rEff * (0.35 + 1.15 * Math.pow(u1, 0.78));
      const phi = 2.0 * Math.PI * u2;
      const wAmp = 0.18 + 0.42 * (p.warpStrength ?? 0.35);
      const warpTilt = wAmp * Math.pow(r / rEff, 1.38) * Math.sin(phi - 0.42);
      const lx = r * Math.cos(phi);
      const ly = r * Math.sin(phi);
      const lz = warpTilt * rEff + g2 * 0.020 * rEff;
      const { ct, st, ...position } = dustLane(p, lx, ly, lz);
      ({ x, y, z } = position);
      q = quatFromTangentAndNormal(-Math.sin(phi), ct * Math.cos(phi), st * Math.cos(phi), 0, -st, ct);
      size = (0.012 + 0.022 * Math.pow(uPareto, 2.2)) * rEff;
      weight = (0.45 + 1.8 * Math.pow(uPareto, 2.6)) * evalQuench(r);
      logZ = -0.10;
    } else {
      const collShare = 0.72 * coll;
      const ramShare = 0.48 * ram;
      const sepShare = 0.42 * sepStr;
      const polarMult = ctx.armsEff === 0 ? 0.86 : 0.48;
      const polarShare = polarMult * polar;
      const barShare = 0.18 * smoothstep01(0.45, 0.85, p.bar) * (1.0 - ctx.wEllip);

      let cursor = collShare;
      if (collShare > 1e-4 && uMode < cursor) {
        const cxRim = 0.24;
        const cyRim = -0.09;
        const rRimBase = 2.34;
        const { qRim, cPa, sPa, beadCenter } = rimBead(i, seed);
        const phi = u1 < 0.80 ? beadCenter + g2 * 0.052 : 2.0 * Math.PI * u1;
        const rLoc = rRimBase + g1 * 0.022 + 0.04 * Math.sin(3.0 * phi + 1.1);
        const lx = rLoc * Math.cos(phi);
        const ly = rLoc * qRim * Math.sin(phi);
        x = cxRim + cPa * lx - sPa * ly;
        y = cyRim + sPa * lx + cPa * ly;
        z = g3 * 0.016;
        size = 0.015 + 0.026 * Math.pow(u2, 2.4);
        const crescent = 1.0 + 0.38 * Math.cos(phi - 0.55);
        weight = (1.35 + 2.45 * Math.pow(u2, 2.0)) * crescent * evalQuench(rLoc);
        const dxT = -Math.sin(phi);
        const dyT = qRim * Math.cos(phi);
        q = quatFromTangentAndNormal(cPa * dxT - sPa * dyT, sPa * dxT + cPa * dyT, 0);
        logZ = -0.25;
      } else if (ramShare > 1e-4 && uMode < (cursor += ramShare)) {
        const cRam = Math.cos(ctx.ramAngleRad);
        const sRam = Math.sin(ctx.ramAngleRad);
        if (u1 < 0.30) {
          const phi = ctx.ramAngleRad + Math.PI + (u2 - 0.5) * 1.65;
          const r = 1.06 + g1 * 0.055;
          x = r * Math.cos(phi);
          y = r * Math.sin(phi);
          z = g2 * 0.024;
          size = 0.038 + 0.036 * u2;
          weight = 1.95;
          q = quatFromTangentAndNormal(-Math.sin(phi), Math.cos(phi), 0);
        } else {
          const tentId = i % 6;
          const latBase = ((tentId - 2.5) / 2.5) * 0.92;
          const dist = 0.65 + 3.55 * Math.pow(u2, 0.88);
          const wiggle = 0.11 * Math.sin(dist * 2.6 + tentId * 1.7);
          const lat = latBase * (1 + 0.14 * dist) + wiggle + g1 * 0.045;
          x = cRam * dist - sRam * lat;
          y = sRam * dist + cRam * lat;
          z = -0.14 * dist + g2 * 0.038;
          size = 0.026 + 0.036 * (1 - 0.4 * (dist / 4.3));
          weight = 1.35 * Math.exp(-0.22 * dist);
          q = quatFromTangentAndNormal(cRam, sRam, -0.14);
        }
      } else if (sepShare > 1e-4 && uMode < (cursor += sepShare)) {
        const sepSafe = Math.max(sep, 0.35);
        const mAng = ((p.mergerAngleDeg ?? 38) * Math.PI) / 180;
        const cx = sepSafe * Math.cos(mAng);
        const cy = sepSafe * Math.sin(mAng);
        const cz = sepSafe * 0.16 * Math.sin(mAng * 1.5);
        if (u1 < 0.62) {
          const t = 0.28 + 0.44 * u2;
          const bow = 0.2 * sepSafe * Math.sin(Math.PI * t);
          const perpX = -Math.sin(mAng);
          const perpY = Math.cos(mAng);
          x = t * cx + perpX * (bow + g1 * 0.16);
          y = t * cy + perpY * (bow + g1 * 0.16);
          z = t * cz + g2 * 0.07;
          size = 0.032 + 0.052 * Math.pow(u2, 2.0);
          weight = 2.4;
          q = quatFromTangentAndNormal(Math.cos(mAng), Math.sin(mAng), 0);
        } else {
          const compScale =
            Math.sqrt(Math.min(Math.max(p.mergerMassRatio ?? 0.55, 0.15), 1.0)) * 0.78;
          const r = (0.25 + 1.45 * u2) * compScale;
          const armK = i % 2;
          const phi =
            armK * Math.PI + 2.6 * Math.log(r / Math.max(0.2 * compScale, 0.05) + 0.4) + g1 * 0.14;
          const tiltC = 0.58;
          const ct = Math.cos(tiltC);
          const st = Math.sin(tiltC);
          const ly = r * Math.sin(phi);
          const lz = g2 * 0.025;
          x = cx + r * Math.cos(phi);
          y = cy + ct * ly - st * lz;
          z = cz + st * ly + ct * lz;
          size = 0.030 * compScale + 0.028 * Math.pow(u1, 2);
          weight = 1.3;
          q = quatFromTangentAndNormal(-Math.sin(phi), ct * Math.cos(phi), st * Math.cos(phi), 0, -st, ct);
        }
      } else if (polarShare > 1e-4 && uMode < (cursor += polarShare)) {
        const { ct, st, phi, ...position } = polarKnot(p, i, u1, u2, g1, g2, g3);
        ({ x, y, z } = position);
        size = 0.030 + 0.028 * u2;
        weight = 1.25;
        q = quatFromTangentAndNormal(-Math.sin(phi), ct * Math.cos(phi), st * Math.cos(phi), 0, -st, ct);
        logZ = -0.35;
      } else if (barShare > 1e-4 && uMode < (cursor += barShare)) {
        const { bLen, cB, sB, aX2, bX2 } = barEllipse(ctx);
        if (u1 < 0.35) {
          const th = 2.0 * Math.PI * u2;
          const lx = (bX2 + g1 * 0.032 * bLen) * Math.cos(th);
          const ly = (aX2 + g2 * 0.032 * bLen) * Math.sin(th);
          x = cB * lx - sB * ly;
          y = sB * lx + cB * ly;
          z = g3 * 0.018;
          const ringClump = 0.65 + 0.55 * Math.pow(0.5 + 0.5 * Math.cos(3.0 * th + 1.1), 2);
          size = 0.024 + 0.024 * uPareto;
          weight = 1.15 * ringClump * evalQuench(Math.hypot(x, y));
          q = quatFromTangentAndNormal(
            cB * (-bX2 * Math.sin(th) * chi) - sB * (aX2 * Math.cos(th) * chi),
            sB * (-bX2 * Math.sin(th) * chi) + cB * (aX2 * Math.cos(th) * chi),
            0,
          );
        } else if (u1 < 0.60) {
          const sideSign = i % 2 === 0 ? 1 : -1;
          const uBar = 0.24 + 0.64 * u2;
          const lx = sideSign * bLen * uBar + g1 * 0.055;
          const ly = chi * sideSign * (0.085 * bLen + barHook(uBar) * bLen * 0.65) + g2 * 0.052;
          x = cB * lx - sB * ly;
          y = sB * lx + cB * ly;
          z = g3 * 0.018;
          size = 0.020 + 0.022 * uPareto;
          weight = 0.62 * evalQuench(Math.hypot(x, y));
          q = quatFromTangentAndNormal(cB * sideSign, sB * sideSign, 0);
        } else {
          const tipSign = i % 2 === 0 ? 1 : -1;
          const uTip = 0.78 + 0.24 * u2;
          const lx = tipSign * bLen * uTip + g1 * 0.072;
          const ly = chi * tipSign * barHook(Math.min(uTip, 1.0)) * bLen + g2 * 0.072;
          x = cB * lx - sB * ly;
          y = sB * lx + cB * ly;
          z = g3 * 0.022;
          size = 0.036 + 0.032 * uPareto;
          weight = 1.25 * evalQuench(Math.hypot(x, y));
          q = quatFromTangentAndNormal(-sB * chi, cB * chi, 0);
        }
      } else if (ctx.armsEff > 0 && (p.irregularMode ?? 0) < 0.35) {
        const aBlend = Math.pow(Math.min(Math.max(p.armStrength, 0.0), 1.0), 0.72);
        const aPos = smoothstep01(0.0, 0.38, Math.max(p.armStrength, 0.0));
        const bTip = barTipRadius(ctx);
        const rMin = 0.11;
        const rDraw = rMin + (2.95 - rMin) * Math.pow(u1, 0.82);
        let tang = 0;
        let shockMod = 1.0;

        if (ctx.wFlocc > 0.15 && u2 < 0.72 * ctx.wFlocc && ctx.flocWavelets.length > 0) {
          const fw = ctx.flocWavelets[i % ctx.flocWavelets.length]!;
          const dPhi = (u1 * 2.0 - 1.0) * fw.dPhiHalf * 1.15;
          const phi = fw.phi0 + dPhi;
          const rFl = Math.max(
            0.14,
            fw.r0 * Math.exp(chi * dPhi * fw.tanPitchLocal) + 0.016 + g1 * fw.sigR * 0.45,
          );
          x = rFl * Math.cos(phi);
          y = rFl * Math.sin(phi);
          z = evalYoungMidplaneZ(ctx, rFl, phi) + g2 * 0.018;
          tang = evalFlocculentResponse(ctx, rFl, phi, 0.016).tangentAngle + (uPareto - 0.5) * 0.85;
        } else if (u2 < 0.84 * aBlend && ctx.sfComplexes.length > 0) {
          const hub = sampleSfComplexHub(ctx, u1)!;
          const kin = evalSpiralKinematics(ctx, hub.rShock);
          const phiHub = hub.phiShock + kin.driftPerUnitTime * (0.20 + tHiiDyn);
          const hx = hub.rShock * Math.cos(phiHub);
          const hy = hub.rShock * Math.sin(phiHub);
          const uEff = Math.max(randF32(seed, STREAM_PHOTO_KNOTS, id, 11), 0.13);
          const rLoc = Math.min(
            0.42 * hub.radius * Math.sqrt(Math.max(Math.pow(uEff, -1.15) - 1.0, 0.0)),
            2.35 * hub.radius,
          );
          const thLoc = 2.0 * Math.PI * randF32(seed, STREAM_PHOTO_KNOTS, id, 12);
          const ctH = Math.cos(hub.tangentAngle);
          const stH = Math.sin(hub.tangentAngle);
          const dPar = rLoc * Math.cos(thLoc) * 1.48 + g1 * hub.radius * 0.22;
          const dPerp = rLoc * Math.sin(thLoc) * 0.64 + g3 * hub.radius * 0.16;
          const tx = hx + ctH * dPar - stH * dPerp;
          const ty = hy + stH * dPar + ctH * dPerp;
          const rHubPt = Math.max(Math.hypot(tx, ty), 0.08);
          const phiHubPt = Math.atan2(ty, tx);
          const phiDisc = 2.0 * Math.PI * u2;
          const phiBlend = phiDisc + aPos * wrapAnglePi(phiHubPt - phiDisc);
          x = rHubPt * Math.cos(phiBlend);
          y = rHubPt * Math.sin(phiBlend);
          z = evalYoungMidplaneZ(ctx, rHubPt, phiBlend) + g2 * 0.017;
          tang = hub.tangentAngle + (uPareto - 0.5) * 0.94;
          shockMod = 1.0 - aBlend + aBlend * (0.34 + 0.82 * kin.shockGate);
        } else if (u2 < (0.84 + 0.08) * aBlend && ctx.spurs.length > 0) {
          const sIdx = i % ctx.spurs.length;
          const sBimodal = uPareto < 0.4 ? 0.06 + 0.22 * u1 : 0.56 + 0.40 * u1;
          const pt = evalSpurPoint(ctx, sIdx, sBimodal, -chi * 0.022);
          const phiDisc = 2.0 * Math.PI * u1;
          const phi = phiDisc + aPos * wrapAnglePi(pt.phi + g1 * 0.028 - phiDisc);
          x = pt.r * Math.cos(phi);
          y = pt.r * Math.sin(phi);
          z = evalYoungMidplaneZ(ctx, pt.r, phi) + g2 * 0.017;
          tang = pt.tangentAngle + (uPareto - 0.5) * 0.85;
        } else {
          const armK = i % ctx.armsEff;
          const kin = evalSpiralKinematics(ctx, rDraw);
          const phaseHii = kin.dustPhaseRad + kin.driftPerUnitTime * (0.22 + tHiiDyn);
          const phiTarget = spiralArmAngleAtR(ctx, armK, rDraw, phaseHii);
          const scatterPhi =
            ((0.028 + 0.080 * p.flocc) / Math.max(ctx.armsEff * 0.5, 1)) *
            (2.0 - 1.0 * aBlend);
          const phiDisc = 2.0 * Math.PI * u2;
          const phi = phiDisc + aPos * wrapAnglePi(phiTarget + g1 * scatterPhi - phiDisc);
          x = rDraw * Math.cos(phi);
          y = rDraw * Math.sin(phi);
          z = evalYoungMidplaneZ(ctx, rDraw, phi) + g2 * 0.018;
          const pitchLoc = Math.atan(ctx.tanPitch * (ctx.arms[armK]?.pitchMult ?? 1));
          tang = phi + chi * (Math.PI * 0.5 - pitchLoc) + (uPareto - 0.5) * 0.88;
          shockMod = 1.0 - aBlend + aBlend * (0.28 + 0.85 * kin.shockGate);
        }
        q = quatFromTangentAndNormal(Math.cos(tang), Math.sin(tang), 0);
        const rCur = Math.hypot(x, y);
        const phiCur = Math.atan2(y, x);
        const jeans1 = 0.5 + 0.5 * Math.sin(rCur * 4.7 + 2.0 * phiCur + (seed % 97) * 0.13);
        const jeans2 = 0.5 + 0.5 * Math.cos(rCur * 9.3 - 3.0 * phiCur + (seed % 53) * 0.29);
        const clumpGapMod = Math.max(0.08, Math.pow(0.58 * jeans1 + 0.42 * jeans2, 1.85) * 1.95);
        const barShearMod =
          1.0 -
          0.66 *
            ctx.wBar *
            smoothstep01(0.16, 0.34, rCur) *
            (1.0 - smoothstep01(0.72 * bTip, 1.04 * bTip, rCur));
        const outerFade = 1.0 - smoothstep01(2.35, 3.05, rCur);
        const massDraw = 0.16 + 4.2 * Math.pow(uPareto, 3.45) * (1.0 + 1.3 * vdi);
        size = (0.0068 + 0.027 * Math.pow(uPareto, 2.55)) * (1.0 + 0.50 * vdi);
        weight =
          massDraw *
          shockMod *
          clumpGapMod *
          barShearMod *
          outerFade *
          evalQuench(rCur) *
          Math.exp(-0.42 * rCur);
        logZ = Math.min(Math.max(0.1 - 0.11 * rCur, -1.35), 0.22);
      } else {
        const r = 0.12 + 2.25 * Math.sqrt(u1);
        const phi = 2.0 * Math.PI * u2;
        x = r * Math.cos(phi) + 0.32 * (p.lopsidedM1 ?? 0);
        y = r * Math.sin(phi);
        z = evalYoungMidplaneZ(ctx, r, phi) + g2 * 0.024;
        const irrBoost = Math.max(vdi, p.irregularMode ?? 0);
        size = (0.012 + 0.030 * Math.pow(uPareto, 2.1)) * (1.0 + 0.75 * irrBoost);
        weight = (0.35 + 2.8 * Math.pow(uPareto, 2.8)) * (1.0 + 1.4 * irrBoost) * evalQuench(r);
        q = quatFromTangentAndNormal(-Math.sin(phi), Math.cos(phi), 0);
        logZ = -0.15 - 0.80 * (1.0 - smoothstep01(0.02, 0.18, p.bulge)) * (ctx.armsEff === 0 ? 1 : 0);
      }
    }

    weight = Math.max(weight, 1e-5);

    if (i < nActive) {
      const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nEff - i, 0.0), 1.0);
      wMaxSum += entrance * weight;
      const o = i * HII_STRIDE;
      const aspectE = 1.28 + 1.18 * randF32(seed, STREAM_PHOTO_KNOTS, id, 13);
      scratch[o + 0] = x;
      scratch[o + 1] = y;
      scratch[o + 2] = z;
      scratch[o + 3] = size;
      scratch[o + 4] = weight;
      scratch[o + 5] = age;
      scratch[o + 6] = logZ;
      scratch[o + 7] = 0.0;
      scratch[o + 8] = q[0];
      scratch[o + 9] = q[1];
      scratch[o + 10] = q[2];
      scratch[o + 11] = q[3];
      scratch[o + 12] = i;
      scratch[o + 13] = aspectE;
    }
  }

  writeRegions({ writer, ctx, totalNebLum1e6LsunR, exactBudgetMode, p, nEff, nActive, scratch, wMaxSum });
}
