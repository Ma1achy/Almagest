import { hillFraction, rocheLimitM } from '../../core/physics/orbits/roche';
import { solarLuminosityW } from '../../core/physics/constants';
import { PC_PER_KM, childFrame, type Frame } from '../../core/physics/frames/coordinates';
import type { Moment } from '../time/clock';
import * as det from '../../core/math/det';
import { balance } from '../systems/bodies';
import { clamp } from '../systems/chance';
import { along, eccentricAnomaly } from '../../core/physics/orbits/ellipse';
import { orbitAxes, phaseOf, places } from '../systems/orbits/orbit';
import { AU, EARTH_KG, SUN_KG, luminosity, massOf, starsUnder, type StarSystem, type Vector3 } from '../systems/record';
import { gravityM3KgS2 as G, kepler3 } from '../../core/physics/orbits/period';
import { roundBoth, roundOne } from '../../core/physics/orbits/stability';
import type { DoublePlanetEvaluation, NestedWorldPairFrames, WorldPairRecord } from './types';

const SUN_W = solarLuminosityW;
const RAD_DEG = 180 / Math.PI;
const YEAR_S = 31557600;

export interface DoublePlanetQuery {
  readonly primaryMassKg: number;
  readonly primaryRadiusM: number;
  readonly primaryAlbedo?: number;
  readonly primaryPressurePa?: number;
  readonly primaryWarmthK?: number;
  readonly primaryWaterShare?: number;
  readonly secondaryMassKg: number;
  readonly secondaryRadiusM: number;
  readonly secondaryAlbedo?: number;
  readonly secondaryPressurePa?: number;
  readonly secondaryWarmthK?: number;
  readonly secondaryWaterShare?: number;
  readonly separationM: number;
  readonly hostStarMassKg: number;
  readonly hostLuminosityWatts: number;
  readonly heliocentricOrbitM: number;
  readonly heliocentricEccentricity?: number;
  readonly binaryStarSeparationM?: number;
  readonly binaryStarEccentricity?: number;
  readonly binaryStarSecondaryMassKg?: number;
  readonly binaryStarMode?: 'single' | 'circumstellar' | 'circumbinary';
}

export function evaluateDoublePlanet(q: DoublePlanetQuery): DoublePlanetEvaluation {
  const totalMassKg = q.primaryMassKg + q.secondaryMassKg;
  const rho1 = q.primaryMassKg / ((4 / 3) * Math.PI * det.whole(q.primaryRadiusM, 3));
  const rho2 = q.secondaryMassKg / ((4 / 3) * Math.PI * det.whole(q.secondaryRadiusM, 3));
  // source: Chandrasekhar 1969 fluid Roche limit d_R = 2.456 R_1 (rho_1 / rho_2)^(1/3)
  const roche1 = rocheLimitM(q.primaryRadiusM, rho1 / Math.max(rho2, 100), 'fluid');
  const roche2 = rocheLimitM(q.secondaryRadiusM, rho2 / Math.max(rho1, 100), 'fluid');
  const minimumSeparationM = Math.max(roche1, roche2, 2.2 * (q.primaryRadiusM + q.secondaryRadiusM));

  const ecc = q.heliocentricEccentricity ?? 0;
  const centralKg = q.hostStarMassKg + (q.binaryStarMode === 'circumbinary' ? q.binaryStarSecondaryMassKg ?? 0 : 0);
  const hillRadiusM = q.heliocentricOrbitM * hillFraction(totalMassKg / Math.max(centralKg, 0.05 * SUN_KG), ecc);
  // source: Domingos, Winter & Yokoyama 2006, MNRAS 373, 1227, long-term prograde satellite/binary stability ~0.40 R_H (conservative 0.35 R_H)
  const stableOuterM = 0.35 * hillRadiusM;
  const mutualDayS = kepler3(q.separationM, totalMassKg);
  const mutualDayHours = mutualDayS / 3600;

  // source: angular diameter 2 * arcsin(R_partner / d) from centre to centre
  const secondarySkyDiameterDeg = 2 * det.asin(clamp(q.secondaryRadiusM / q.separationM, 0, 1)) * RAD_DEG;
  const primarySkyDiameterDeg = 2 * det.asin(clamp(q.primaryRadiusM / q.separationM, 0, 1)) * RAD_DEG;

  // source: Gladman et al. 1996, Icarus 122, 166, mutual tidal despinning time from initial 8h spin, k2 = 0.30, Q = 100
  const omega0 = (2 * Math.PI) / (8 * 3600);
  const k2OverQ = 0.30 / 100;
  const lockS1 = (0.33 * q.primaryMassKg * omega0 * det.whole(q.separationM, 6)) / (3 * G * det.whole(q.secondaryMassKg, 2) * k2OverQ * det.whole(q.primaryRadiusM, 3));
  const lockS2 = (0.33 * q.secondaryMassKg * omega0 * det.whole(q.separationM, 6)) / (3 * G * det.whole(q.primaryMassKg, 2) * k2OverQ * det.whole(q.secondaryRadiusM, 3));
  const lockingTimeMyr = Math.max(lockS1, lockS2) / (1e6 * YEAR_S);

  // source: Sasaki, Barnes & O'Brien 2012, ApJ 754, 51 & Ochiai, Nagasawa & Ida 2014, ApJ 790, 92: solar tides extract binary angular momentum on tau ~ n_orb * a_hel^6 * M_pair / (3 G M_*^2 (k2/Q) R^5)
  const nPair = (2 * Math.PI) / mutualDayS;
  const reducedMass = (q.primaryMassKg * q.secondaryMassKg) / totalMassKg;
  const pairAngMom = reducedMass * det.whole(q.separationM, 2) * nPair;
  const solarTorque = 1.5 * G * (centralKg * centralKg) * k2OverQ * (det.whole(q.primaryRadiusM, 5) + det.whole(q.secondaryRadiusM, 5)) / det.whole(q.heliocentricOrbitM, 6);
  const stellarTideLifetimeGyr = (pairAngMom / Math.max(solarTorque, 1e-30)) / (1e9 * YEAR_S);

  const maxEclipseDurationS = ((q.primaryRadiusM + q.secondaryRadiusM) / (Math.PI * q.separationM)) * mutualDayS;
  const meanEclipseLossShare = clamp(maxEclipseDurationS / mutualDayS, 0, 0.5);

  const stellarFluxWm2 = q.hostLuminosityWatts / (4 * Math.PI * det.whole(q.heliocentricOrbitM, 2));
  const albedo2 = q.secondaryAlbedo ?? 0.30;
  const albedo1 = q.primaryAlbedo ?? 0.30;
  const partnerReflectedFluxWm2 = stellarFluxWm2 * albedo2 * det.whole(q.secondaryRadiusM / q.separationM, 2);
  // source: static equilibrium tidal bulge h = 1.5 (M_2 / M_1) (R_1 / a)^3 R_1; zero time-varying tidal heat after e = 0 mutual locking
  const permanentTidalBulgeM = 1.5 * (q.secondaryMassKg / q.primaryMassKg) * det.whole(q.primaryRadiusM / q.separationM, 3) * q.primaryRadiusM;
  const postLockTidalHeatWm2 = 0;

  let starOrbitStable = true;
  let binaryStarNote = 'Single host star: heliocentric orbit is undisturbed.';
  const mode = q.binaryStarMode ?? 'single';
  if (mode !== 'single' && q.binaryStarSeparationM && q.binaryStarSecondaryMassKg) {
    const mA = q.hostStarMassKg;
    const mB = q.binaryStarSecondaryMassKg;
    if (mode === 'circumbinary') {
      const mu = Math.min(mA, mB) / (mA + mB);
      const minA = roundBoth(mu, q.binaryStarEccentricity ?? 0) * q.binaryStarSeparationM;
      starOrbitStable = q.heliocentricOrbitM >= minA;
      binaryStarNote = starOrbitStable
        ? `Circumbinary P-type orbit (${(q.heliocentricOrbitM / AU).toFixed(2)} AU) lies safely outside Holman-Wiegert limit (${(minA / AU).toFixed(2)} AU).`
        : `Circumbinary orbit (${(q.heliocentricOrbitM / AU).toFixed(2)} AU) is inside the unstable zone (${(minA / AU).toFixed(2)} AU).`;
    } else {
      const mu = mB / (mA + mB);
      const maxA = roundOne(mu, q.binaryStarEccentricity ?? 0) * q.binaryStarSeparationM;
      starOrbitStable = q.heliocentricOrbitM <= maxA;
      binaryStarNote = starOrbitStable
        ? `Circumstellar S-type orbit (${(q.heliocentricOrbitM / AU).toFixed(2)} AU) lies safely inside companion limit (${(maxA / AU).toFixed(2)} AU).`
        : `Companion star at ${(q.binaryStarSeparationM / AU).toFixed(2)} AU destabilizes orbits beyond ${(maxA / AU).toFixed(2)} AU.`;
    }
  }

  const dynamicallyStable = q.separationM > minimumSeparationM && q.separationM < stableOuterM && stellarTideLifetimeGyr > 1.0 && starOrbitStable;

  const checkWorldHabitable = (massKg: number, albedo: number, pressurePa: number, waterShare: number, warmthK?: number) => {
    const massEarths = massKg / EARTH_KG;
    const effectiveSuns = (q.hostLuminosityWatts / SUN_W) * (1 - 0.5 * meanEclipseLossShare);
    const eqTempK = balance(effectiveSuns, q.heliocentricOrbitM / AU, albedo, ecc);
    const greenhouseK = clamp(33 * det.pow(pressurePa / 101325, 0.35), 0, 85);
    const surfaceK = warmthK ?? eqTempK + greenhouseK;
    return dynamicallyStable
      && massEarths >= 0.25 && massEarths <= 5.5
      && pressurePa >= 1.5e4 && pressurePa <= 6e5
      && waterShare >= 5e-5
      && surfaceK >= 260 && surfaceK <= 335
      && mutualDayHours <= 240;
  };

  const primaryHabitable = checkWorldHabitable(
    q.primaryMassKg,
    albedo1,
    q.primaryPressurePa ?? 101325,
    q.primaryWaterShare ?? 0.001,
    q.primaryWarmthK,
  );
  const secondaryHabitable = checkWorldHabitable(
    q.secondaryMassKg,
    albedo2,
    q.secondaryPressurePa ?? 101325,
    q.secondaryWaterShare ?? 0.001,
    q.secondaryWarmthK,
  );
  const bothHabitable = primaryHabitable && secondaryHabitable;
  const worksInBinaryStar = bothHabitable && (mode !== 'single' ? starOrbitStable : stellarTideLifetimeGyr > 2.0);

  return {
    separationM: q.separationM,
    rocheLimitM: minimumSeparationM,
    hillRadiusM,
    stableOuterM,
    mutualDayS,
    mutualDayHours,
    primarySkyDiameterDeg,
    secondarySkyDiameterDeg,
    lockingTimeMyr,
    stellarTideLifetimeGyr,
    maxEclipseDurationS,
    meanEclipseLossShare,
    partnerReflectedFluxWm2,
    permanentTidalBulgeM,
    postLockTidalHeatWm2,
    dynamicallyStable,
    primaryHabitable,
    secondaryHabitable,
    bothHabitable,
    worksInBinaryStar,
    binaryStarNote,
  };
}

export function worldPairsAt(system: StarSystem, moment: Moment): readonly WorldPairRecord[] {
  const where = places(system, moment);
  const out: WorldPairRecord[] = [];

  for (const twin of system.bodies) {
    if (!twin.twin || !twin.about || !twin.orbit) continue;
    const primary = system.bodies.find(b => b.id === twin.about);
    if (!primary || !primary.orbit || !primary.about) continue;

    const hostCenterM = where.get(primary.about) ?? [0, 0, 0];
    const baryAxes = orbitAxes(system, primary.about, primary.orbit);
    const baryTurn = phaseOf(system, primary.id, primary.orbit, moment);
    const baryRel = along(primary.orbit, eccentricAnomaly(baryTurn, primary.orbit.e), baryAxes);
    const barycentrePositionM: Vector3 = [
      hostCenterM[0] + baryRel[0],
      hostCenterM[1] + baryRel[1],
      hostCenterM[2] + baryRel[2],
    ];

    // source: exact two-body barycentric displacement r_1 = -m_2/(m_1+m_2) r_rel, r_2 = +m_1/(m_1+m_2) r_rel on rails at any 96-bit Moment
    const relAxes = orbitAxes(system, primary.id, twin.orbit);
    const relTurn = phaseOf(system, twin.id, twin.orbit, moment);
    const relVec = along(twin.orbit, eccentricAnomaly(relTurn, twin.orbit.e), relAxes);
    const totalMass = primary.mass + twin.mass;
    const s1 = -twin.mass / totalMass;
    const s2 = primary.mass / totalMass;
    const primaryOffsetFromBarycentreM: Vector3 = [relVec[0] * s1, relVec[1] * s1, relVec[2] * s1];
    const secondaryOffsetFromBarycentreM: Vector3 = [relVec[0] * s2, relVec[1] * s2, relVec[2] * s2];
    const primaryPositionM: Vector3 = [
      barycentrePositionM[0] + primaryOffsetFromBarycentreM[0],
      barycentrePositionM[1] + primaryOffsetFromBarycentreM[1],
      barycentrePositionM[2] + primaryOffsetFromBarycentreM[2],
    ];
    const secondaryPositionM: Vector3 = [
      barycentrePositionM[0] + secondaryOffsetFromBarycentreM[0],
      barycentrePositionM[1] + secondaryOffsetFromBarycentreM[1],
      barycentrePositionM[2] + secondaryOffsetFromBarycentreM[2],
    ];
    const dist = Math.max(det.hypot(relVec[0], relVec[1], relVec[2]), 1);
    const primaryToSecondaryUnit: Vector3 = [relVec[0] / dist, relVec[1] / dist, relVec[2] / dist];

    const hostStars = starsUnder(system, primary.about);
    const watts = hostStars.reduce((s, st) => s + luminosity(st), 0);
    const hostKg = massOf(system, primary.about) || SUN_KG;
    const hostPair = system.pairs.find(p => p.id === primary.about);
    const outerPair = system.pairs.find(p => p.members.includes(primary.about!));

    const evaluation = evaluateDoublePlanet({
      primaryMassKg: primary.mass,
      primaryRadiusM: primary.radius,
      primaryAlbedo: primary.make === 'sea' ? 0.29 : primary.make === 'ice' ? 0.5 : 0.18,
      primaryPressurePa: primary.air,
      primaryWarmthK: primary.warmth,
      primaryWaterShare: primary.mix?.water ?? (primary.make === 'sea' || primary.make === 'ice' ? 0.05 : 0),
      secondaryMassKg: twin.mass,
      secondaryRadiusM: twin.radius,
      secondaryAlbedo: twin.make === 'sea' ? 0.29 : twin.make === 'ice' ? 0.5 : 0.18,
      secondaryPressurePa: twin.air,
      secondaryWarmthK: twin.warmth,
      secondaryWaterShare: twin.mix?.water ?? (twin.make === 'sea' || twin.make === 'ice' ? 0.05 : 0),
      separationM: twin.orbit.a,
      hostStarMassKg: hostPair ? massOf(system, hostPair.members[0]) : hostKg,
      hostLuminosityWatts: watts,
      heliocentricOrbitM: primary.orbit.a,
      heliocentricEccentricity: primary.orbit.e,
      ...(hostPair
        ? {
            binaryStarMode: 'circumbinary' as const,
            binaryStarSeparationM: hostPair.orbit.a,
            binaryStarEccentricity: hostPair.orbit.e,
            binaryStarSecondaryMassKg: massOf(system, hostPair.members[1]),
          }
        : outerPair
          ? {
              binaryStarMode: 'circumstellar' as const,
              binaryStarSeparationM: outerPair.orbit.a,
              binaryStarEccentricity: outerPair.orbit.e,
              binaryStarSecondaryMassKg: massOf(system, outerPair.id) - hostKg,
            }
          : {}),
    });

    out.push({
      pairId: `${primary.id}+${twin.id}`,
      primaryId: primary.id,
      secondaryId: twin.id,
      hostId: primary.about,
      barycentrePositionM,
      primaryOffsetFromBarycentreM,
      secondaryOffsetFromBarycentreM,
      primaryPositionM,
      secondaryPositionM,
      primaryToSecondaryUnit,
      evaluation,
    });
  }
  return out;
}

export function nestedWorldPairFrames(
  system: StarSystem,
  systemFrame: Frame,
  moment: Moment,
): readonly NestedWorldPairFrames[] {
  const pairs = worldPairsAt(system, moment);
  const unitPc = PC_PER_KM / 1e3;
  return pairs.map(pair => {
    const barycentreFrame = childFrame(systemFrame, {
      id: `${systemFrame.id}/pair:${pair.pairId}`,
      kind: 'body',
      unitPc,
      offset: [...pair.barycentrePositionM],
      radius: Math.max(pair.evaluation.separationM * 2.5, 0.25 * pair.evaluation.hillRadiusM),
    });
    const u = pair.primaryToSecondaryUnit;
    const ref: Vector3 = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
    const yRaw: Vector3 = [
      ref[1] * u[2] - ref[2] * u[1],
      ref[2] * u[0] - ref[0] * u[2],
      ref[0] * u[1] - ref[1] * u[0],
    ];
    const yLen = Math.max(det.hypot(yRaw[0], yRaw[1], yRaw[2]), 1e-12);
    const y: Vector3 = [yRaw[0] / yLen, yRaw[1] / yLen, yRaw[2] / yLen];
    const z: Vector3 = [
      u[1] * y[2] - u[2] * y[1],
      u[2] * y[0] - u[0] * y[2],
      u[0] * y[1] - u[1] * y[0],
    ];
    const primaryRot = [...u, ...y, ...z];
    const secondaryRot = [-u[0], -u[1], -u[2], -y[0], -y[1], -y[2], ...z];
    const halfSep = 0.42 * pair.evaluation.separationM;
    const primaryFrame = childFrame(barycentreFrame, {
      id: `${barycentreFrame.id}/${pair.primaryId}`,
      kind: 'body',
      unitPc,
      offset: [...pair.primaryOffsetFromBarycentreM],
      rotation: primaryRot,
      radius: halfSep,
    });
    const secondaryFrame = childFrame(barycentreFrame, {
      id: `${barycentreFrame.id}/${pair.secondaryId}`,
      kind: 'body',
      unitPc,
      offset: [...pair.secondaryOffsetFromBarycentreM],
      rotation: secondaryRot,
      radius: halfSep,
    });
    return {
      pairId: pair.pairId,
      barycentreFrame,
      primaryFrame,
      secondaryFrame,
    };
  });
}
