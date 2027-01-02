import { dipoleGauss, spotShare } from '../../../cosmos/magnetism/star/sun-rows';
import { share, type Common } from '../../../../universe/common';
import { EARTH_KG, luminosity, ownSeed, stars, type StarSystem } from '../../../../universe/systems/record';
import { ASTROPHAGE_CELL, PHYSICS, SOLAR, liftRatio } from '../constants';
import { huntersLive } from './outbreak';
import { carbon, chooseQuarry, dose, nitrogen, OWNERS, quarry, survive, type Laws, type RuleStar, type RuleWorld } from '../rules';
import { clampRange, smoothStep } from '../random';
import type { Vec3 } from '../growth/surface-noise';

import { quarryWorlds, type QuarryCandidateWorld } from './quarry-worlds';
export type { QuarryCandidateWorld } from './quarry-worlds';

// source: small face for deep-and-field until interior dynamo records join: age, rotation, magnetic dipole, spot activity and flare quietness.
export interface StarHost {
  readonly starSeed: number;
  readonly starId?: string;
  readonly ageGyr: number;
  readonly massKg: number;
  readonly luminosityW: number;
  readonly radiusM: number;
  readonly temperatureK: number;
  readonly rotationPeriodS: number;
  readonly magneticDipoleG: number;
  readonly spotCoverShare: number;
  readonly quietness01: number;
  readonly orbitalInclinationRad?: number;
  readonly gasPerCm3?: number;
  readonly worlds: readonly QuarryCandidateWorld[];
  readonly unrecordedAirWorlds?: readonly string[];
}

export type HostReason =
  | 'imagined-life-off'
  | 'star-too-young-for-ancestors'
  | 'star-too-stormy-for-ancestors'
  | 'star-lacks-convective-field'
  | 'naked-ancestors-viable'
  | 'empty-shell-sinks-in-gravity'
  | 'no-carbon-quarry-world'
  | 'shelled-astrophage-viable'
  | 'hunter-viable-on-quarry'
  | 'quarry-nitrogen-kills-hunter';

export const DEFAULT_HUNTER_LETHAL_N2_BAR = OWNERS.dose;
export const lawsWithDose = (dose: number): Laws => ({ ...OWNERS, dose });

// source: Reiners et al. 2022 convective turnover scaling & Skumanich 1972 magnetic braking t^(1/2) for stars without an explicit deep-and-field record.
export function estimateStellarFieldAndQuietness(options: {
  readonly ageGyr: number;
  readonly luminositySuns: number;
  readonly radiusSuns: number;
  readonly massSuns: number;
  readonly temperatureK: number;
  readonly rotationPeriodS?: number;
  readonly measured?: Pick<StarHost, 'magneticDipoleG' | 'spotCoverShare'>;
}): {
  readonly rotationPeriodS: number;
  readonly magneticDipoleG: number;
  readonly spotCoverShare: number;
  readonly quietness01: number;
} {
  const ageGyr = Math.max(0.01, options.ageGyr);
  const rotationDays = options.rotationPeriodS
    ? options.rotationPeriodS / PHYSICS.dayS
    : 25.4 * Math.sqrt(ageGyr / 4.6) * clampRange(options.massSuns ** -0.5, 0.4, 2.5);
  const surfaceGravityCgs = 27420.84 * options.massSuns / Math.max(options.radiusSuns ** 2, 1e-6);
  const logg = Math.log10(Math.max(surfaceGravityCgs, 1));
  const convectiveEdgeK = logg > 3.5 ? 8300 : 7000;
  const convective = 1 - smoothStep(0.88 * convectiveEdgeK, 1.04 * convectiveEdgeK, options.temperatureK);
  const turnoverDays = logg < 3.5 ? 60 : 12.3 / Math.sqrt(Math.max(options.luminositySuns, 1e-5));
  const rossby = rotationDays / turnoverDays;
  const magneticDipoleG = options.measured?.magneticDipoleG ?? dipoleGauss(rossby, convective);
  const spotCoverShare = options.measured?.spotCoverShare ?? spotShare(logg, rossby, convective);
  const rossbyQuiet = smoothStep(0.25, 1.2, rossby);
  const ageQuiet = smoothStep(0.4, 1.5, ageGyr);
  const quietness01 = clampRange(rossbyQuiet * ageQuiet, 0, 1);
  return {
    rotationPeriodS: rotationDays * PHYSICS.dayS,
    magneticDipoleG,
    spotCoverShare,
    quietness01,
  };
}

export function starHostFromSystem(system: StarSystem, starBodyId?: string, measured?: Pick<StarHost, 'magneticDipoleG' | 'spotCoverShare'>): StarHost | null {
  const systemStars = stars(system);
  const primary = starBodyId ? systemStars.find(b => b.id === starBodyId) : systemStars[0];
  if (!primary || primary.gone || primary.fed || primary.compact || primary.make === 'hole' || primary.temperature <= 0) return null;
  const lumW = luminosity(primary);
  const fieldEst = estimateStellarFieldAndQuietness({
    ageGyr: system.spec.age,
    luminositySuns: lumW / SOLAR.luminosityW,
    radiusSuns: primary.radius / SOLAR.radiusM,
    massSuns: primary.mass / SOLAR.massKg,
    temperatureK: primary.temperature,
    rotationPeriodS: primary.day > 0 ? primary.day : undefined,
    measured,
  });

  const { worlds, unrecordedAirWorlds } = quarryWorlds(system, primary.id);

  return {
    starSeed: ownSeed(system, primary),
    starId: primary.id,
    ageGyr: system.spec.age,
    massKg: primary.mass,
    luminosityW: lumW,
    radiusM: primary.radius,
    temperatureK: primary.temperature,
    rotationPeriodS: fieldEst.rotationPeriodS,
    magneticDipoleG: fieldEst.magneticDipoleG,
    spotCoverShare: fieldEst.spotCoverShare,
    quietness01: fieldEst.quietness01,
    worlds,
    unrecordedAirWorlds,
  };
}

const ruleWorldOf = (world: QuarryCandidateWorld): RuleWorld => ({
  au: world.orbitAu, mass: world.massKg / EARTH_KG, p: world.surfacePressurePa / PHYSICS.barPa, co2: world.co2Share, ch4: world.ch4Share, n2: world.n2Share,
  g: world.gravityMps2, wet: world.hasLiquidWater, R: world.radiusM,
  ...world.atmosphericCarbonKg === undefined ? { mu: world.molarMassGPerMol } : { carbonKg: world.atmosphericCarbonKg },
});
export const ruleStarOf = (host: StarHost, [x, y, z]: Vec3 = [0, 0, 0]): RuleStar => ({
  id: host.starSeed, x, y, z, L: host.luminosityW / SOLAR.luminosityW, M: host.massKg / SOLAR.massKg, Rs: host.radiusM / SOLAR.radiusM, T: host.temperatureK, worlds: host.worlds.map(ruleWorldOf), ...host.gasPerCm3 !== undefined && { gas: host.gasPerCm3 },
});
export const atmosphericCarbonKg = (world: QuarryCandidateWorld): number => world.surfacePressurePa > 0 && world.gravityMps2 > 0 ? carbon(ruleWorldOf(world)) : 0;
export const isQuarryCandidate = (world: QuarryCandidateWorld): boolean => quarry(ruleWorldOf(world));
export const hunterDeckNitrogenBar = (world: QuarryCandidateWorld): number => nitrogen(ruleWorldOf(world));
export const lowerAirNitrogenBar = (world: QuarryCandidateWorld): number => dose(ruleWorldOf(world));

export interface HostSuitability {
  readonly imaginedEnabled: boolean;
  readonly emptyShellLift: number;
  readonly canHoldNakedAncestors: boolean;
  readonly canOriginateShelledLife: boolean;
  readonly canHostShelledLife: boolean;
  readonly quarryWorldIndex: number;
  readonly quarryWorld: QuarryCandidateWorld | null;
  readonly quarryCarbonKg: number;
  readonly deckNitrogenBar: number;
  readonly hunterSurvivalShare: number;
  readonly hunterSurvivesOnQuarry: boolean;
  readonly panspermiaCandidateIndices: readonly number[];
  readonly reasons: readonly HostReason[];
}

export function evaluateHostSuitability(
  host: StarHost,
  how: Common,
  lethalNitrogenBar = DEFAULT_HUNTER_LETHAL_N2_BAR,
): HostSuitability {
  const imaginedShare = share(how.imagined);
  const emptyShellLift = liftRatio(host.luminosityW, host.massKg, 0, ASTROPHAGE_CELL);
  if (imaginedShare <= 0) {
    return {
      imaginedEnabled: false,
      emptyShellLift,
      canHoldNakedAncestors: false,
      canOriginateShelledLife: false,
      canHostShelledLife: false,
      quarryWorldIndex: -1,
      quarryWorld: null,
      quarryCarbonKg: 0,
      deckNitrogenBar: 0,
      hunterSurvivalShare: 0,
      hunterSurvivesOnQuarry: false,
      panspermiaCandidateIndices: [],
      reasons: ['imagined-life-off'],
    };
  }

  const reasons: HostReason[] = [];
  const oldEnough = host.ageGyr >= 1.0;
  const quietEnough = host.quietness01 >= 0.35;
  const magneticEnough = host.magneticDipoleG >= 0.5;
  if (!oldEnough) reasons.push('star-too-young-for-ancestors');
  if (!quietEnough) reasons.push('star-too-stormy-for-ancestors');
  if (!magneticEnough) reasons.push('star-lacks-convective-field');
  const canHoldNakedAncestors = oldEnough && quietEnough && magneticEnough;
  if (canHoldNakedAncestors) reasons.push('naked-ancestors-viable');

  const floatsLow = emptyShellLift >= OWNERS.leastLift;
  if (!floatsLow) reasons.push('empty-shell-sinks-in-gravity');

  const laws = lawsWithDose(lethalNitrogenBar), quarryWorldIndex = chooseQuarry(ruleStarOf(host), laws);
  if (floatsLow && quarryWorldIndex < 0) reasons.push('no-carbon-quarry-world');

  const canHostShelledLife = floatsLow && quarryWorldIndex >= 0;
  const canOriginateShelledLife = canHoldNakedAncestors && host.ageGyr >= 1.5 && canHostShelledLife;
  if (canHostShelledLife) reasons.push('shelled-astrophage-viable');

  const quarryWorld = quarryWorldIndex >= 0 ? host.worlds[quarryWorldIndex]! : null;
  const quarryCarbonKg = quarryWorld ? atmosphericCarbonKg(quarryWorld) : 0;
  const deckNitrogenBar = quarryWorld ? hunterDeckNitrogenBar(quarryWorld) : 0;
  const hunterSurvivalShare = quarryWorld ? survive(deckNitrogenBar, lethalNitrogenBar) : 0;
  const hunterSurvivesOnQuarry =
    quarryWorld !== null && huntersLive(ruleWorldOf(quarryWorld), laws);
  if (quarryWorld) {
    reasons.push(hunterSurvivesOnQuarry ? 'hunter-viable-on-quarry' : 'quarry-nitrogen-kills-hunter');
  }

  const panspermiaCandidateIndices: number[] = [];
  host.worlds.forEach((world, idx) => {
    if (idx !== quarryWorldIndex && world.hasLiquidWater && survive(lowerAirNitrogenBar(world), lethalNitrogenBar) < 0.05) {
      panspermiaCandidateIndices.push(idx);
    }
  });

  return {
    imaginedEnabled: true,
    emptyShellLift,
    canHoldNakedAncestors,
    canOriginateShelledLife,
    canHostShelledLife,
    quarryWorldIndex,
    quarryWorld,
    quarryCarbonKg,
    deckNitrogenBar,
    hunterSurvivalShare,
    hunterSurvivesOnQuarry,
    panspermiaCandidateIndices,
    reasons,
  };
}
