import * as det from '../../../../../core/math/det';
import { stellarML } from '../../physics/galaxy-model';
import { type StarsPlaceState, type StellarAgeBandState } from '../types';
import { clamp } from '../../../../../core/math/vec';
import { type GalaxyLaws } from '../face';

export function computeStarsAtPlace(
  laws: GalaxyLaws,
  rKpc: number,
  zKpc: number,
  heightAboveWarpKpc: number,
  armRidge: number,
  unevenStarFactor: number,
  chem: { oxygenOh12: number; ironDex: number; alphaDex: number },
  deltaGyr: number,
): StarsPlaceState {
  const rd = Math.max(0.25, laws.record.shape.discScaleKpc);
  const hzOld = Math.max(0.12, laws.record.shape.discHeightKpc);
  const bulgeShareTotal = laws.record.causes.bulgeShare;
  const totalStellarMass = laws.record.causes.stellarMassMsun;
  const discMassTotal = totalStellarMass * (1 - bulgeShareTotal);
  const bulgeMassTotal = totalStellarMass * bulgeShareTotal;
  const sfrNow = laws.record.causes.sfrMsunPerYr * clamp(det.exp(-deltaGyr / 6), 0.05, 3);

  const barBoost = 1 + 0.55 * laws.record.shape.barStrength * det.exp(-(det.whole((rKpc / Math.max(0.3, laws.record.shape.barLengthKpc)), 2)));

  // source: vertical sech^2 profiles: young stars h_z ~ 45 pc, 10-100 Myr ~ 95 pc, 0.1-1 Gyr ~ 190 pc, >1 Gyr thin+thick disc ~ hzOld
  const sech2Profile = (zKpc: number, hKpc: number) => {
    const u = Math.min(25, Math.abs(zKpc) / hKpc);
    const ch = 0.5 * (det.exp(u) + det.exp(-u));
    return 1 / (2 * hKpc * 1000 * ch * ch);
  };

  const radialDiscSurface = (scaleKpc: number, totalMsun: number) =>
    (totalMsun / (2 * Math.PI * det.whole((scaleKpc * 1000), 2))) * det.exp(-rKpc / scaleKpc);

  const massUnder10Total = sfrNow * 1e7;
  const mass10To100Total = sfrNow * 9e7 * 0.92;
  const mass100To1000Total = Math.min(0.25 * discMassTotal, sfrNow * 9e8 * 0.85);
  const massOver1GyrDiscTotal = Math.max(0, discMassTotal - massUnder10Total - mass10To100Total - mass100To1000Total);

  const armMod0 = 0.35 + 2.4 * armRidge * laws.record.shape.armStrength;
  const armMod1 = 0.55 + 1.35 * armRidge * laws.record.shape.armStrength;
  const armMod2 = 0.8 + 0.45 * armRidge * laws.record.shape.armStrength;
  const armMod3 = (0.9 + 0.22 * armRidge * laws.record.shape.armStrength) * unevenStarFactor * barBoost;

  const rho0 = radialDiscSurface(1.05 * rd, massUnder10Total) * sech2Profile(heightAboveWarpKpc, 0.048) * armMod0;
  const rho1 = radialDiscSurface(1.02 * rd, mass10To100Total) * sech2Profile(heightAboveWarpKpc, 0.095) * armMod1;
  const rho2 = radialDiscSurface(0.98 * rd, mass100To1000Total) * sech2Profile(heightAboveWarpKpc, Math.min(hzOld, 0.21)) * armMod2;
  const rho3Disc =
    radialDiscSurface(rd, 0.82 * massOver1GyrDiscTotal) * sech2Profile(heightAboveWarpKpc, hzOld) * armMod3 +
    radialDiscSurface(1.15 * rd, 0.18 * massOver1GyrDiscTotal) * sech2Profile(heightAboveWarpKpc, 2.4 * hzOld);

  // source: Hernquist 1990 ApJ 356 359 spheroid density M a / (2 pi r (r + a)^3) with axis flattening q
  const qBulge = Math.max(0.38, laws.record.shape.bulgeAxisRatio);
  const aBulgeKpc = Math.max(0.08, laws.record.shape.bulgeRadiusKpc / 1.8153);
  const mBulgeR = Math.max(0.03, det.hypot(rKpc, zKpc / qBulge));
  const rhoBulge =
    ((bulgeMassTotal * aBulgeKpc) / (2 * Math.PI * qBulge * mBulgeR * det.whole((mBulgeR + aBulgeKpc), 3))) * 1e-9;

  // source: Bland-Hawthorn & Gerhard 2016 ARA&A 54 529 stellar halo ~1-2% of stellar mass with r^-3.2 power-law falloff
  const haloStarMass = 0.015 * totalStellarMass;
  const aHaloStarKpc = 2.8 * rd;
  const rHaloStar = Math.max(0.2, det.hypot(rKpc, zKpc / 0.75));
  const rhoStellarHalo =
    ((haloStarMass * aHaloStarKpc) / (2 * Math.PI * 0.75 * rHaloStar * det.whole((rHaloStar + aHaloStarKpc), 3))) * 1e-9;

  const rho3 = rho3Disc + rhoBulge + rhoStellarHalo;

  const ml0 = Math.max(0.03, stellarML(6.6, chem.ironDex));
  const ml1 = Math.max(0.08, stellarML(7.55, chem.ironDex));
  const ml2 = Math.max(0.25, stellarML(8.55, chem.ironDex));
  const ml3 = Math.max(0.9, stellarML(Math.min(10.1, 9.75 + 0.25 * (rhoBulge / Math.max(1e-18, rho3))), chem.ironDex - 0.15));

  const under10Myr: StellarAgeBandState = {
    label: 'under-10-myr',
    massMsunPc3: rho0,
    lightLsunPc3: rho0 / ml0,
    logAgeYr: 6.6,
    ironDex: chem.ironDex,
    alphaDex: chem.alphaDex,
  };
  const from10To100Myr: StellarAgeBandState = {
    label: '10-to-100-myr',
    massMsunPc3: rho1,
    lightLsunPc3: rho1 / ml1,
    logAgeYr: 7.55,
    ironDex: chem.ironDex,
    alphaDex: chem.alphaDex,
  };
  const from100MyrTo1Gyr: StellarAgeBandState = {
    label: '100-myr-to-1-gyr',
    massMsunPc3: rho2,
    lightLsunPc3: rho2 / ml2,
    logAgeYr: 8.55,
    ironDex: chem.ironDex - 0.05,
    alphaDex: chem.alphaDex + 0.03,
  };
  const oldAgeGyr = clamp(laws.record.causes.meanStellarAgeGyr + deltaGyr, 1.2, 13.6);
  const oldIron = (rho3Disc * (chem.ironDex - 0.12) + rhoBulge * (chem.ironDex - 0.05) + rhoStellarHalo * -1.35) / Math.max(1e-18, rho3);
  const oldAlpha = (rho3Disc * (chem.alphaDex + 0.08) + rhoBulge * 0.25 + rhoStellarHalo * 0.35) / Math.max(1e-18, rho3);
  const over1Gyr: StellarAgeBandState = {
    label: 'over-1-gyr',
    massMsunPc3: rho3,
    lightLsunPc3: rho3 / ml3,
    logAgeYr: det.log10(oldAgeGyr * 1e9),
    ironDex: oldIron,
    alphaDex: oldAlpha,
  };

  const totalMass = rho0 + rho1 + rho2 + rho3;
  const totalLight = under10Myr.lightLsunPc3 + from10To100Myr.lightLsunPc3 + from100MyrTo1Gyr.lightLsunPc3 + over1Gyr.lightLsunPc3;
  const safeTotal = Math.max(1e-20, totalMass);
  const meanAgeGyr =
    (rho0 * 0.004 + rho1 * 0.038 + rho2 * 0.42 + rho3 * oldAgeGyr) / safeTotal;
  const meanIronDex =
    (rho0 * under10Myr.ironDex + rho1 * from10To100Myr.ironDex + rho2 * from100MyrTo1Gyr.ironDex + rho3 * over1Gyr.ironDex) / safeTotal;
  const meanAlphaDex =
    (rho0 * under10Myr.alphaDex + rho1 * from10To100Myr.alphaDex + rho2 * from100MyrTo1Gyr.alphaDex + rho3 * over1Gyr.alphaDex) / safeTotal;

  // source: Kroupa 2001 MNRAS 322 231 mean stellar+remnant system mass ~0.5 Msun -> 2 stars/Msun (matching scene/crowd.ts)
  const numberPerPc3 = totalMass * 2;

  return {
    under10Myr,
    from10To100Myr,
    from100MyrTo1Gyr,
    over1Gyr,
    bulgeShareHere: rhoBulge / safeTotal,
    haloShareHere: rhoStellarHalo / safeTotal,
    massMsunPc3: totalMass,
    lightLsunPc3: totalLight,
    numberPerPc3,
    meanAgeGyr,
    meanIronDex,
    meanAlphaDex,
  };
}
