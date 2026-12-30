import * as det from '../../../core/math/det';
import {
  gasConstantJMolK,
  gravityM3KgS2,
  solarMassKg,
  solarRadiusM,
  stefanWm2K4,
} from '../../../core/physics/constants';
import { luminosityW, temperatureKFromFlux } from '../../../core/physics/light/stellar';
import { gasScaleM } from '../../../core/physics/matter/gas-scale';
import { boilingK, solvents } from '../../../core/physics/matter/solvents';
import { escapingSilicate } from './escape';
import { kepler3 } from '../../../core/physics/orbits/period';
import { hillFraction, rocheLimitM } from '../../../core/physics/orbits/roche';
import { equilibriumRangeM } from '../../../core/physics/orbits/tides';
import type { FigureSolution, StrangeWorldRecord } from './record';
import { meanMolarMassKgMol, solveFigure } from './shape';

// source: cloud/wild-worlds wild-worlds/laws.ts
export const CELSIUS_ZERO_K = 273.15;

// source: cloud/wild-worlds wild-worlds/laws.ts (shineOf, orbitFor, year, halfWidth)
export const starPowerW = (temperatureK: number, radiusSuns: number): number =>
  luminosityW(radiusSuns * solarRadiusM, temperatureK);

export const orbitDistanceForFluxM = (powerW: number, fluxWm2: number): number =>
  Math.sqrt(powerW / (4 * Math.PI * fluxWm2));

export const orbitalPeriodS = (semiMajorAxisM: number, totalMassKg: number): number =>
  kepler3(semiMajorAxisM, totalMassKg);

export const angularHalfWidthDeg = (radiusM: number, distanceM: number): number =>
  det.asin(Math.min(1, radiusM / Math.max(1e-9, distanceM))) * (180 / Math.PI);

// source: ideal gas equation rho = P * M / (R * T), cloud/wild-worlds wild-worlds/laws.ts (density, push, feelsLike)
export const gasDensityKgM3 = (pressurePa: number, temperatureK: number, molarKg: number): number =>
  (pressurePa * molarKg) / (gasConstantJMolK * Math.max(1, temperatureK));

export const windPushPa = (densityKgM3: number, speedMS: number): number =>
  0.5 * densityKgM3 * speedMS * speedMS;

// source: Earth sea-level standard air density 1.225 kg/m^3 (ISA)
export const equivalentEarthWindMS = (densityKgM3: number, speedMS: number): number =>
  speedMS * Math.sqrt(Math.max(0, densityKgM3) / 1.225);

// source: cloud/wild-worlds wild-worlds/laws.ts (leafLight, eclipse, tide, wave, shelf)
export const levelVsFacingLight = (elevationDeg: number): { readonly level: number; readonly facing: number } => ({
  level: Math.max(0, det.sin(elevationDeg * (Math.PI / 180))),
  facing: elevationDeg > 0 ? 1 : 0,
});

export const eclipseDurationS = (hostRadiusM: number, orbitRadiusM: number, periodS: number): number =>
  periodS * det.asin(Math.min(1, hostRadiusM / Math.max(1e-9, orbitRadiusM))) / Math.PI;

export const equilibriumTideM = (raisingKg: number, bodyMassKg: number, bodyRadiusM: number, distanceM: number): number =>
  equilibriumRangeM(raisingKg, bodyMassKg, bodyRadiusM, distanceM);

export const shallowWaveSpeedMS = (gravityMS2: number, depthM: number): number =>
  Math.sqrt(Math.max(0, gravityMS2 * depthM));

export const resonantShelfWidthM = (gravityMS2: number, depthM: number, tidePeriodS: number): number =>
  shallowWaveSpeedMS(gravityMS2, depthM) * tidePeriodS / 4;

// source: Sagan & Salpeter 1976 ApJS 32, 737; cloud/wild-worlds wild-worlds/laws.ts (bagRadius, bagLoad)
export const floaterRadiusM = (skinKgM2: number, buoyancyKgM3: number): number =>
  (3 * skinKgM2) / Math.max(1e-9, buoyancyKgM3);

export const floaterPayloadKg = (radiusM: number, skinKgM2: number, buoyancyKgM3: number): number =>
  (4 / 3) * Math.PI * det.whole(radiusM, 3) * buoyancyKgM3 - 4 * Math.PI * radiusM * radiusM * skinKgM2;

// source: NASA Glenn finite-wing flat-plate lift/drag; cloud/wild-worlds wild-worlds/laws.ts (kite)
export function kiteFlight(
  densityKgM3: number,
  windMS: number,
  arealMassKgM2: number,
  gravityMS2: number,
  tiltDeg = 14,
  aspectRatio = 2,
): { readonly liftOverWeight: number; readonly lineAngleDeg: number } {
  const alpha = tiltDeg * (Math.PI / 180);
  const c0 = 2 * Math.PI * alpha;
  const cl = c0 / (1 + c0 / (Math.PI * aspectRatio));
  const cd = 1.28 * det.sin(alpha) + (cl * cl) / (0.7 * Math.PI * aspectRatio);
  const q = windPushPa(densityKgM3, windMS);
  const weight = Math.max(1e-9, arealMassKgM2 * gravityMS2);
  return {
    liftOverWeight: (q * cl) / weight,
    lineAngleDeg: det.atan2(q * cl - weight, q * cd) * (180 / Math.PI),
  };
}

// source: cloud/wild-worlds wild-worlds/laws.ts (boil, pace, under, runOff, glowFed, blanket)
export const waterBoilingC = (pressurePa: number): number =>
  boilingK(solvents.water, Math.max(1, pressurePa)) - CELSIUS_ZERO_K;

export const arrheniusPace = (tempK: number, refTempK: number, activationJMol = 5e4): number =>
  det.exp((-activationJMol / gasConstantJMolK) * (1 / Math.max(1, tempK) - 1 / Math.max(1, refTempK)));

export const hazeTransmission = (opticalDepth: number, asymmetryG = 0.65): number =>
  1 / (1 + 0.75 * (1 - asymmetryG) * Math.max(0, opticalDepth));

export const springRunOffTempC = (
  distanceM: number,
  hotC: number,
  airC: number,
  flowM2S: number,
  heatTransferWm2K = 45,
): number => airC + (hotC - airC) * det.exp((-heatTransferWm2K * distanceM) / (4186 * 1000 * Math.max(1e-9, flowM2S)));

export const chemGlowFluxWm2 = (energyFlowWm2: number, foodShare = 0.1, lightShare = 0.02): number =>
  energyFlowWm2 * foodShare * lightShare;

// source: Stevenson 1999 Nature 400, 32; cloud/wild-worlds wild-worlds/laws.ts (blanket)
export const hydrogenBlanketPressurePa = (
  internalFluxWm2: number,
  surfaceTempK = 290,
  topPressurePa = 2e4,
  adiabatK = 0.28,
): number => {
  const effectiveK = temperatureKFromFlux(Math.max(1e-6, internalFluxWm2));
  return topPressurePa * det.positivePower(surfaceTempK / Math.max(1, effectiveK), 1 / adiabatK);
};

// source: Schaefer & Fegley 2004 Icarus 168, 215 (Venus heavy-metal PbS/Bi2S3 frost condensation altitude where T(z) = T_cond)
export function metalFrostAltitudeM(record: StrangeWorldRecord): number | null {
  const condenseK = record.surface.metalFrostCondenseK;
  if (!(condenseK > 0) || record.atmosphere.lapseRateKM <= 0) return null;
  if (record.atmosphere.surfaceTempK <= condenseK) return 0;
  const altitudeM = (record.atmosphere.surfaceTempK - condenseK) / record.atmosphere.lapseRateKM;
  return altitudeM <= record.surface.reliefM * 1.8 ? altitudeM : null;
}

// source: Pruppacher & Klett 1997 Microphysics of Clouds and Precipitation, sub-cloud virga fall distance before complete evaporation
export function virgaEvaporationFloorM(record: StrangeWorldRecord): number | null {
  if (record.weather !== 'virga-rain' && record.weather !== 'metal-frost') return null;
  const dropRadiusM = record.surface.virgaDropRadiusM;
  if (!(dropRadiusM > 0) || record.atmosphere.cloudAltitudeM <= 0) return null;
  const dryDeficit = Math.max(0.05, 1 - record.surface.relativeHumidity);
  const heatFactor = Math.max(1, record.atmosphere.surfaceTempK / 290);
  const fallM = (1.6e6 * dropRadiusM * dropRadiusM * 1e3) / (dryDeficit * heatFactor * heatFactor);
  const floorM = record.atmosphere.cloudAltitudeM - fallM;
  return floorM > 0 ? floorM : 0;
}

// source: Pierrehumbert & Hammond 2019 Ann. Rev. Fluid Mech.; Castan & Menou 2011 ApJ 743, L36 (supersonic rock-vapour flow)
export function dayNightWindMS(record: StrangeWorldRecord): number {
  if (record.atmosphere.pressurePa <= 0) return 0;
  const molarKg = meanMolarMassKgMol(record);
  const soundMS = Math.sqrt((1.35 * gasConstantJMolK * record.atmosphere.surfaceTempK) / molarKg);
  if (record.weather === 'rock-vapour-wind') return Math.min(2400, 1.35 * soundMS);
  if (record.weather === 'glass-squall') return Math.min(2600, 1.8 * soundMS);
  if (record.locked) {
    const contrast = Math.max(0.08, record.atmosphere.tempSwingK / Math.max(100, record.atmosphere.surfaceTempK));
    return Math.min(soundMS * 0.45, 38 * Math.sqrt(contrast) * det.positivePower(1e5 / Math.max(5e3, record.atmosphere.pressurePa), 0.18));
  }
  if (record.weather === 'permanent-storm') return Math.min(soundMS * 0.35, 95 * Math.sqrt(record.atmosphere.permanentStormStrength));
  const spinFactor = 86400 / Math.max(14400, Math.abs(record.shape.spinPeriodS));
  return Math.min(soundMS * 0.28, 12 * Math.sqrt(Math.max(0.2, spinFactor)));
}

// source: Kollmeier & Raymond 2019 MNRAS 483, L80: stable submoon fits inside 0.4895 R_Hill(moon) and outside fluid Roche limit
export function submoonStability(record: StrangeWorldRecord): boolean | null {
  if (!record.secondMoon || !record.companion) return null;
  const hostDensity = record.shape.massKg / ((4 / 3) * Math.PI * det.whole(record.shape.meanRadiusM, 3));
  const subDensity = record.secondMoon.massKg / ((4 / 3) * Math.PI * det.whole(record.secondMoon.radiusM, 3));
  const innerM = rocheLimitM(record.shape.meanRadiusM, hostDensity / Math.max(100, subDensity), 'fluid');
  const outerM = 0.4895 * record.companion.distanceM * hillFraction(record.shape.massKg / Math.max(1, record.companion.massKg), record.eccentricity);
  return record.secondMoon.distanceM > innerM && record.secondMoon.distanceM < outerM;
}

// source: Gascheau 1843 L4/L5 linear stability criterion m_total / M_star < 0.03852
export function coOrbitalStability(record: StrangeWorldRecord): boolean | null {
  if (record.orbitKind !== 'co-orbital' || !record.stars.length || !record.companion) return null;
  const starMassKg = record.stars[0]!.massSun * solarMassKg;
  const ratio = (record.shape.massKg + record.companion.massKg) / Math.max(1, starMassKg);
  return ratio < 0.03852;
}

export function crumblingTailRateKgS(record: StrangeWorldRecord): number {
  return escapingSilicate(record)?.massKgS ?? 0;
}

export function bodyMeanGravityMS2(record: StrangeWorldRecord): number {
  return (gravityM3KgS2 * record.shape.massKg) / (record.shape.meanRadiusM * record.shape.meanRadiusM);
}

export function bodyEscapeSpeedMS(record: StrangeWorldRecord): number {
  return Math.sqrt((2 * gravityM3KgS2 * record.shape.massKg) / record.shape.meanRadiusM);
}

export function bodyScaleHeightM(record: StrangeWorldRecord): number {
  const gravity = bodyMeanGravityMS2(record);
  const molarKg = meanMolarMassKgMol(record);
  return gasScaleM({ temperatureK: record.atmosphere.surfaceTempK, molarKg }, Math.max(0.01, gravity));
}

function fmt(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (Math.abs(value) >= 1000) return Math.round(value).toString();
  if (Math.abs(value) >= 10) return value.toFixed(1);
  return value.toFixed(2);
}

export function explainWorld(
  record: StrangeWorldRecord,
  figure: FigureSolution = solveFigure(record.shape),
): readonly [string, string, string] {
  const gravity = bodyMeanGravityMS2(record);
  const molarKg = meanMolarMassKgMol(record);
  const density = gasDensityKgM3(record.atmosphere.pressurePa, record.atmosphere.surfaceTempK, molarKg);
  const windMS = dayNightWindMS(record);
  const frostM = metalFrostAltitudeM(record);
  const virgaM = virgaEvaporationFloorM(record);
  const totalFlux = record.stars.reduce((sum, s) => sum + s.fluxWm2, 0);

  let groundWhy: string;
  if (record.imagined) {
    groundWhy = `Imagined land (${record.cause}): ore-rich arches lift above ${fmt(record.surface.reliefM)} m relief only when the imagined-land setting exceeds ${fmt(record.imaginedFieldThreshold)}.`;
  } else if (record.surface.substellarTempK > record.surface.meltSolidusK) {
    groundWhy = `${fmt(totalFlux)} W/m² starlight heats the face to ${fmt(record.surface.substellarTempK)} K, above its ${fmt(record.surface.meltSolidusK)} K solidus, leaving molten basins beside dark cooling crust.`;
  } else if (frostM !== null) {
    groundWhy = `At ${fmt(record.atmosphere.surfaceTempK)} K and ${fmt(record.atmosphere.lapseRateKM * 1000)} K/km lapse, heavy-metal vapour condenses into bright frost on peaks above ${fmt(frostM)} m.`;
  } else if (record.surface.internalHeatWm2 >= 1.0) {
    groundWhy = `Tidal and interior heating of ${fmt(record.surface.internalHeatWm2)} W/m² drives constant resurfacing and ${record.chemistry} deposits across ${fmt(record.surface.reliefM)} m of relief.`;
  } else {
    groundWhy = `${record.chemistry} surface chemistry under ${fmt(gravity)} m/s² gravity and ${record.surface.solvent === 'none' ? 'dry erosion' : `${record.surface.solvent} cover (${Math.round(record.surface.seaCover * 100)}%)`} shapes ${record.landforms.kind.replace('-', ' ')} of ${fmt(record.surface.reliefM)} m relief.`;
  }

  let skyWhy: string;
  if (record.atmosphere.pressurePa < 50) {
    skyWhy = `Air pressure of ${fmt(record.atmosphere.pressurePa)} Pa leaves a black sky with ${record.landforms.plumeHeightM > 0 ? `ballistic plumes reaching ${fmt(record.landforms.plumeHeightM / 1000)} km` : 'unfiltered starlight and sharp shadow edges'}.`;
  } else if (virgaM !== null) {
    skyWhy = `Under ${fmt(record.atmosphere.pressurePa / 1e5)} bar air at ${fmt(record.atmosphere.surfaceTempK)} K, rain falling from ${fmt(record.atmosphere.cloudAltitudeM)} m evaporates into virga ${fmt(virgaM)} m above the ground.`;
  } else if (record.stars.length >= 2) {
    skyWhy = `Two stars (${Math.round(record.stars[0]!.temperatureK)} K and ${Math.round(record.stars[1]!.temperatureK)} K) shine through ${fmt(record.atmosphere.pressurePa / 1e5)} bar air, casting dual complementary-tinted shadows and driving ${fmt(windMS)} m/s winds.`;
  } else if (record.stars.length === 0) {
    skyWhy = `With no star, ${fmt(record.atmosphere.pressurePa / 1e5)} bar of H2-He (${fmt(density)} kg/m³) traps ${fmt(record.surface.internalHeatWm2)} W/m² of internal heat and scatters away starlight.`;
  } else {
    skyWhy = `${fmt(record.atmosphere.pressurePa / 1e5)} bar air (${fmt(density)} kg/m³, optical haze ${fmt(record.atmosphere.aerosol.opticalDepth550)}) around a ${Math.round(record.stars[0]!.temperatureK)} K star sustains ${record.weather.replace(/-/g, ' ')} at ~${fmt(windMS)} m/s.`;
  }

  let shapeStoryWhy: string;
  if (figure.kind === 'contact-binary') {
    shapeStoryWhy = `Two lobes separated by ${fmt(figure.lobeSeparationM / 1000)} km meet across a ${fmt(figure.neckRadiusM / 1000)} km neck and share one equipotential air envelope.`;
  } else if (figure.kind === 'tidal-egg') {
    shapeStoryWhy = `Tidal pull stretches the body to ${fmt(figure.axisXM / 1000)}×${fmt(figure.axisYM / 1000)}×${fmt(figure.axisZM / 1000)} km (flattening ${fmt(figure.flattening)}), tilting plumb gravity and pooling sea at the bulges.`;
  } else if (figure.kind === 'oblate') {
    shapeStoryWhy = `A ${fmt(record.shape.spinPeriodS / 3600)} h spin flattens the globe by ${Math.round(figure.flattening * 100)}% (${fmt(figure.axisXM / 1000)} km equator vs ${fmt(figure.axisZM / 1000)} km pole), lowering equatorial weight and deepening equatorial air.`;
  } else if (record.companion && record.companion.hasRings) {
    const widthDeg = 2 * angularHalfWidthDeg(record.companion.radiusM, record.companion.distanceM);
    shapeStoryWhy = `Locked to a ringed giant spanning ${fmt(widthDeg)}° in the sky, its ${record.story.replace(/-/g, ' ')} history and eclipses govern both tides and twilight.`;
  } else if (record.story === 'crumbling-tail') {
    shapeStoryWhy = `Orbiting close to the Roche limit, thermal sublimation strips ~${crumblingTailRateKgS(record).toExponential(1)} kg/s of silicate vapour toward a possible dust tail.`;
  } else {
    shapeStoryWhy = `Its ${record.orbitKind.replace(/-/g, ' ')} orbit (tilt ${fmt(record.obliquityDeg)}°, e=${fmt(record.eccentricity)}) and ${record.story.replace(/-/g, ' ')} past at ${fmt(record.ageGyr)} Gyr leave their mark directly in the crust.`;
  }

  return [groundWhy, skyWhy, shapeStoryWhy];
}

export const solarMassFactor = (massKg: number): number => massKg / solarMassKg;
export const thermalExitance = (tempK: number, emissivity = 1): number =>
  emissivity * stefanWm2K4 * det.whole(Math.max(0, tempK), 4);
