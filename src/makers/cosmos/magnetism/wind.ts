import { protonKg } from '../../../core/physics/constants';
import { childOf, draw } from '../../../core/random/chain';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import { phase, rate, steps, window, words, type Moment } from '../../../universe/time/clock';
import { AU } from '../../../universe/systems/record';
import type { FieldModel, StellarWindSample, WorldBubble } from './records';
import { reachRadii, stormDrive, windDensityCm3, windRadialNt, windSpeedKmS, windYouth } from './scaling';

const MU0 = 4e-7 * Math.PI;
const PROTON_KG = protonKg;

function unit3(v: Vector3): Vector3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 1e-12 ? [v[0] / len, v[1] / len, v[2] / len] : [1, 0, 0];
}

export interface WindStarInput {
  readonly seed: number;
  readonly luminosityW: number;
  readonly ageGyr: number;
  readonly rotationPeriodS: number;
  readonly radiusM: number;
  readonly flareActivity?: number;
}

export const noStellarWind: StellarWindSample = {
  distanceM: 0, distanceAu: 0, speedKmS: 0, radialVelocityMs: [0, 0, 0], protonDensityCm3: 0,
  fieldVectorNt: [0, 0, 0], fieldMagnitudeNt: 0, dynamicPressurePa: 0,
  temperatureK: 0, gustFactor: 0, cmeActive: false, stormDrive: 0,
};

// source: Parker 1958 ApJ 128, 664 & Wood et al. 2005 ApJL 628, L143 young-star wind scaling + src/kinds/cosmos/aurora/magnetism.ts windAt
export function stellarWindAt(
  star: WindStarInput,
  positionFromStarM: Vector3,
  moment: Moment = 0n,
): StellarWindSample {
  const distanceM = Math.max(star.radiusM * 1.05, Math.hypot(positionFromStarM[0], positionFromStarM[1], positionFromStarM[2]));
  const dAu = distanceM / AU;
  const rHat = unit3(positionFromStarM);
  const seed = childOf(star.seed, 'body', 11);

  const youthFactor = windYouth(star.ageGyr);
  const baseSpeedKmS = windSpeedKmS(dAu, draw(seed, 'field.wind-base'));

  // source: corotating high-speed stream gusts from coronal holes + transient CME gusts delayed by d / v_wind
  const travelS = distanceM / (baseSpeedKmS * 1e3);
  const launchMoment = moment - steps(Math.min(1e11, travelS));
  const rotS = Math.max(3600, Math.abs(star.rotationPeriodS));
  const streamLon = Math.atan2(positionFromStarM[1], positionFromStarM[0]) - 2 * Math.PI * phase(launchMoment, rate(rotS));
  const cirStream = 0.5 + 0.5 * Math.cos(2 * streamLon + 2 * Math.PI * draw(seed, 'field.wind-stream'));

  const cmeWindow = window(launchMoment, steps(16 * 3600));
  const [cmeSlot] = words(cmeWindow.number);
  const activity = Math.max(0.05, star.flareActivity ?? Math.min(25, youthFactor ** 0.7));
  const cmeChance = Math.min(0.65, 0.045 * activity);
  const cmeHit = draw(seed, 'field.cme-hit', cmeSlot) < cmeChance
    && cmeWindow.share > 0.15
    && cmeWindow.share < 0.65;
  const cmeBoost = cmeHit ? 1.8 + 1.4 * draw(seed, 'field.cme-strength', cmeSlot) : 1;

  const gustFactor = (0.85 + 0.45 * cirStream) * (cmeHit ? 1.65 : 1);
  const speedKmS = baseSpeedKmS * gustFactor;
  const protonDensityCm3 = windDensityCm3(youthFactor, star.luminosityW, dAu, speedKmS) * cmeBoost;

  const radialNt = windRadialNt(youthFactor, dAu) * (cmeHit ? 2.4 : 1);
  const omega = (2 * Math.PI) / rotS;
  const xy = Math.hypot(positionFromStarM[0], positionFromStarM[1]);
  const sinTheta = xy / distanceM;
  const spiralRatio = (omega * distanceM * sinTheta) / (speedKmS * 1e3);
  const azimuthalNt = -radialNt * spiralRatio;
  const phiHat: Vector3 = xy > 1e-6 ? [-positionFromStarM[1] / xy, positionFromStarM[0] / xy, 0] : [0, 1, 0];

  const signSector = Math.cos(streamLon) >= 0 ? 1 : -1;
  const fieldVectorNt: Vector3 = [
    signSector * (radialNt * rHat[0] + azimuthalNt * phiHat[0]),
    signSector * (radialNt * rHat[1] + azimuthalNt * phiHat[1]),
    signSector * (radialNt * rHat[2] + azimuthalNt * phiHat[2]),
  ];
  const fieldMagnitudeNt = Math.hypot(fieldVectorNt[0], fieldVectorNt[1], fieldVectorNt[2]);
  const dynamicPressurePa = PROTON_KG * protonDensityCm3 * 1e6 * ((speedKmS * 1e3) ** 2);
  // source: Marsch et al. 1982 JGR 87, 52 radial solar wind proton cooling T(r) ~ 1.2e5 K * r_AU^-0.7
  const temperatureK = 1.2e5 * (dAu ** -0.7) * (cmeHit ? 2.5 : 1);
  const drive = stormDrive(speedKmS, fieldMagnitudeNt);

  return {
    distanceM,
    distanceAu: dAu,
    speedKmS,
    radialVelocityMs: [rHat[0] * speedKmS * 1e3, rHat[1] * speedKmS * 1e3, rHat[2] * speedKmS * 1e3],
    protonDensityCm3,
    fieldVectorNt,
    fieldMagnitudeNt,
    dynamicPressurePa,
    temperatureK,
    gustFactor,
    cmeActive: cmeHit,
    stormDrive: drive,
  };
}

// source: Chapman & Ferraro 1931; Shue et al. 1997 JGR 102, 9497 magnetopause shape r(theta) = r0 * (2 / (1 + cos theta))^alpha; Farris & Russell 1994 bow shock
export function worldBubbleOf(
  worldField: FieldModel,
  wind: StellarWindSample,
  surfacePressurePa = worldField.profile.surfacePressurePa,
): WorldBubble {
  const rP = worldField.radiusM;
  const totalWindPa = Math.max(1e-16, wind.dynamicPressurePa + ((wind.fieldMagnitudeNt * 1e-9) ** 2) / (2 * MU0));
  const dipoleReachRadii = worldField.surfaceEquatorialDipoleT > 0
    ? reachRadii(worldField.surfaceEquatorialDipoleT, totalWindPa)
    : 0;

  let shieldKind: WorldBubble['shieldKind'];
  let standoffRadii: number;
  if (dipoleReachRadii > 1.08) {
    shieldKind = 'magnetosphere';
    standoffRadii = dipoleReachRadii;
  } else if (worldField.regime === 'crustal-patches' && worldField.surfaceMaxT > 0) {
    const patchReach = ((1.44 * worldField.surfaceMaxT) ** (1 / 3)) / ((2 * MU0 * totalWindPa) ** (1 / 6));
    shieldKind = patchReach > 1.01 ? 'crustal-umbrellas' : surfacePressurePa > 50 ? 'ionosphere-induced' : 'bare';
    standoffRadii = Math.max(1.03, Math.min(1.35, patchReach));
  } else if (surfacePressurePa > 100) {
    // source: Luhmann 1986 Space Sci. Rev. 44, 241 Venus/Mars induced ionospheric magnetopause ~1.05-1.12 R_p
    shieldKind = 'ionosphere-induced';
    standoffRadii = 1.08;
  } else {
    shieldKind = 'bare';
    standoffRadii = 1.0;
  }

  const magnetopauseRadiusM = standoffRadii * rP;
  const bowShockRadiusM = shieldKind === 'bare' ? rP : 1.28 * magnetopauseRadiusM;
  // source: Shue et al. 1997 flaring exponent alpha ~ 0.58 + 0.01 * stormDrive
  const flaringAlpha = Math.min(0.82, 0.58 + 0.012 * Math.min(15, wind.stormDrive));
  const polarCapColatitudeRad = shieldKind === 'magnetosphere'
    ? Math.asin(Math.min(1, Math.sqrt(1.02 / standoffRadii)))
    : 0.5 * Math.PI;
  const openSkyShare = shieldKind === 'magnetosphere'
    ? 1 - Math.cos(polarCapColatitudeRad)
    : shieldKind === 'crustal-umbrellas'
      ? 0.82
      : 1;

  return {
    shieldKind,
    magnetopauseRadiusM,
    magnetopauseRadii: standoffRadii,
    bowShockRadiusM,
    flaringAlpha,
    polarCapColatitudeRad,
    openSkyShare,
    magnetopauseDistanceAtAngleM(angleFromStarRad: number) {
      if (shieldKind === 'bare') return rP;
      const denom = Math.max(0.06, 1 + Math.cos(angleFromStarRad));
      return magnetopauseRadiusM * ((2 / denom) ** flaringAlpha);
    },
  };
}
