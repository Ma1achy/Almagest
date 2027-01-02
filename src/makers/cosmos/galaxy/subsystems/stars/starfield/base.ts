import { barPoint } from '../../../physics/stellar/bar';
import { BAR_Q } from '../../../physics/stellar/bar.twin';
import { maxPhysicalStarLum1e6LsunR } from '../../../scene/stellar/luminosity';
import { SCENE_RD } from '../../../../../../core/physics/dynamics/units';
import { SourceShape, GalacticComponent, SourceProvenance, packPopulationBits, packSourceFlags } from '../../../types';
import { associationClock } from '../associations';
import {
  barTipRadius,
  evalBarSweptGap,
  evalSpiralKinematics,
  smoothstep01,
  spiralArmAngleAtR,
  type ClusterNebulaAnchor,
  type GalaxyStructureContext,
} from '../../galaxy-field';
import { boxMullerF32 } from '../../disc/rotation';
import { evalDiscWarpZ, evalCorrugationZ } from '../../disc/warp';
import { evalTngStellarPopulation } from '../../disc/features';
import { StellarPointWriter } from '../../writer';
import { stellarAgeLogYears, writePoint } from './points';
import { BASE_STAR_STRIDE, DRAW_STRIDE, baseDraws, ensureBaseStarScratch, hangsOnBirths } from './draws';

export const FIRST_FIELD_STAR = 200000;

export const pointMeta = Uint32Array.from({length: 32}, (_, i) =>
  packPopulationBits(i & 1, i >> 1, SourceProvenance.PROCEDURAL_SUB_PSF_LOD,
    packSourceFlags({archetype: SourceShape.POINT_STAR})));

export function writeBaseStars(
  writer: StellarPointWriter, ctx: GalaxyStructureContext, births: readonly ClusterNebulaAnchor[],
  nMade: number, nShared: number, nStars: number, resolvedStarLum1e6LsunR: number,
) {
  const p = ctx.params;
  const seed = p.seed >>> 0;

  const time = p.stellarTimeMyr ?? 0;
  const mixing = Math.max(0, Math.min(1, p.stellarMixing ?? 0));
  const hubs = ctx.sfComplexes.map(hub => ({
    ...hub,
    drift: evalSpiralKinematics(ctx, hub.rShock).driftPerUnitTime,
    cos: Math.cos(hub.tangentAngle), sin: Math.sin(hub.tangentAngle),
  }));
  const scratch = ensureBaseStarScratch(nMade);
  const draws = baseDraws(seed, nMade);
  let wSum = 0;

  const sep = p.mergerSep ?? 0;
  const sepStr = smoothstep01(0.0, 0.45, sep);
  const coll = Math.min(Math.max(p.collisionalRing ?? 0, 0), 1.0);
  const ram = Math.min(Math.max(p.ramPressure ?? 0, 0), 1.0);
  const polar = Math.min(Math.max(p.polarRing ?? 0, 0), 1.0);
  const knotsCont = Math.min(Math.max(p.knots, 0.0), 1.0);
  const aBlend = Math.pow(Math.min(Math.max(p.armStrength, 0.0), 1.0), 0.72);
  const aPos = smoothstep01(0, .55, p.armStrength) * smoothstep01(0, 1, p.arms);
  const rMin = 0.12 + ctx.wBar * (barTipRadius(ctx) - 0.12);
  const haloShare = ctx.wEllip * (1 - .45 * polar);

  for (let i = 0; i < nMade; i++) {
    const j = i * DRAW_STRIDE;
    const u0 = draws[j]!, u1 = draws[j+1]!, u2 = draws[j+2]!, u3 = draws[j+3]!;
    const g1 = draws[j+4]!, g2 = draws[j+5]!, relative = draws[j+6]!;
    const uHr = draws[j+7]!, radial = draws[j+8]!;

    let x = 0;
    let y = 0;
    let z = 0;
    let w = 1.0;
    let age = 8.5;
    let logZ = 0.0;
    let comp: number = GalacticComponent.DISC;
    let cohortBorn = false;

    if (u0 < haloShare) {
      const sig = (.18 + 1.4 * u1) * (1 + .3 * (p.gcSwarm ?? 0));
      const qFlat = Math.min(Math.max(p.bulgeFlat, 0.22), 1.0);
      const gZ = boxMullerF32(u2, Math.max(u3, 1e-6));
      const lx = g1 * sig;
      const ly = g2 * sig * (p.prolate ? qFlat : 0.93);
      const lz = gZ * sig * (p.prolate ? qFlat * 0.96 : qFlat);
      const cB = Math.cos(ctx.barAngleRad);
      const sB = Math.sin(ctx.barAngleRad);
      x = cB * lx - sB * ly;
      y = sB * lx + cB * ly;
      z = lz;
      age = 9.82 + 0.28 * u3;
      logZ = -.25 - .4 * u1;
      w = maxPhysicalStarLum1e6LsunR(age) * relative;
      comp = GalacticComponent.HALO;
    } else {
      const uSub = (u0 - haloShare) / Math.max(1.0 - haloShare, 1e-5);
      const collShare = 0.45 * coll;
      const sepShare = 0.34 * sepStr;
      const polarShare = 0.38 * polar;

      if (collShare > 1e-4 && uSub < collShare) {
        const cxRim = 0.24;
        const cyRim = -0.09;
        const rRimBase = 2.34;
        const qRim = 0.85;
        const paRim = 0.34;
        const cPa = Math.cos(paRim);
        const sPa = Math.sin(paRim);
        const phi = 2 * Math.PI * u1;
        if (u2 < 0.74) {
          const dr = 0.32 * Math.pow(u3, 1.5);
          const rLoc = rRimBase - dr + g1 * 0.036 + 0.04 * Math.sin(3.0 * phi + 1.1);
          const lx = rLoc * Math.cos(phi);
          const ly = rLoc * qRim * Math.sin(phi);
          x = cxRim + cPa * lx - sPa * ly;
          y = cyRim + sPa * lx + cPa * ly;
          age = 6.42 + 2.1 * dr;
        } else {
          const r = 0.56 + u3 * 1.72;
          x = cxRim * u3 + r * Math.cos(phi);
          y = cyRim * u3 + r * qRim * Math.sin(phi);
          age = 8.55 + 0.9 * u3;
        }
        z = g2 * 0.024;
        logZ = -0.25;
        w = maxPhysicalStarLum1e6LsunR(age) * relative;
        comp = GalacticComponent.RING;
      } else if (sepShare > 1e-4 && uSub < collShare + sepShare) {
        const sepSafe = Math.max(sep, 0.35);
        const mAng = ((p.mergerAngleDeg ?? 38) * Math.PI) / 180;
        const cx = sepSafe * Math.cos(mAng);
        const cy = sepSafe * Math.sin(mAng);
        const cz = sepSafe * 0.16 * Math.sin(mAng * 1.5);
        const compScale =
          Math.sqrt(Math.min(Math.max(p.mergerMassRatio ?? 0.55, 0.15), 1.0)) * 0.78;
        if (u3 < 0.32) {
          const isT1 = i % 2 === 0;
          const s = u1;
          const launch = isT1 ? mAng + Math.PI * 0.85 : mAng - 0.22;
          const sweep = launch + (isT1 ? 1.55 : -1.45) * Math.pow(s, 0.85);
          const rad = (0.65 + 3.8 * Math.pow(s, 1.08)) * (isT1 ? 1 : 0.92);
          x = (isT1 ? 0 : cx) + rad * Math.cos(sweep) + g1 * 0.11;
          y = (isT1 ? 0 : cy) + rad * Math.sin(sweep) + g2 * 0.11;
          z = (isT1 ? 0 : cz) + (isT1 ? 0.55 : -0.62) * s * (1.2 - 0.5 * s);
          age = 8.4 + 1.1 * s;
        } else {
          const r = Math.min(-(Math.log(u1) + Math.log(u2)) * 0.46 * compScale, 2.3 * compScale);
          const phi = 2 * Math.PI * u3;
          const tiltC = 0.58;
          const ly = r * Math.sin(phi);
          const lz = g2 * 0.03 * compScale;
          x = cx + r * Math.cos(phi);
          y = cy + Math.cos(tiltC) * ly - Math.sin(tiltC) * lz;
          z = cz + Math.sin(tiltC) * ly + Math.cos(tiltC) * lz;
          age = 6.7 + 2.6 * u2;
        }
        w = maxPhysicalStarLum1e6LsunR(age) * relative;
      } else if (polarShare > 1e-4 && uSub < collShare + sepShare + polarShare) {
        const tilt = ((p.polarTiltDeg ?? 84) * Math.PI) / 180;
        const r = 1.48 + 0.86 * u2;
        const armP = (i % 2) * Math.PI + 3.2 * Math.log(Math.max(r / 1.5, 0.2));
        const phi = u1 < 0.65 ? armP + g1 * 0.22 : 2 * Math.PI * u1;
        const ly = r * Math.sin(phi);
        const lz = 0.06 * (r - 1.5) * Math.sin(phi) + g2 * 0.032;
        x = r * Math.cos(phi);
        y = Math.cos(tilt) * ly - Math.sin(tilt) * lz;
        z = Math.sin(tilt) * ly + Math.cos(tilt) * lz;
        age = 6.8 + 1.8 * u3;
        logZ = -0.35;
        w = maxPhysicalStarLum1e6LsunR(age) * relative;
        comp = GalacticComponent.RING;
      } else {
        let r = Math.min(radial * (ctx.potential ? SCENE_RD : 0.56), 4.4);
        let phi = 2 * Math.PI * u3;
        let inArm = false;
        let usedHubPos = false;

        const cohort = (p.irregularMode ?? 0) < .35 && i % 100 < 64
          ? associationClock(seed, i, time) : null;
        if (cohort) {
          if (hangsOnBirths(i) && ctx.sfComplexes.length > 0) {
            const hub = hubs[Math.min(hubs.length - 1, Math.floor(u1 * hubs.length))]!;
            const tMyr = cohort.ageMyr;
            const phiHub = hub.phiShock + hub.drift * (0.22 + tMyr * 0.032);
            const birth = births.length ? births[i % births.length] : undefined;
            const hx = birth?.x ?? hub.rShock * Math.cos(phiHub);
            const hy = birth?.y ?? hub.rShock * Math.sin(phiHub);
            const uEff = Math.max(u2, 0.11);
            const rLoc = Math.min(
              0.46 * hub.radius * Math.sqrt(Math.max(Math.pow(uEff, -1.15) - 1.0, 0.0)),
              2.8 * hub.radius,
            );
            const ageDisp = 0.0028 * Math.pow(tMyr, 0.85);
            const ctH = hub.cos;
            const stH = hub.sin;
            const dPar = rLoc * Math.cos(2.0 * Math.PI * u3) * 1.55 + g1 * (hub.radius * 0.25 + ageDisp);
            const dPerp = rLoc * Math.sin(2.0 * Math.PI * u3) * 0.70 + g2 * (hub.radius * 0.20 + ageDisp);
            const tx = hx + ctH * dPar - stH * dPerp;
            const ty = hy + stH * dPar + ctH * dPerp;
            x = (1 - aPos) * r * Math.cos(phi) + aPos * tx;
            y = (1 - aPos) * r * Math.sin(phi) + aPos * ty;
            r = Math.hypot(x, y);
            phi = Math.atan2(y, x);
            inArm = true;
            usedHubPos = true;
          } else {
            // Shifted Freeman (1970) exponential disc Gamma(2, 0.52) starting smoothly at rMin:
            // eliminates Math.max(rMin, r) boundary ring at r=0.16 while keeping true inner-disc concentration!
            r = rMin + Math.min(radial * 0.52, 3.55 - Math.min(rMin, 2.5));
            const m = Math.max(1, Math.min(p.arms, ctx.arms.length));
            const floor = Math.floor(m);
            const armK = Math.floor(u0 * floor);
            const kin = evalSpiralKinematics(ctx, r);
            const tMyr = cohort.ageMyr;
            const phaseTarget = kin.dustPhaseRad + kin.driftPerUnitTime * (0.24 + tMyr * 0.03);
            const scatter = ((0.15 + 0.35 * p.flocc) / Math.max(m * .5, 1)) * (1.7 - 0.7 * aBlend);
            const phiArm = spiralArmAngleAtR(ctx, armK, r, phaseTarget) + g1 * scatter;
            const next = floor === m ? phiArm :
              spiralArmAngleAtR(ctx, Math.floor(u0 * (floor+1)), r, phaseTarget) + g1 * scatter;
            phi = (1 - aPos) * phi + aPos * (phiArm + smoothstep01(floor, floor+1, m) * (next - phiArm));
            inArm = true;
          }
        } else if (p.bar > 1e-3 && uSub < collShare + sepShare + polarShare + 0.18 * p.bar) {
          const bLen = Math.max(p.barLen, 0.25);
          const [u, v] = barPoint(u1, u3, p.barWidth ?? BAR_Q);
          const lx = u * bLen, ly = v * bLen;
          x = Math.cos(ctx.barAngleRad) * lx - Math.sin(ctx.barAngleRad) * ly;
          y = Math.sin(ctx.barAngleRad) * lx + Math.cos(ctx.barAngleRad) * ly;
          r = Math.hypot(x, y);
          phi = Math.atan2(y, x);
          comp = GalacticComponent.BAR;
        }

        if ((p.lopsidedM1 ?? 0) > 0 && comp === GalacticComponent.DISC) {
          r *= 1.0 + (p.lopsidedM1 ?? 0) * 0.38 * Math.tanh(r) * Math.cos(phi - 0.6);
          usedHubPos = false;
        }

        if (comp !== GalacticComponent.BAR && !usedHubPos) {
          x = r * Math.cos(phi);
          y = r * Math.sin(phi);
        }
        const flare = mixing * smoothstep01(1.45, 2.65, r);
        const zScale = inArm ? Math.max(p.thick * (.34 + .39 * flare), .014)
          : Math.max(p.thick * (.62 - .07 * mixing + .21 * flare), .018);
        z = evalDiscWarpZ(ctx, r, phi) + g2 * zScale;

        const [baseAge, baseZ, qGate] = evalTngStellarPopulation(
          ctx,
          r,
          Math.abs(g2) * zScale,
          inArm ? 0.85 * aBlend : 0.04,
          u0,
        );
        logZ = baseZ;
        const youngGate = knotsCont * qGate * (inArm ? aPos : .012);
        const association = cohort && uHr < .58;
        if (comp === GalacticComponent.BAR) age = 9.45 + .55 * uHr;
        else if (association) { age = 6 + Math.log10(1 + cohort.ageMyr); cohortBorn = true; }
        else age = Math.min(baseAge, 8.24 + 1.72 * uHr);
        if (association && comp !== GalacticComponent.BAR) z += evalCorrugationZ(ctx, x, y);

        if (ram > 1e-4 && age < 7.9 && r > 1.02) {
          const windDot = Math.cos(phi - ctx.ramAngleRad);
          if (windDot > 0) {
            const tail = ram * 0.92 * Math.pow(r - 1.0, 1.2) * windDot * (1.0 - smoothstep01(7.2, 7.9, age));
            x += Math.cos(ctx.ramAngleRad) * tail;
            y += Math.sin(ctx.ramAngleRad) * tail;
            z -= 0.14 * tail;
          }
        }

        const barGap = comp === GalacticComponent.DISC ? evalBarSweptGap(ctx, x, y) : 1.0;
        w = (maxPhysicalStarLum1e6LsunR(age) * relative) * (1.0 + 0.35 * aBlend * (inArm ? 1 : 0)) * barGap;
        if (association) w *= youngGate * cohort.weight * 4;
      }
    }

    const o = i * BASE_STAR_STRIDE;
    scratch[o + 0] = x;
    scratch[o + 1] = y;
    scratch[o + 2] = z;
    const ageNow = stellarAgeLogYears(age, p.catalogueClock && !cohortBorn ? time : 0);
    if (ageNow === undefined) w = 0;
    scratch[o + 3] = w;
    scratch[o + 4] = ageNow ?? -Infinity;
    scratch[o + 5] = logZ;
    scratch[o + 6] = comp;
    if (i < nShared) wSum += w;
  }

  if (wSum > 1e-12) {
    const scaleNorm = resolvedStarLum1e6LsunR / wSum;

    for (let i = 0; i < nStars; i++) {
      const o = i * BASE_STAR_STRIDE;
      const age = scratch[o + 4] ?? 9.2;
      if (age === -Infinity) continue;
      const w = scratch[o + 3] ?? 0;
      const finalLum = w * scaleNorm;
      const component = scratch[o + 6]!;
      writePoint(writer, scratch[o]!, scratch[o + 1]!, scratch[o + 2]!,
        finalLum, age, scratch[o + 5]!, .0005, pointMeta[2 * component + +(age < 7.5)]!, FIRST_FIELD_STAR + i);
    }
  }
}
