import { failed, succeeded, type Result } from '../../../core/result';
import { inventory, type Inventory } from '../../../universe/elements';
import { nitrogen } from '../../../universe/systems/air/sea';
import { clamp, fbm, smooth } from '../terrain/noise';
import type { CrustPlace, PlateEdge } from '../planet-sites/living/gives';
import {
  blendMixes,
  christiansenUmOfMix,
  densityKgM3OfMix,
  elementsOfMix,
  inventoryOfMix,
  mohsOfMix,
  normalizeMix,
  strengthRelOfMix,
  traceElementsOfMix,
  type MineralMix,
  type TraceElements,
} from './catalogue';
import type { AirSeaState } from './chemistry-time';
import {
  epithermalNeutronRate,
  radarSignature,
  reflectanceAt,
  thermalNeutronAbsorptionCm2G,
  xrayFluorescenceRatios,
  type RadarSignature,
  type XrayRatios,
} from './optics';
import { radiationAtPlace, type RadiationEnvironment } from './radiation';
import {
  evaluateOres,
  evaluateSoil,
  stableIceShares,
  type IceSpecies,
  type IceState,
  type OreSummary,
  type SoilFood,
} from './soil-ores';
import { crustColumn, excavatedShares } from './strata';
import { crustActivity, enrichCrustOres } from './metallogeny';
import { rawProvinceWeights } from './profile/provinces';
import type { BodyRegime, GroundCauses, LithologyUnit, WorldMineralProfile } from './world-profile';

export type PlaceError =
  | { readonly kind: 'non-unit-direction'; readonly length: number }
  | { readonly kind: 'non-finite-coordinate'; readonly value: number }
  | { readonly kind: 'invalid-depth-share'; readonly depthShare: number }
  | { readonly kind: 'invalid-cell-size'; readonly cellM: number };

// source: warmth of airless ground in balance with the mean sun of its latitude, no air to redistribute heat
export const radiativeWarmthK = (warmthK: number, dir: readonly [number, number, number]): number =>
  warmthK * (4 / Math.PI * Math.sqrt(Math.max(1 - dir[2] * dir[2], 1e-4))) ** 0.25;

export interface PlaceQuery {
  readonly dir: readonly [number, number, number];
  readonly temperatureK: number;
  readonly rainMYr: number;
  readonly runoffMYr: number;
  readonly ground?: GroundCauses;
  readonly crust?: CrustPlace;
  readonly cellM?: number;
  readonly elevationM?: number;
  readonly slope?: number;
  readonly crustAgeGyr?: number;
  readonly volcanicWeight?: number;
  readonly tectonicStrain?: number;
  readonly craterExposure?: number;
  readonly freshEjecta?: number;
  readonly excavatedDepthM?: number;
  readonly depthShare?: number;
  readonly dipoleSurfaceT?: number;
  readonly magneticLatRad?: number;
  readonly windDensityCm3?: number;
  readonly hostBeltDoseSvYr?: number;
}

export interface PlaceFormation {
  readonly regime: BodyRegime;
  readonly stratum: LithologyUnit['stratum'];
  readonly meltFraction: number;
  readonly crustAgeGyr: number;
  readonly excavatedDepthM: number;
  readonly weathering: number;
  readonly oxidation: number;
  readonly spaceWeathering: number;
  readonly iceCover: number;
  readonly plateEdge?: PlateEdge;
  readonly nearVent?: boolean;
  readonly cellM?: number;
}

export interface PlaceProperties {
  readonly densityKgM3: number;
  readonly strengthRel: number;
  readonly mohs: number;
  readonly porosity: number;
  readonly grainSizeUm: number;
  readonly christiansenUm: number;
  readonly neutronAbsorptionCm2G: number;
  readonly epithermalNeutrons: number;
  readonly xray: XrayRatios;
  readonly radar: RadarSignature;
  readonly albedo550: number;
  readonly albedo750: number;
  readonly uvVisRatio: number;
  readonly nirVisRatio: number;
}

export interface GroundMatterHint {
  readonly base: string;
  readonly secondary: string;
  readonly coat: string;
  readonly coatShare: number;
  readonly grainM: number;
  readonly roughness: number;
  readonly iceShare: number;
}

export interface PlaceMatterRecord {
  readonly rock: string;
  readonly rockId: string;
  readonly why: string;
  readonly formation: PlaceFormation;
  readonly minerals: MineralMix;
  readonly rockElements: Inventory;
  readonly elements: Inventory;
  readonly traces: TraceElements;
  readonly ores: OreSummary;
  readonly ices: IceState;
  readonly soil: SoilFood;
  readonly air: AirSeaState;
  readonly radiation: RadiationEnvironment;
  readonly properties: PlaceProperties;
  readonly matter: GroundMatterHint;
}

function availableIceBudget(profile: WorldMineralProfile): Partial<Record<IceSpecies, number>> {
  const s = profile.crust;
  const g = profile.airSea.gases;
  const hasWater = Math.min(1, s.H * 8.937 + (profile.regime === 'wet-world' ? 0.6 : 0));
  const hasCo2 = Math.min(1, s.C * 3.66 + (g.co2 ?? 0) * 0.5);
  const hasSo2 = Math.min(1, s.S * 2.0 + (g.so2 ?? 0) * 10);
  const hasNh3 = Math.min(1, s.N * 1.21 * (profile.warmthK < 180 ? 2 : 0.1));
  const hasCh4 = Math.min(1, s.C * 1.33 * (profile.warmthK < 120 ? 1.5 : 0) + (g.ch4 ?? 0) * 2);
  const hasCo = Math.min(1, s.C * 2.33 * (profile.warmthK < 80 ? 1 : 0));
  const hasN2 = Math.min(1, nitrogen(profile.airSea.gases) * (profile.warmthK < 80 ? 1 : 0) + s.N * (profile.warmthK < 70 ? 2 : 0));
  return {
    waterIce: hasWater,
    co2Ice: hasCo2,
    so2Ice: hasSo2,
    nh3Ice: hasNh3,
    ch4Ice: hasCh4,
    coIce: hasCo,
    n2Ice: hasN2,
  };
}

export function placeMatter(
  profile: WorldMineralProfile,
  query: PlaceQuery,
): Result<PlaceMatterRecord, PlaceError> {
  const { dir } = query;
  for (let i = 0; i < 3; i++) {
    if (!Number.isFinite(dir[i])) return failed({ kind: 'non-finite-coordinate', value: dir[i]! });
  }
  const length = Math.hypot(dir[0], dir[1], dir[2]);
  if (Math.abs(length - 1) > 1e-4) return failed({ kind: 'non-unit-direction', length });

  const depthShare = query.depthShare ?? 0;
  if (!Number.isFinite(depthShare) || depthShare < 0 || depthShare > 1) {
    return failed({ kind: 'invalid-depth-share', depthShare });
  }
  if (query.cellM !== undefined && !(Number.isFinite(query.cellM) && query.cellM > 0)) {
    return failed({ kind: 'invalid-cell-size', cellM: query.cellM });
  }

  const elevationM = query.elevationM ?? 0;
  const slope = Math.max(0, query.slope ?? 0.04);
  const { temperatureK, rainMYr, runoffMYr } = query;
  const weights = rawProvinceWeights(profile.regime, profile.seed, profile.heatAxis, dir, depthShare, query.ground, query.crust);

  const excavatedDepthM = Math.max(0, query.excavatedDepthM ?? 0);
  const effectiveWeights = weights.slice();
  if (excavatedDepthM > 50 && profile.units.length >= 4 && profile.regime === 'airless-rock') {
    const col = crustColumn(elevationM, 800, 38e3);
    const dug = excavatedShares(col, excavatedDepthM);
    const digBlend = smooth(50, 4000, excavatedDepthM) * 0.75;
    effectiveWeights[0] = effectiveWeights[0]! * (1 - digBlend) + dug.lava * 0.65 * digBlend;
    effectiveWeights[1] = effectiveWeights[1]! * (1 - digBlend) + dug.lava * 0.35 * digBlend;
    effectiveWeights[2] = effectiveWeights[2]! * (1 - digBlend) + dug.upper * digBlend;
    effectiveWeights[3] = effectiveWeights[3]! * (1 - digBlend) + dug.lower * digBlend;
    if (effectiveWeights.length > 4) effectiveWeights[4] = effectiveWeights[4]! * (1 - digBlend) + dug.mantle * digBlend;
  }

  let primaryIndex = 0;
  let secondaryIndex = Math.min(1, profile.units.length - 1);
  let bestWeight = -1;
  let secondWeight = -1;
  for (let i = 0; i < profile.units.length; i++) {
    const w = effectiveWeights[i]!;
    if (w > bestWeight) {
      secondWeight = bestWeight;
      secondaryIndex = primaryIndex;
      bestWeight = w;
      primaryIndex = i;
    } else if (w > secondWeight) {
      secondWeight = w;
      secondaryIndex = i;
    }
  }

  const primaryUnit = profile.units[primaryIndex]!;
  const secondaryUnit = profile.units[secondaryIndex]!;
  const parts = profile.units.map((u, i) => [u.minerals, effectiveWeights[i]!] as const);
  let minerals = blendMixes(...parts);
  const rockElements = inventory(e => profile.units.reduce((sum, u, i) => sum + effectiveWeights[i]! * u.elements[e], 0));
  let elementsInv = rockElements;
  const cover = (what: MineralMix, share: number) => {
    const over = inventoryOfMix(what), under = elementsInv;
    minerals = blendMixes([minerals, 1 - share], [what, share]);
    elementsInv = inventory(e => under[e] * (1 - share) + over[e] * share);
  };

  const isSolid = profile.regime !== 'gas-giant' && profile.regime !== 'ice-giant';
  const liquidWater = (profile.liquidHistory?.today ?? true) && isSolid && profile.pressurePa > 611 && temperatureK > 272 && rainMYr > 0.01;
  const weathering = isSolid
    ? clamp(
      (liquidWater ? smooth(0, 1.2, rainMYr) * smooth(0.8, 0.05, slope) : 0)
      + (profile.regime === 'arid-rock' ? 0.15 : 0),
      0,
      1,
    )
    : 0;
  const oxidation = isSolid
    ? clamp((profile.airSea.gases.o2 ?? 0) * 4 + (profile.regime === 'arid-rock' ? 0.45 : 0), 0, 1)
    : 0;

  const freshEjecta = clamp(query.freshEjecta ?? 0, 0, 1);
  const dirVec: [number, number, number] = [dir[0], dir[1], dir[2]];
  const craterExposure = query.craterExposure ?? (0.0005 * (0.5 + 0.5 * fbm(dirVec, 1.5, 1, 0.7, 0.03, profile.seed + 83, 0.03)));
  const spaceWeathering = isSolid && profile.pressurePa < 50
    ? clamp((1 - Math.exp(-craterExposure / 3.2e-4)) * (1 - 0.8 * freshEjecta) * (1 - 0.6 * smooth(0.42, 0.75, slope)), 0, 1)
    : 0;

  const ices = isSolid && depthShare < 0.05
    ? stableIceShares(temperatureK, profile.pressurePa, availableIceBudget(profile))
    : { shares: { waterIce: 0, co2Ice: 0, so2Ice: 0, nh3Ice: 0, ch4Ice: 0, coIce: 0, n2Ice: 0 }, totalShare: 0, dominantKind: 'none' as const };

  const lifeActive = profile.regime === 'wet-world' && (profile.airSea.gases.o2 ?? 0) > 0.02 && liquidWater && ices.totalShare < 0.4;
  if (lifeActive && weathering > 0.1) {
    const humusShare = clamp(0.06 * weathering * smooth(276, 294, temperatureK) * smooth(0.6, 0.05, slope), 0, 0.08);
    if (humusShare > 0) cover({ humus: 1 }, humusShare);
  }

  if (ices.totalShare > 0.02 && primaryUnit.stratum !== 'ice' && profile.regime !== 'icy-world' && profile.regime !== 'comet') {
    const frostMix: MineralMix = {};
    for (const [species, share] of Object.entries(ices.shares)) {
      if (share > 0) frostMix[species as IceSpecies] = share;
    }
    const frostCap = clamp(ices.totalShare * smooth(0.55, 0.1, slope) * 0.75, 0, 0.85);
    if (frostCap > 0.01) cover(frostMix, frostCap);
  }

  minerals = normalizeMix(minerals);
  let traces = traceElementsOfMix(minerals);
  const activity = query.crust ? crustActivity(query.crust, query.cellM) : undefined;
  let metallogenyCauses: readonly string[] = [];
  if (query.crust && activity) {
    const enriched = enrichCrustOres(minerals, elementsInv, {
      crust: query.crust,
      activity,
      crustInventory: profile.crust,
      seaSulphur: profile.airSea.sea?.inventory.S ?? 0,
      traces,
      regime: profile.regime,
      seed: profile.seed,
      dir,
      radiusM: profile.radiusM,
      cellM: query.cellM,
      liquidWater,
      oxidized: oxidation > 0.25,
    });
    minerals = normalizeMix(enriched.minerals);
    elementsInv = enriched.elements;
    traces = traceElementsOfMix(minerals);
    metallogenyCauses = enriched.causes;
  }
  const rawElements = elementsOfMix(minerals);

  const volcanicWeight = clamp(query.volcanicWeight ?? activity?.volcanicWeight ?? (primaryUnit.stratum === 'lava' ? 0.6 : 0.1), 0, 1);
  const tectonicStrain = clamp(query.tectonicStrain ?? activity?.tectonicStrain ?? 0.2, 0, 1);
  const lastSeaGyrAgo = profile.liquidHistory?.lastEndedGyrAgo;
  const hadWater = profile.liquidHistory === undefined || profile.liquidHistory.today ||
    lastSeaGyrAgo !== undefined && (query.crust === undefined || query.crust.crustMyr / 1000 >= lastSeaGyrAgo);
  const ores = evaluateOres(minerals, traces, {
    volcanic: volcanicWeight,
    hydrothermal: volcanicWeight * tectonicStrain * (liquidWater ? 1 : 0.2),
    oxidized: oxidation > 0.25,
    hadWater,
    ...query.crust && { plateEdge: query.crust.edge, nearVent: query.crust.nearVent, crustAgeMyr: query.crust.crustMyr },
  });

  const soil = evaluateSoil(minerals, elementsInv, traces, {
    temperatureK,
    runoffMYr,
    weathering,
    pressurePa: profile.pressurePa,
    nitrogenAirShare: nitrogen(profile.airSea.gases),
    lifeActive,
    iceShare: ices.totalShare,
  });

  const magneticLatRad = query.magneticLatRad ?? Math.asin(clamp(dir[2], -1, 1));
  const radiation = radiationAtPlace({
    pressurePa: profile.pressurePa,
    gravityMs2: profile.gravityMs2,
    o2Share: profile.airSea.gases.o2 ?? 0,
    dipoleSurfaceT: query.dipoleSurfaceT ?? 0,
    magneticLatRad,
    windDensityCm3: query.windDensityCm3 ?? 6.5,
    starFluxWm2: profile.fluxWm2,
    starTemperatureK: profile.starTemperatureK,
    starAgeGyr: profile.ageGyr,
    hostGiantDipoleT: profile.hostGiantDipoleT,
    hostOrbitRadii: profile.hostOrbitRadii,
    ...((query.hostBeltDoseSvYr ?? profile.hostBeltDoseSvYr) !== undefined && {
      hostBeltDoseSvYr: query.hostBeltDoseSvYr ?? profile.hostBeltDoseSvYr,
    }),
    rockKShare: traces.K,
    rockThPpm: traces.Th * 1e6,
    rockUPpm: traces.U * 1e6,
    ageGyr: profile.ageGyr,
  });

  const soilOptics = primaryUnit.soilOptics;
  const porosity = profile.regime === 'comet'
    ? 0.65
    : profile.regime === 'small-body'
      ? 0.35
      : clamp(0.04 + 0.30 * weathering + 0.22 * spaceWeathering - 0.15 * smooth(0.4, 0.8, slope), 0.01, 0.55);
  const roughness = clamp(0.15 + 0.45 * slope + 0.25 * freshEjecta, 0.05, 0.95);
  const radar = radarSignature(minerals, porosity, roughness);
  const albedo415 = reflectanceAt(minerals, soilOptics, spaceWeathering, 0.415);
  const albedo550 = reflectanceAt(minerals, soilOptics, spaceWeathering, 0.550);
  const albedo750 = reflectanceAt(minerals, soilOptics, spaceWeathering, 0.750);
  const albedo950 = reflectanceAt(minerals, soilOptics, spaceWeathering, 0.950);

  // source: Lucey et al. (2017) space weathering shifts Christiansen feature longward by ~0.1 um
  const baseCf = christiansenUmOfMix(minerals);
  const christiansenUm = baseCf > 0 ? baseCf + 0.1 * spaceWeathering : 0;

  const properties: PlaceProperties = {
    densityKgM3: densityKgM3OfMix(minerals),
    strengthRel: strengthRelOfMix(minerals),
    mohs: mohsOfMix(minerals),
    porosity,
    grainSizeUm: soilOptics.grainSizeUm,
    christiansenUm,
    neutronAbsorptionCm2G: thermalNeutronAbsorptionCm2G(rawElements),
    epithermalNeutrons: epithermalNeutronRate(elementsInv.H),
    xray: xrayFluorescenceRatios(rawElements),
    radar,
    albedo550,
    albedo750,
    uvVisRatio: albedo750 > 0 ? albedo415 / albedo750 : 0,
    nirVisRatio: albedo750 > 0 ? albedo950 / albedo750 : 0,
  };

  const crustAgeGyr = query.crustAgeGyr ?? (query.crust ? query.crust.crustMyr / 1000 : primaryUnit.stratum === 'lava' ? profile.ageGyr * 0.55 : profile.ageGyr * 0.9);
  const reasons: string[] = [primaryUnit.why, ...metallogenyCauses];
  if (excavatedDepthM > 50) reasons.push(`impact-excavated to ${Math.round(excavatedDepthM)} m`);
  if (weathering > 0.25) reasons.push('chemically weathered by liquid water');
  if (oxidation > 0.35 && isSolid) reasons.push('surface iron oxidised by air');
  if (spaceWeathering > 0.3) reasons.push('space-weathered by micrometeorites and solar wind');
  if (ices.totalShare > 0.2 && primaryUnit.stratum !== 'ice') reasons.push(`mantled by ${ices.dominantKind}`);
  if (ores.primaryKind !== 'none') reasons.push(`enriched in ${ores.primaryKind} ore`);

  const coat = ices.totalShare > 0.15
    ? 'snow'
    : lifeActive && soil.organicShare > 0.01
      ? 'moss coat'
      : oxidation > 0.35 && elementsInv.Fe > 0.04
        ? 'rust'
        : 'dirt';
  const coatShare = clamp(Math.max(ices.totalShare, soil.organicShare * 6, weathering * 0.5, spaceWeathering * 0.3), 0, 1);

  return succeeded({
    rock: primaryUnit.rockName,
    rockId: primaryUnit.id,
    why: reasons.join('; '),
    formation: {
      regime: profile.regime,
      stratum: primaryUnit.stratum,
      meltFraction: primaryUnit.meltFraction,
      crustAgeGyr,
      excavatedDepthM,
      weathering,
      oxidation,
      spaceWeathering,
      iceCover: ices.totalShare,
      ...query.crust && { plateEdge: query.crust.edge, nearVent: query.crust.nearVent },
      ...query.cellM !== undefined && { cellM: query.cellM },
    },
    minerals,
    rockElements,
    elements: elementsInv,
    traces,
    ores,
    ices,
    soil,
    air: profile.airSea,
    radiation,
    properties,
    matter: {
      base: primaryUnit.matterBase,
      secondary: secondaryUnit.matterBase,
      coat,
      coatShare,
      grainM: soilOptics.grainSizeUm * 1e-6,
      roughness,
      iceShare: ices.totalShare,
    },
  });
}
