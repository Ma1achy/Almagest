import { groundUnderCloudK } from '../../../universe/systems/air/planet';
import { failed, succeeded, type Result } from '../../../core/result';
import { inventory, totalMass } from '../../../universe/elements';
import {
  AU,
  bodyOf,
  luminosity,
  massOf,
  faceSeed, ownSeed,
  stars,
  type Body,
  type StarSystem,
} from '../../../universe/systems/record';
import { solveGiantInside } from './planets/giants';
import type {
  DepthQueryOptions,
  DepthReading,
  InsideBodyInput,
  InsideFault,
  InsideProfile,
} from './records';
import { solveRockyIcyInside } from './planets/rocky-icy';
import { solveCarbonInside } from './planets/carbon';
import { isCarbonRich } from './planets/carbon-mix';
import { solveStarInside } from './stars';
import { schwarzschildDepth } from './stars/black-hole-depth';
import { surfaceRadiusAlong } from './surface-radius';

// source: Chabrier & Baraffe 2000 ARA&A 38, 337 hydrogen-burning minimum mass ~0.075 M_sun (1.49e29 kg)
const HYDROGEN_BURNING_MIN_KG = 1.49e29;

function validateInput(input: InsideBodyInput): Result<InsideBodyInput, InsideFault> {
  const checks: readonly [string, number][] = [
    ['massKg', input.massKg],
    ['ageGyr', input.ageGyr],
    ['spinPeriodS', input.spinPeriodS],
    ['surfaceWarmthK', input.surfaceWarmthK],
    ['surfacePressurePa', input.surfacePressurePa],
    ['insolationWm2', input.insolationWm2],
    ['ironShare', input.ironShare],
    ['waterShare', input.waterShare],
    ['gasShare', input.gasShare],
  ];
  for (const [parameter, value] of checks) {
    if (!Number.isFinite(value)) return failed({ kind: 'non-finite-input', parameter, value });
  }
  if (input.radiusM !== undefined) {
    if (!Number.isFinite(input.radiusM)) {
      return failed({ kind: 'non-finite-input', parameter: 'radiusM', value: input.radiusM });
    }
    if (input.radiusM <= 0) return failed({ kind: 'non-positive-radius', radiusM: input.radiusM });
  }
  if (input.massKg <= 0) return failed({ kind: 'non-positive-mass', massKg: input.massKg });
  if (input.ageGyr < 0) return failed({ kind: 'negative-age', ageGyr: input.ageGyr });
  if (input.insolationWm2 < 0) return failed({ kind: 'negative-insolation', insolationWm2: input.insolationWm2 });
  return succeeded(input);
}

export function solveInside(input: InsideBodyInput): Result<InsideProfile, InsideFault> {
  const checked = validateInput(input);
  if (!checked.ok) return checked;
  const clean = checked.value;
  if (clean.remnant || clean.isStar || clean.massKg >= HYDROGEN_BURNING_MIN_KG) {
    return succeeded(solveStarInside(clean));
  }
  if (clean.gasShare >= 0.005) {
    return succeeded(solveGiantInside(clean));
  }
  const mantle = clean.layerInventories?.mantle ?? clean.elements;
  if (mantle && isCarbonRich(mantle)) return succeeded(solveCarbonInside(clean, mantle));
  return succeeded(solveRockyIcyInside(clean));
}

export function insideAtDepth(
  profile: InsideProfile,
  depthM: number,
  place?: DepthQueryOptions,
): Result<DepthReading, InsideFault> {
  if (!Number.isFinite(depthM)) {
    return failed({ kind: 'non-finite-input', parameter: 'depthM', value: depthM });
  }
  const outerR = profile.shape.meanRadiusM;
  const local = place?.datum === 'local-surface' ? surfaceRadiusAlong(profile.shape, place.direction) : succeeded(outerR);
  if (!local.ok) return local;
  const localRadiusM = local.value;
  if (depthM < -1e-6 || depthM > localRadiusM + 1e-6) {
    return failed({ kind: 'depth-outside-body', depthM, radiusM: localRadiusM });
  }
  const clampedDepthM = Math.min(localRadiusM, Math.max(0, depthM));
  const radiusFromCenterM = localRadiusM - clampedDepthM;
  if (profile.bodyClass === 'black-hole') return succeeded(schwarzschildDepth(profile, clampedDepthM, radiusFromCenterM));
  const shellRadiusM = localRadiusM === outerR ? radiusFromCenterM : outerR * (radiusFromCenterM / localRadiusM);
  const { grid, zones } = profile;
  const u = outerR > 0 ? (shellRadiusM / outerR) * (grid.count - 1) : 0;
  const i0 = Math.min(grid.count - 2, Math.max(0, Math.floor(u)));
  const frac = Math.min(1, Math.max(0, u - i0));
  const lerp = (arr: Float64Array) => arr[i0]! + (arr[i0 + 1]! - arr[i0]!) * frac;

  let zone = zones.find(z => shellRadiusM >= z.innerRadiusM && shellRadiusM <= z.outerRadiusM + 1e-3);
  if (!zone) zone = shellRadiusM <= zones[0]!.innerRadiusM ? zones[0]! : zones[zones.length - 1]!;

  let elements = zone.elements;
  if (profile.bodyClass === 'main-sequence' && zones.length >= 2 && zone === zones[0] && zones[0]!.burning !== 'none') {
    const outerInv = zones[zones.length - 1]!.elements;
    const coreU = zone.outerRadiusM > 0 ? Math.min(1, shellRadiusM / zone.outerRadiusM) : 0;
    const weightCore = Math.exp(-2.2 * coreU * coreU);
    const raw = inventory(e => zone!.elements[e] * weightCore + outerInv[e] * (1 - weightCore));
    const s = totalMass(raw);
    elements = s > 0 ? inventory(e => raw[e] / s) : zone.elements;
  }

  const flowMs = lerp(grid.flowMs);

  return succeeded({
    depthM: clampedDepthM,
    radiusFromCenterM,
    zoneName: zone.name,
    matter: zone.matter,
    ...zone.mineral && { mineral: zone.mineral },
    phase: zone.phase,
    convection: zone.convection,
    pressurePa: lerp(grid.pressurePa),
    warmthK: lerp(grid.warmthK),
    densityKgM3: lerp(grid.densityKgM3),
    pullMs2: lerp(grid.gravityMs2),
    flowMs,
    sameAllRound: place?.datum !== 'local-surface' || profile.shape.flattening === 0,
    elements,
    burning: zone.burning,
    nuclearPowerWKg: lerp(grid.nuclearPowerWKg),
    electricalConductivitySm: zone.electricalConductivitySm,
  });
}

export function insideAt(
  input: InsideBodyInput,
  depthM: number,
  options?: DepthQueryOptions,
): Result<DepthReading, InsideFault> {
  const solved = solveInside(input);
  if (!solved.ok) return solved;
  return insideAtDepth(solved.value, depthM, options);
}

function starK(suns: readonly Body[]): number {
  const light = suns.reduce((sum, sun) => sum + luminosity(sun), 0);
  return light > 0 ? suns.reduce((sum, sun) => sum + luminosity(sun) * sun.temperature, 0) / light : 5772;
}

export function insideInputFromBody(system: StarSystem, body: Body): InsideBodyInput {
  const seed = ownSeed(system, body);
  const systemSuns = stars(system).filter(s => s.temperature > 0);
  const totalWatts = systemSuns.reduce((sum, s) => sum + luminosity(s), 0);
  const hostBody = body.about ? bodyOf(system, body.about) : undefined;
  const semiMajorToStarM = (body.kind === 'moon' ? hostBody?.orbit?.a : body.orbit?.a) ?? AU;
  const insolationWm2 = body.kind === 'star' || semiMajorToStarM <= 0
    ? 0
    : totalWatts / (4 * Math.PI * semiMajorToStarM * semiMajorToStarM);

  if (body.kind === 'star' || body.make === 'star' || body.make === 'hole' || body.gone) {
    return {
      id: body.id,
      seed,
      faceSeed: faceSeed(system, body),
      ...(body.staged?.cycle === undefined ? {} : { kept: { cycle: body.staged.cycle, since: system.spec.since ? BigInt(system.spec.since) : 0n } }),
      massKg: body.mass,
      radiusM: body.radius,
      ageGyr: system.spec.age,
      spinPeriodS: body.day || 86400,
      surfaceWarmthK: body.temperature || body.warmth,
      surfacePressurePa: body.air,
      insolationWm2: 0,
      ironShare: 0,
      waterShare: 0,
      gasShare: body.gone ? 0 : 1,
      elements: system.spec.elements,
      isStar: true,
      starTemperatureK: body.temperature,
      metallicityDex: system.spec.metals,
      ...(body.gone
        ? {
            remnant: {
              kind: body.gone.kind,
              progenitorMassSun: body.gone.born,
              coolingAgeGyr: body.gone.since,
            },
          }
        : {}),
    };
  }

  const mix = body.mix;
  const gasShare = mix
    ? mix.gas
    : body.make === 'giant'
      ? 0.86
      : body.make === 'neptune'
        ? 0.12
        : 0;
  const ironShare = mix
    ? mix.iron
    : body.make === 'ice' || body.make === 'neptune'
      ? 0.16
      : 0.30;
  const waterShare = mix
    ? mix.water
    : body.make === 'ice'
      ? 0.45
      : body.make === 'neptune'
        ? 0.65
        : body.make === 'sea'
          ? 0.001
          : 0;

  const tidalPowerW = body.tide !== undefined && body.tide >= 0
    ? body.tide * 4 * Math.PI * body.radius * body.radius
    : undefined;
  const tidalOrbit = body.kind === 'moon' && body.orbit && body.about
    ? {
        hostMassKg: massOf(system, body.about),
        semiMajorAxisM: body.orbit.a,
        eccentricity: body.orbit.e,
      }
    : undefined;

  return {
    id: body.id,
    seed,
    massKg: body.mass,
    radiusM: body.radius,
    ageGyr: system.spec.age,
    spinPeriodS: body.day || 86400,
    surfaceWarmthK: Math.max(3, body.surfaceWarmthK ?? (body.make === 'cloud' ? groundUnderCloudK(body.warmth, body.air) : body.warmth)),
    surfacePressurePa: Math.max(0, body.air),
    insolationWm2,
    belts: { tiltRad: body.tilt, locked: body.locked, starK: starK(systemSuns), gases: mix?.gases ?? (body.make === 'sea' ? { o2: 0.2, co2: 0.0004 } : { co2: 0.95 }) },
    ironShare,
    waterShare,
    gasShare,
    elements: mix?.elements,
    layerInventories: mix?.layers,
    ...(tidalPowerW !== undefined ? { tidalPowerW } : {}),
    ...(tidalOrbit ? { tidalOrbit } : {}),
  };
}

export * from './records';
export { SOLAR_SYSTEM_PRESETS, solarDistanceM } from './presets';
