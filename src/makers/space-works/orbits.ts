import { draw } from '../../core/chain';
import { failed, succeeded, type Result } from '../../core/result';
import { phase, rate, type Moment } from '../../universe/time/clock';
import { along, anomaly, orbitAxes, places } from '../../universe/systems/orbits/orbit';
import {
  bodyOf,
  gravity,
  kepler3,
  luminosity,
  massOf,
  stars,
  type Body,
  type Orbit,
  type StarSystem,
  type Vector3,
} from '../../universe/systems/record';
import type { SpaceWorkFault } from './faults';
import type { OrbitalPlacement, StationOrbitUse } from './design/parts';
import {
  ATOMIC_MASS_KG,
  ASTRONOMICAL_UNIT_M,
  BOLTZMANN_JK,
  FULL_TURN_RAD,
  GRAVITATIONAL_CONSTANT,
  SOLAR_LUMINOSITY_W,
  STEFAN_BOLTZMANN,
  clampRange,
  clampRatio,
  type Kelvin,
  type Metres,
  type Ratio,
  type Watts,
} from './units';

// source: src/makers/craft/round.ts mean molecular weight 2.3 u for H2/He envelopes and 30 u for N2/O2/CO2 atmospheres
export function atmosphericScaleHeightM(body: Body): Metres {
  if (body.air <= 1) return 0;
  const gMs2 = Math.max(0.02, gravity(body));
  const molecularMassKg = (body.make === 'giant' || body.make === 'neptune' ? 2.3 : 30) * ATOMIC_MASS_KG;
  return (BOLTZMANN_JK * Math.max(60, body.warmth)) / (molecularMassKg * gMs2);
}

// source: US Standard Atmosphere 1976: 2.5e-10 kg/m3 at 200 km, where sunlight heats what is left to some 1000 K; Bougher 1999: 250 K over Mars and Venus, whose carbon dioxide cools; Yelle & Miller 2004: 900 K over Jupiter
const THIN_KGM3 = 2.5e-10;
function highAir(body: Body): { readonly kelvin: number; readonly kgMol: number } {
  if (body.make === 'giant' || body.make === 'neptune') return { kelvin: 900, kgMol: 0.0023 };
  return { kelvin: body.make === 'sea' ? 1000 : 250, kgMol: 0.018 };
}
export function highScaleHeightM(body: Body): Metres {
  const { kelvin, kgMol } = highAir(body);
  return body.air > 1 ? (8.314462618 * kelvin) / (kgMol * Math.max(0.02, gravity(body))) : 0;
}
export function airDensityAtAltitudeKgM3(body: Body, altitudeM: Metres): number {
  const lowM = atmosphericScaleHeightM(body);
  if (lowM <= 0) return 0;
  const molecularMassKg = (body.make === 'giant' || body.make === 'neptune' ? 2.3 : 30) * ATOMIC_MASS_KG;
  const surfaceKgM3 = (body.air * molecularMassKg) / (BOLTZMANN_JK * Math.max(60, body.warmth));
  const thinM = lowM * Math.log(Math.max(1, surfaceKgM3 / THIN_KGM3));
  return altitudeM <= thinM ? surfaceKgM3 * Math.exp(-altitudeM / lowM) : Math.min(surfaceKgM3, THIN_KGM3) * Math.exp(-(altitudeM - thinM) / highScaleHeightM(body));
}

// source: Hill 1878 restricted three-body sphere of gravitational dominance r_H = a * (1 - e) * (m / (3 * M))^(1/3)
export function hillRadiusM(system: StarSystem, body: Body): Metres {
  if (!body.about || !body.orbit) return Infinity;
  const parentMassKg = massOf(system, body.about);
  if (parentMassKg <= 0) return Infinity;
  return body.orbit.a * (1 - body.orbit.e) * Math.cbrt(body.mass / (3 * parentMassKg));
}

// source: Roche 1849 rigid-satellite tidal disruption limit d = 1.26 * R_M * (rho_M / rho_m)^(1/3)
export function rocheLimitRigidM(hostBody: Body, satelliteMeanDensityKgM3 = 1800): Metres {
  const hostVolumeM3 = (4 / 3) * Math.PI * hostBody.radius ** 3;
  const hostDensityKgM3 = hostVolumeM3 > 0 ? hostBody.mass / hostVolumeM3 : 3000;
  return 1.26 * hostBody.radius * Math.cbrt(Math.max(0.05, hostDensityKgM3 / Math.max(100, satelliteMeanDensityKgM3)));
}

// source: Kepler synchronous orbital radius a_sync = (G * M * (P / (2 * pi))^2)^(1/3)
export function synchronousOrbitRadiusM(body: Body): Metres {
  const periodS = Math.abs(body.day);
  if (!(periodS > 60 && Number.isFinite(periodS))) return Infinity;
  return Math.cbrt((GRAVITATIONAL_CONSTANT * body.mass * periodS * periodS) / (FULL_TURN_RAD * FULL_TURN_RAD));
}

// source: planetary dynamo scaling requiring core mass and spin period < ~4.6 days, dipole trapping inside ~6 R_p
export function hasMagnetosphereProtection(body: Body, orbitalRadiusM: Metres): boolean {
  if (body.kind === 'star' || body.kind === 'comet') return false;
  const fastEnoughSpin = Math.abs(body.day) > 0 && Math.abs(body.day) < 4.0e5;
  const massiveCore = body.mass >= 1.5e24;
  return fastEnoughSpin && massiveCore && orbitalRadiusM <= 6.5 * body.radius;
}

export function systemTotalStarLuminosityW(system: StarSystem): Watts {
  let sumW = 0;
  for (const star of stars(system)) {
    sumW += luminosity(star);
  }
  return sumW > 0 ? sumW : SOLAR_LUMINOSITY_W;
}

export function distanceFromPrimaryStarM(system: StarSystem, body: Body): Metres {
  let current: Body | undefined = body;
  let semiMajorM = 0;
  for (let depth = 0; depth < 8 && current; depth++) {
    if (current.kind === 'star') return Math.max(current.radius * 4, semiMajorM);
    if (current.orbit) semiMajorM = current.orbit.a;
    current = current.about ? bodyOf(system, current.about) : undefined;
  }
  return semiMajorM > 0 ? semiMajorM : ASTRONOMICAL_UNIT_M;
}

export function eclipseShareForOrbit(hostRadiusM: Metres, orbitalRadiusM: Metres, orbitUse: StationOrbitUse): Ratio {
  if (orbitUse === 'balance-point' || orbitUse === 'close-to-star') return 0;
  if (orbitalRadiusM <= hostRadiusM) return 0.5;
  // source: cylindrical shadow fraction asin(R / r) / pi for low-inclination circular orbit
  const maxEclipse = Math.asin(clampRatio(hostRadiusM / orbitalRadiusM)) / Math.PI;
  return orbitUse === 'polar' ? maxEclipse * 0.45 : maxEclipse;
}

export function sinkTempForPlacementK(
  starLuminosityW: Watts,
  distanceToStarM: Metres,
  hostBody: Body,
  orbitalRadiusM: Metres,
): Kelvin {
  const starFlux = starLuminosityW / (4 * Math.PI * Math.max(1e7, distanceToStarM) ** 2);
  const viewFactor = hostBody.kind === 'star' ? 0 : 0.5 * (1 - Math.sqrt(Math.max(0, 1 - Math.min(0.98, hostBody.radius / Math.max(hostBody.radius * 1.01, orbitalRadiusM)) ** 2)));
  const hostThermalFlux = viewFactor * STEFAN_BOLTZMANN * Math.max(40, hostBody.warmth) ** 4;
  const incidentBgFlux = 0.12 * starFlux + hostThermalFlux;
  return clampRange(Math.pow(Math.max(1, incidentBgFlux) / STEFAN_BOLTZMANN, 0.25), 35, 650);
}

// source: Larson & Wertz 1999, SMAD: some 50 m/s a year over one place, 10 to 50 at a balance point; NASA 2010, some 60 for the ISS; the others OURS
export function stationKeepingDeltaVPerYearMs(placement: OrbitalPlacement): number {
  switch (placement.orbitUse) {
    case 'low':
      return placement.airDensityAtOrbitKgM3 > 1e-11 ? 65 : 24;
    case 'polar':
      return 32;
    case 'still':
      return 52;
    case 'balance-point':
      return placement.lagrangePoint === 'L1' || placement.lagrangePoint === 'L2' ? 45 : 14;
    case 'moon-orbit':
      return 38;
    case 'close-to-star':
      return 85;
  }
}

export function chooseOrbitalPlacement(
  system: StarSystem,
  hostBody: Body,
  orbitUse: StationOrbitUse,
  seed: number,
  secondaryBody?: Body,
): Result<OrbitalPlacement, SpaceWorkFault> {
  if (orbitUse === 'close-to-star') {
    const primaryStar = stars(system)[0] ?? hostBody;
    const lumRatio = Math.sqrt(systemTotalStarLuminosityW(system) / SOLAR_LUMINOSITY_W);
    const minRadiusM = Math.max(primaryStar.radius * 8, 0.06 * ASTRONOMICAL_UNIT_M * lumRatio);
    const maxRadiusM = Math.max(minRadiusM * 1.5, 0.36 * ASTRONOMICAL_UNIT_M * lumRatio);
    const orbitalRadiusM = minRadiusM * Math.pow(maxRadiusM / minRadiusM, draw(seed, 'orbit.star-dist'));
    const orbit: Orbit = {
      a: orbitalRadiusM,
      e: 0.01 * draw(seed, 'orbit.e'),
      inc: 0.32 * (draw(seed, 'orbit.inc') - 0.5),
      node: FULL_TURN_RAD * draw(seed, 'orbit.node'),
      peri: FULL_TURN_RAD * draw(seed, 'orbit.peri'),
      phase: draw(seed, 'orbit.phase'),
    };
    return succeeded({
      hostBodyId: primaryStar.id,
      orbitUse: 'close-to-star',
      orbit,
      altitudeM: orbitalRadiusM - primaryStar.radius,
      orbitalRadiusM,
      periodS: kepler3(orbitalRadiusM, primaryStar.mass),
      airDensityAtOrbitKgM3: 0,
      scaleHeightM: 0,
      magnetosphereProtected: false,
    });
  }

  if (orbitUse === 'moon-orbit') {
    const moon =
      secondaryBody ??
      system.bodies.find(b => b.kind === 'moon' && b.about === hostBody.id) ??
      hostBody;
    const scaleM = atmosphericScaleHeightM(moon);
    const hillM = hillRadiusM(system, moon);
    const lowAltM = Math.max(45 * scaleM, 0.04 * moon.radius, 25000);
    const orbitalRadiusM = moon.radius + lowAltM;
    if (Number.isFinite(hillM) && orbitalRadiusM >= 0.45 * hillM) {
      return failed({
        kind: 'no-room-to-orbit',
        bodyId: moon.id,
        leastRadiusM: orbitalRadiusM,
        mostRadiusM: 0.45 * hillM,
      });
    }
    const altitudeM = orbitalRadiusM - moon.radius;
    const orbit: Orbit = {
      a: orbitalRadiusM,
      e: 0.004 * draw(seed, 'orbit.moon.e'),
      inc: 0.45 * draw(seed, 'orbit.moon.inc'),
      node: FULL_TURN_RAD * draw(seed, 'orbit.moon.node'),
      peri: 0,
      phase: draw(seed, 'orbit.moon.phase'),
    };
    return succeeded({
      hostBodyId: moon.id,
      secondaryBodyId: hostBody.id !== moon.id ? hostBody.id : undefined,
      orbitUse: 'moon-orbit',
      orbit,
      altitudeM,
      orbitalRadiusM,
      periodS: kepler3(orbitalRadiusM, moon.mass),
      airDensityAtOrbitKgM3: airDensityAtAltitudeKgM3(moon, altitudeM),
      scaleHeightM: highScaleHeightM(moon),
      magnetosphereProtected: hasMagnetosphereProtection(hostBody, moon.orbit?.a ?? orbitalRadiusM),
    });
  }

  if (orbitUse === 'balance-point' && hostBody.about && hostBody.orbit) {
    const parentId = hostBody.about;
    const parentMass = massOf(system, parentId);
    const points: readonly ('L1' | 'L2' | 'L4' | 'L5')[] = ['L4', 'L5', 'L1', 'L2'];
    const lagrangePoint = points[Math.floor(draw(seed, 'orbit.lp') * points.length) % points.length]!;
    const hillFrac = Math.cbrt(hostBody.mass / Math.max(1, 3 * parentMass));
    const baseOrbit = hostBody.orbit;
    const semiMajorM =
      lagrangePoint === 'L1'
        ? baseOrbit.a * Math.max(0.5, 1 - hillFrac)
        : lagrangePoint === 'L2'
          ? baseOrbit.a * (1 + hillFrac)
          : baseOrbit.a;
    const phaseShift =
      lagrangePoint === 'L4' ? 1 / 6 : lagrangePoint === 'L5' ? -1 / 6 : 0;
    const wrappedPhase = (baseOrbit.phase + phaseShift + 1) % 1;
    const orbit: Orbit = {
      a: semiMajorM,
      e: baseOrbit.e,
      inc: baseOrbit.inc,
      node: baseOrbit.node,
      peri: baseOrbit.peri,
      phase: wrappedPhase,
    };
    return succeeded({
      hostBodyId: parentId,
      secondaryBodyId: hostBody.id,
      orbitUse: 'balance-point',
      lagrangePoint,
      orbit,
      altitudeM: Math.abs(semiMajorM - baseOrbit.a) || semiMajorM * 0.5,
      orbitalRadiusM: semiMajorM,
      periodS: kepler3(baseOrbit.a, parentMass + hostBody.mass),
      airDensityAtOrbitKgM3: 0,
      scaleHeightM: 0,
      magnetosphereProtected: false,
    });
  }

  const scaleM = atmosphericScaleHeightM(hostBody);
  const hillM = hillRadiusM(system, hostBody);
  const minSafeRadiusM = hostBody.radius + Math.max(46 * scaleM, 0.02 * hostBody.radius, 80000);
  const maxSafeRadiusM = Math.min(
    Number.isFinite(hillM) ? 0.38 * hillM : hostBody.radius * 35,
    hostBody.ring ? 0.92 * hostBody.ring.inner : Infinity,
  );

  if (orbitUse === 'still') {
    const syncRadiusM = synchronousOrbitRadiusM(hostBody);
    if (!Number.isFinite(syncRadiusM) || syncRadiusM <= minSafeRadiusM || syncRadiusM >= maxSafeRadiusM) {
      return failed({
        kind: 'no-synchronous-orbit',
        bodyId: hostBody.id,
        syncRadiusM,
        hillRadiusM: hillM,
        bodyRadiusM: hostBody.radius,
      });
    }
    const altitudeM = syncRadiusM - hostBody.radius;
    const orbit: Orbit = {
      a: syncRadiusM,
      e: 0.0005 * draw(seed, 'orbit.still.e'),
      inc: 0.008 * draw(seed, 'orbit.still.inc'),
      node: FULL_TURN_RAD * draw(seed, 'orbit.still.node'),
      peri: 0,
      phase: draw(seed, 'orbit.still.phase'),
    };
    return succeeded({
      hostBodyId: hostBody.id,
      orbitUse: 'still',
      orbit,
      altitudeM,
      orbitalRadiusM: syncRadiusM,
      periodS: kepler3(syncRadiusM, hostBody.mass),
      airDensityAtOrbitKgM3: airDensityAtAltitudeKgM3(hostBody, altitudeM),
      scaleHeightM: highScaleHeightM(hostBody),
      magnetosphereProtected: hasMagnetosphereProtection(hostBody, syncRadiusM),
    });
  }

  const highCapM = Math.min(maxSafeRadiusM, hostBody.radius + 3 * (minSafeRadiusM - hostBody.radius));
  if (highCapM <= minSafeRadiusM) {
    return failed({
      kind: 'no-room-to-orbit',
      bodyId: hostBody.id,
      leastRadiusM: minSafeRadiusM,
      mostRadiusM: maxSafeRadiusM,
    });
  }
  const orbitalRadiusM = minSafeRadiusM * Math.pow(highCapM / minSafeRadiusM, draw(seed, 'orbit.alt'));
  const altitudeM = orbitalRadiusM - hostBody.radius;
  const inclinationRad =
    orbitUse === 'polar'
      ? Math.PI * (0.48 + 0.08 * draw(seed, 'orbit.polar.inc'))
      : 0.92 * Math.pow(draw(seed, 'orbit.low.inc'), 0.75);
  const orbit: Orbit = {
    a: orbitalRadiusM,
    e: 0.003 * draw(seed, 'orbit.low.e'),
    inc: inclinationRad,
    node: FULL_TURN_RAD * draw(seed, 'orbit.low.node'),
    peri: FULL_TURN_RAD * draw(seed, 'orbit.low.peri'),
    phase: draw(seed, 'orbit.low.phase'),
  };
  return succeeded({
    hostBodyId: hostBody.id,
    orbitUse: orbitUse === 'balance-point' ? 'low' : orbitUse,
    orbit,
    altitudeM,
    orbitalRadiusM,
    periodS: kepler3(orbitalRadiusM, hostBody.mass),
    airDensityAtOrbitKgM3: airDensityAtAltitudeKgM3(hostBody, altitudeM),
    scaleHeightM: highScaleHeightM(hostBody),
    magnetosphereProtected: hasMagnetosphereProtection(hostBody, orbitalRadiusM),
  });
}

export interface OrbitalStateAtMoment {
  readonly systemPositionM: Vector3;
  readonly hostOffsetM: Vector3;
  readonly velocityMs: Vector3;
  readonly turnPhase: Ratio;
}

export function evaluatePlacementAtMoment(
  system: StarSystem,
  placement: OrbitalPlacement,
  atMoment: Moment,
  overrideRadiusM?: Metres,
): OrbitalStateAtMoment {
  const bodyPositions = places(system, atMoment);
  const hostCenterM: Vector3 = bodyPositions.get(placement.hostBodyId) ?? [0, 0, 0];
  const hostMassKg = Math.max(1e12, massOf(system, placement.hostBodyId));
  const semiMajorM = overrideRadiusM !== undefined && overrideRadiusM > 0 ? overrideRadiusM : placement.orbit.a;
  const periodS =
    placement.orbitUse === 'balance-point'
      ? placement.periodS
      : kepler3(semiMajorM, hostMassKg);
  const rawPhase = phase(atMoment, rate(periodS)) + placement.orbit.phase;
  const turnPhase = rawPhase - Math.floor(rawPhase);
  const activeOrbit: Orbit = { ...placement.orbit, a: semiMajorM };
  const ax = orbitAxes(system, placement.hostBodyId, activeOrbit);
  const eccAnom = anomaly(turnPhase, activeOrbit.e);
  const hostOffsetM = along(activeOrbit, eccAnom, ax);

  const sinE = Math.sin(eccAnom);
  const cosE = Math.cos(eccAnom);
  const denom = Math.max(1e-6, 1 - activeOrbit.e * cosE);
  const meanMotion = FULL_TURN_RAD / Math.max(1, periodS);
  const speedScale = (meanMotion * semiMajorM) / denom;
  const vxLocal = -sinE * speedScale;
  const vyLocal = Math.sqrt(Math.max(0, 1 - activeOrbit.e * activeOrbit.e)) * cosE * speedScale;
  const pAxis = ax[0];
  const qAxis = ax[1];
  const velocityMs: Vector3 = [
    pAxis[0] * vxLocal + qAxis[0] * vyLocal,
    pAxis[1] * vxLocal + qAxis[1] * vyLocal,
    pAxis[2] * vxLocal + qAxis[2] * vyLocal,
  ];

  return {
    systemPositionM: [
      hostCenterM[0] + hostOffsetM[0],
      hostCenterM[1] + hostOffsetM[1],
      hostCenterM[2] + hostOffsetM[2],
    ],
    hostOffsetM,
    velocityMs,
    turnPhase,
  };
}
