import { log } from '../../../core/math/det';
import { failed, succeeded, type Result } from '../../../core/result';
import { type ParticleFault } from './faults';
import { draw } from '../../../core/random/chain';
import { PARTICLE_DESIGNS } from './designs';
import type { ParticleCauses, ParticleDesign, ParticleParts, ParticlePlaceCauses, RangePair } from './types';
import { validateParticleDesign } from './validate';

const lengthOf = (...parts: readonly number[]): number => Math.sqrt(parts.reduce((sum, part) => sum + part * part, 0));

const withinRange = (range: RangePair, share: number): number =>
  range[0] + (range[1] - range[0]) * Math.min(1, Math.max(0, share));

const blendNumber = (first: number, second: number, weight: number): number =>
  first * (1 - weight) + second * weight;

const blendVector = (
  first: readonly [number, number, number],
  second: readonly [number, number, number],
  weight: number,
): readonly [number, number, number] => [
  blendNumber(first[0], second[0], weight),
  blendNumber(first[1], second[1], weight),
  blendNumber(first[2], second[2], weight),
];

function blendRgba(first: number, second: number, weight: number): number {
  const mixByte = (shift: number) =>
    Math.round(blendNumber((first >>> shift) & 255, (second >>> shift) & 255, weight)) & 255;
  return ((mixByte(24) << 24) | (mixByte(16) << 16) | (mixByte(8) << 8) | mixByte(0)) >>> 0;
}

export function varyParticleDesign(
  base: ParticleDesign,
  seed: number,
  variantId: string,
  amount = 1,
): Result<ParticleDesign, ParticleFault> {
  const span = Math.min(1, Math.max(0, amount));
  const pick = (key: string, current: number, range: RangePair): number => {
    const target = withinRange(range, draw(seed, `particles.${key}`));
    return blendNumber(current, target, span);
  };
  const dMin = pick('diam-min', base.parts.body.diameterRangeM[0], base.ranges.diameterMinM);
  const dMax = Math.max(dMin, pick('diam-max', base.parts.body.diameterRangeM[1], base.ranges.diameterMaxM));
  const varied: ParticleDesign = {
    ...base,
    id: variantId,
    label: `${base.label} (${variantId})`,
    derivedFrom: base.id,
    parts: {
      ...base.parts,
      emission: {
        ...base.parts.emission,
        velocitySpreadMps: pick('vel-spread', base.parts.emission.velocitySpreadMps, base.ranges.velocitySpreadMps),
        maxLifeS: pick('life', base.parts.emission.maxLifeS, base.ranges.maxLifeS),
      },
      body: {
        ...base.parts.body,
        diameterRangeM: [dMin, dMax],
        particleDensityKgM3: pick('density', base.parts.body.particleDensityKgM3, base.ranges.particleDensityKgM3),
        terminalSpeedMps: pick('terminal', base.parts.body.terminalSpeedMps, base.ranges.terminalSpeedMps),
        flutterAmplitudeM: pick('flutter', base.parts.body.flutterAmplitudeM, base.ranges.flutterAmplitudeM),
      },
      forces: {
        ...base.parts.forces,
        thermalLiftMps: pick('lift', base.parts.forces.thermalLiftMps, base.ranges.thermalLiftMps),
        vortexSpinMps: pick('spin', base.parts.forces.vortexSpinMps, base.ranges.vortexSpinMps),
      },
      optical: {
        ...base.parts.optical,
        emissivePowerW: pick('power', base.parts.optical.emissivePowerW, base.ranges.emissivePowerW),
      },
    },
  };
  return validateParticleDesign(varied);
}

export function lendParticlePart<PartName extends keyof ParticleParts>(
  receiver: ParticleDesign,
  donor: ParticleDesign,
  partName: PartName,
  variantId: string,
): Result<ParticleDesign, ParticleFault> {
  const combined: ParticleDesign = {
    ...receiver,
    id: variantId,
    label: `${receiver.label} with ${donor.label} ${partName}`,
    derivedFrom: `${receiver.id}+${donor.id}:${partName}`,
    parts: {
      ...receiver.parts,
      [partName]: donor.parts[partName],
    },
  };
  return validateParticleDesign(combined);
}

export function blendParticleDesigns(
  first: ParticleDesign,
  second: ParticleDesign,
  weight: number,
  variantId: string,
): Result<ParticleDesign, ParticleFault> {
  if (!(Number.isFinite(weight) && weight >= 0 && weight <= 1)) {
    return failed({ kind: 'blend-incompatible', firstId: first.id, secondId: second.id, reason: 'weight must lie in 0..1' });
  }
  if (first.parts.termination.underwater !== second.parts.termination.underwater) {
    return failed({ kind: 'blend-incompatible', firstId: first.id, secondId: second.id, reason: 'cannot blend underwater and above-water media' });
  }
  const dMin = blendNumber(first.parts.body.diameterRangeM[0], second.parts.body.diameterRangeM[0], weight);
  const dMax = Math.max(dMin, blendNumber(first.parts.body.diameterRangeM[1], second.parts.body.diameterRangeM[1], weight));
  const pickBool = (a: boolean, b: boolean) => (weight < 0.5 ? a : b);
  const blended: ParticleDesign = {
    id: variantId,
    label: `${first.label} / ${second.label}`,
    derivedFrom: `${first.id}+${second.id}`,
    credit: [first.credit, second.credit].filter(Boolean).join('; ') || undefined,
    causes: weight < 0.5 ? first.causes : second.causes,
    ranges: weight < 0.5 ? first.ranges : second.ranges,
    parts: {
      emission: {
        spawnShape: weight < 0.5 ? first.parts.emission.spawnShape : second.parts.emission.spawnShape,
        halfExtentM: blendVector(first.parts.emission.halfExtentM, second.parts.emission.halfExtentM, weight),
        initialVelocityMps: blendVector(first.parts.emission.initialVelocityMps, second.parts.emission.initialVelocityMps, weight),
        velocitySpreadMps: blendNumber(first.parts.emission.velocitySpreadMps, second.parts.emission.velocitySpreadMps, weight),
        ratePerM2PerS: blendNumber(first.parts.emission.ratePerM2PerS, second.parts.emission.ratePerM2PerS, weight),
        baseRatePerS: blendNumber(first.parts.emission.baseRatePerS, second.parts.emission.baseRatePerS, weight),
        maxLifeS: blendNumber(first.parts.emission.maxLifeS, second.parts.emission.maxLifeS, weight),
        lifeJitter: blendNumber(first.parts.emission.lifeJitter, second.parts.emission.lifeJitter, weight),
      },
      body: {
        diameterRangeM: [dMin, dMax],
        particleDensityKgM3: blendNumber(first.parts.body.particleDensityKgM3, second.parts.body.particleDensityKgM3, weight),
        defaultFluidDensityKgM3: blendNumber(first.parts.body.defaultFluidDensityKgM3, second.parts.body.defaultFluidDensityKgM3, weight),
        terminalSpeedMps: blendNumber(first.parts.body.terminalSpeedMps, second.parts.body.terminalSpeedMps, weight),
        quadraticDrag: pickBool(first.parts.body.quadraticDrag, second.parts.body.quadraticDrag),
        flatPlate: pickBool(first.parts.body.flatPlate, second.parts.body.flatPlate),
        flutterAmplitudeM: blendNumber(first.parts.body.flutterAmplitudeM, second.parts.body.flutterAmplitudeM, weight),
        flutterHz: blendNumber(first.parts.body.flutterHz, second.parts.body.flutterHz, weight),
        settlesOnGround: pickBool(first.parts.body.settlesOnGround, second.parts.body.settlesOnGround),
        meltsAboveK: weight < 0.5 ? first.parts.body.meltsAboveK : second.parts.body.meltsAboveK,
        packedBedDensityKgM3: blendNumber(first.parts.body.packedBedDensityKgM3, second.parts.body.packedBedDensityKgM3, weight),
        resuspensionThresholdMps: blendNumber(first.parts.body.resuspensionThresholdMps, second.parts.body.resuspensionThresholdMps, weight),
      },
      forces: {
        defaultGravityMps2: blendVector(first.parts.forces.defaultGravityMps2, second.parts.forces.defaultGravityMps2, weight),
        lightAccelerationMps2: blendVector(first.parts.forces.lightAccelerationMps2, second.parts.forces.lightAccelerationMps2, weight),
        thermalLiftMps: blendNumber(first.parts.forces.thermalLiftMps, second.parts.forces.thermalLiftMps, weight),
        thermalLiftScaleM: blendNumber(first.parts.forces.thermalLiftScaleM, second.parts.forces.thermalLiftScaleM, weight),
        orbitRadPerS: blendNumber(first.parts.forces.orbitRadPerS, second.parts.forces.orbitRadPerS, weight),
        vortexCoreRadiusM: blendNumber(first.parts.forces.vortexCoreRadiusM, second.parts.forces.vortexCoreRadiusM, weight),
        vortexSpinMps: blendNumber(first.parts.forces.vortexSpinMps, second.parts.forces.vortexSpinMps, weight),
        gridSteps: Math.round(blendNumber(first.parts.forces.gridSteps, second.parts.forces.gridSteps, weight)),
      },
      optical: {
        colourRgba: blendRgba(first.parts.optical.colourRgba, second.parts.optical.colourRgba, weight),
        markShape: weight < 0.5 ? first.parts.optical.markShape : second.parts.optical.markShape,
        initialTemperatureK: blendNumber(first.parts.optical.initialTemperatureK, second.parts.optical.initialTemperatureK, weight),
        thermalCooling: pickBool(first.parts.optical.thermalCooling, second.parts.optical.thermalCooling),
        periodicFlash: pickBool(first.parts.optical.periodicFlash, second.parts.optical.periodicFlash),
        flashPeriodS: blendNumber(first.parts.optical.flashPeriodS, second.parts.optical.flashPeriodS, weight),
        emissivePowerW: blendNumber(first.parts.optical.emissivePowerW, second.parts.optical.emissivePowerW, weight),
        emissionWavelengthUm: blendNumber(first.parts.optical.emissionWavelengthUm, second.parts.optical.emissionWavelengthUm, weight),
        wayShutterS: blendNumber(first.parts.optical.wayShutterS, second.parts.optical.wayShutterS, weight),
      },
      termination: weight < 0.5 ? first.parts.termination : second.parts.termination,
    },
  };
  return validateParticleDesign(blended);
}

export function unmetCausesForDesign(causes: ParticleCauses, place: ParticlePlaceCauses): string[] {
  const reasons: string[] = [];
  const windSpeed = lengthOf(place.windMps[0], place.windMps[1], place.windMps[2]);
  // source: von Karman constant kappa = 0.40, neutral log profile u_* = kappa * U_10 / ln(10 / z_0) with z_0 = 0.02 m
  const windFriction = 0.4 * windSpeed / log(10 / 0.02);
  if (causes.requiresImaginedLife && !place.imaginedLife) reasons.push('imaginedLife is off');
  if (causes.minCo2ColumnKgM2 !== undefined && (place.co2ColumnKgM2 ?? 0) < causes.minCo2ColumnKgM2) reasons.push('insufficient CO2 column');
  if (causes.minFluidDensityKgM3 !== undefined && place.fluidDensityKgM3 < causes.minFluidDensityKgM3) reasons.push('fluid too thin');
  if (causes.maxFluidDensityKgM3 !== undefined && place.fluidDensityKgM3 > causes.maxFluidDensityKgM3) reasons.push('fluid too dense');
  if (causes.minRainMmPerHour !== undefined && place.rainMmPerHour < causes.minRainMmPerHour) reasons.push('no precipitation');
  if (causes.minTemperatureK !== undefined && place.temperatureK < causes.minTemperatureK) reasons.push('temperature too low');
  if (causes.maxTemperatureK !== undefined && place.temperatureK > causes.maxTemperatureK) reasons.push('temperature too high');
  if (causes.minSurfaceExcessK !== undefined && place.surfaceExcessK < causes.minSurfaceExcessK) reasons.push('ground not hot enough above air');
  if (causes.minWindSpeedMps !== undefined && windSpeed < causes.minWindSpeedMps) reasons.push('wind too calm');
  if (causes.maxWindSpeedMps !== undefined && windSpeed > causes.maxWindSpeedMps) reasons.push('wind too strong');
  if (causes.minWindFrictionMps !== undefined && windFriction < causes.minWindFrictionMps) reasons.push('wind friction below threshold');
  if (causes.maxRelativeHumidity !== undefined && place.relativeHumidity > causes.maxRelativeHumidity) reasons.push('air too humid');
  if (causes.minRelativeHumidity !== undefined && place.relativeHumidity < causes.minRelativeHumidity) reasons.push('air too dry');
  if (causes.minLavaTemperatureK !== undefined && (place.lavaTemperatureK ?? 0) < causes.minLavaTemperatureK) reasons.push('no hot melt');
  if (causes.requiresWater && place.waterDepthM <= 0) reasons.push('requires water');
  if (causes.requiresDryGround && place.waterDepthM > 0) reasons.push('ground underwater');
  if (causes.requiresLooseDustOrSand && place.brokenGroundShare < 0.15) reasons.push('no loose dust or sand');
  if (causes.requiresVegetation && place.canopyShare < 0.08) reasons.push('no vegetation');
  if (causes.requiresDaylight && !place.daylight) reasons.push('requires daylight');
  if (causes.requiresNight && place.daylight) reasons.push('requires night');
  if (causes.requiresOrbitRing && !(place.orbitRadPerS && place.orbitRadPerS > 0)) reasons.push('not in an orbital ring');
  if (causes.requiresCometIce && !place.cometOutgassing) reasons.push('no outgassing comet ice');
  if (causes.requiresThrustPlume && !place.thrustActive) reasons.push('no active thrust plume');
  if (causes.requiresMeteorEntry && !place.meteorFlux) reasons.push('no meteor entry');
  if (causes.requiresImpactOrVent && !place.impactOrVentActive) reasons.push('no impact or vent');
  return reasons;
}

export function checkDesignCauses(design: ParticleDesign, place: ParticlePlaceCauses): Result<ParticleDesign, ParticleFault> {
  const reasons = unmetCausesForDesign(design.causes, place);
  return reasons.length ? failed({ kind: 'unmet-causes', designId: design.id, reasons }) : succeeded(design);
}

export function matchingParticleDesigns(
  place: ParticlePlaceCauses,
  catalogue: Readonly<Record<string, ParticleDesign>> = PARTICLE_DESIGNS,
): ParticleDesign[] {
  const matched: ParticleDesign[] = [];
  for (const design of Object.values(catalogue)) {
    if (unmetCausesForDesign(design.causes, place).length === 0) matched.push(design);
  }
  return matched;
}
