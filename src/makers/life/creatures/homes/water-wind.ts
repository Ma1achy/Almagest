import { byName, childOf, draw } from '../../../../core/random/chain';
import { pow } from '../../../../core/math/det';
import { type Sea as WildSeaInput, WATER as WILD_SEA_WATER, ways as wildSeaWays } from '../../alien/genomes/sea';
import type { WindBodyLogic } from '../growth/bases/wind-lith';
import type { BuilderKind, PartRecord, SpeciesRecord } from '../growth/types';
import { REEF_SPECIES_BASES, reefSuitability } from '../reef-records';
import { evaluateWindLifeBudget, makeBodyMetrics, makeNeeds, qty, tol, type HomePlacementReport, type HomeQuery } from './common';

export function wildSeasHome(query: Extract<HomeQuery, { readonly home: 'wild-seas' }>): HomePlacementReport {
  const imaginedLife = query.imaginedLife ?? false;
  if (!imaginedLife) {
    return { home: 'wild-seas', enabled: false, reasonIfEmpty: 'imaginedLife is off by default', species: [] };
  }
  const sea: WildSeaInput = {
    seed: query.sea?.seed ?? 17,
    light: query.sea?.light ?? 0.02,
    best: query.sea?.best ?? 485,
    see: query.sea?.see ?? 18,
    depth: query.sea?.depth ?? 220,
    clear: query.sea?.clear ?? 140,
    bar: query.sea?.bar ?? 23,
    T: query.sea?.T ?? 9,
    oxygen: query.sea?.oxygen ?? 0.75,
    lime: query.sea?.lime ?? 0.8,
    grown: query.sea?.grown ?? 0.6,
    spring: query.sea?.spring ?? 0.15,
    shelter: query.sea?.shelter ?? 0.25,
    roof: query.sea?.roof ?? 0,
    kinship: 0,
  };
  const driveWeights = wildSeaWays(sea);
  const rankedDrives = (Object.entries(driveWeights) as [keyof typeof driveWeights, number][])
    .sort((a, b) => b[1] - a[1]);
  const pace = WILD_SEA_WATER.pace(sea);
  const foodFlux = sea.grown * WILD_SEA_WATER.sinks(sea.depth) + sea.spring;
  const lampChance = WILD_SEA_WATER.lamps(sea);

  const species: SpeciesRecord[] = rankedDrives.slice(0, 4).map(([drive, weight], idx) => {
    const spSeed = childOf(sea.seed, 'species', idx + 1);
    const isPredator = idx === 0 && foodFlux > 0.05;
    const massKg = Math.max(0.08, (isPredator ? 18 : 2.4) * pow(Math.max(0.02, foodFlux), 0.65) * (0.6 + 0.8 * draw(spSeed, 'sea.m')));
    const lengthM = Math.max(0.14, 0.42 * pow(massKg, 1 / 3));
    const hasLamp = draw(spSeed, 'sea.lamp') < lampChance;
    const seaParts: PartRecord[] = [
      { name: `${drive}-propulsor`, kind: 'fin', quantities: { driveWeight: qty(weight, '1'), eyeScale: qty(WILD_SEA_WATER.eye(sea), '1') }, tags: ['swim', drive] },
    ];
    if (hasLamp) {
      seaParts.push({ name: 'photophore-organ', kind: 'lamp', quantities: { lampShare: qty(lampChance, 'share') }, tags: ['bioluminescent'] });
    }
    return {
      id: `wild-sea-${drive}-${idx}`,
      seed: spSeed,
      base: drive === 'flap' ? 'weft' : 'trout',
      kingdom: 'animal',
      media: { water: 1 },
      trophic: isPredator ? 'carnivore' : drive === 'jet' ? 'filter' : 'omnivore',
      needs: makeNeeds({
        warmthC: tol(sea.T - 8, sea.T - 3, sea.T + 4, sea.T + 10, 'C'),
        depthM: tol(Math.max(0, sea.depth * 0.25), sea.depth * 0.6, sea.depth * 1.5, sea.depth * 2.5 + 100, 'm'),
        pressurePa: tol(1e5, sea.bar * 0.5e5, sea.bar * 1.5e5, sea.bar * 3e5 + 5e5, 'Pa'),
        lightShare: tol(0, sea.light * 0.1, Math.min(1, sea.light * 5 + 0.01), 1, 'share'),
        oxygenShare: tol(0.02, Math.max(0.03, sea.oxygen * 0.12), 0.3, 0.45, 'share'),
        saltPpt: tol(18, 28, 40, 52, 'ppt'),
      }),
      body: makeBodyMetrics(massKg, lengthM * 0.32, lengthM, lengthM * 0.3, Math.max(0.15, 2.2 * pace * pow(massKg, 0.16)), isPredator ? 2 : 24),
      parts: seaParts,
      homeKind: 'wild-seas',
      playerVisible: true,
      causes: [`sea.ts drive '${drive}' (weight ${weight.toFixed(2)}, pace ${pace.toFixed(2)}, lamps ${lampChance.toFixed(2)})`],
    };
  });
  return { home: 'wild-seas', enabled: true, species };
}

export function windFedHome(query: Extract<HomeQuery, { readonly home: 'wind-fed' }>): HomePlacementReport {
  const cond = query.wind;
  const imaginedLife = cond.imaginedLife ?? false;
  if (!imaginedLife) {
    return { home: 'wind-fed', enabled: false, reasonIfEmpty: 'imaginedLife is off by default', species: [] };
  }
  const budget = evaluateWindLifeBudget(cond);
  if (!budget.windBeatsLight) {
    return {
      home: 'wind-fed',
      enabled: true,
      reasonIfEmpty: `harvestable wind (${budget.harvestableWindWM2.toFixed(2)} W/m^2) does not beat photosynthesis (${budget.usablePhotosyntheticWM2.toFixed(2)} W/m^2) or 1.5 W/m^2 floor`,
      species: [],
    };
  }

  const logics: readonly WindBodyLogic[] = [
    'reed-organ',
    'ripple-lattice',
    'cilia-mat',
    'whorl-crown',
    'gorge-span',
    'bellows-bladder',
  ];
  const tC = cond.temperatureC ?? 12;
  const pPa = cond.pressurePa ?? 140000;
  const gMS2 = cond.gravityMS2 ?? 9.81;

  const species: SpeciesRecord[] = logics.map((logic, idx) => {
    const spSeed = childOf(cond.seed, 'species', idx);
    const scale = Math.min(2.2, Math.max(0.6, pow(budget.harvestableWindWM2 / 4, 0.25)));
    const widthM = (logic === 'gorge-span' ? 4.4 : logic === 'ripple-lattice' ? 2.2 : 1.3) * scale;
    const heightM = (logic === 'cilia-mat' ? 0.22 : logic === 'reed-organ' ? 2.1 : 1.3) * scale;
    const massKg = Math.max(0.5, widthM * heightM * 8.5);
    const builderKind: BuilderKind | undefined = logic === 'cilia-mat' || logic === 'ripple-lattice'
      ? 'mat'
      : logic === 'gorge-span'
        ? 'web'
        : undefined;
    return {
      id: `wind-${logic}-${cond.seed}`,
      seed: spSeed,
      base: `wind-${logic}`,
      kingdom: 'plant',
      media: { land: 1 },
      trophic: 'windtroph',
      needs: makeNeeds({
        warmthC: tol(tC - 28, tC - 12, tC + 14, tC + 30, 'C'),
        lightShare: tol(0, 0, 0.15, 0.45, 'share'),
        pressurePa: tol(30000, pPa * 0.6, pPa * 1.8, 1.5e6, 'Pa'),
        gravityMS2: tol(2, gMS2 * 0.6, gMS2 * 1.6, 28, 'm/s2'),
        oxygenShare: tol(0, 0, 0.25, 0.4, 'share'),
      }),
      body: makeBodyMetrics(massKg, heightM, widthM, widthM * 0.5, 0, 12, 2.4),
      parts: [
        {
          name: `${logic}-harvester`,
          kind: 'vane',
          quantities: {
            harvestWM2: qty(budget.harvestableWindWM2, 'W/m2'),
            wakeSpacingM: qty(widthM * 7.5, 'm'),
          },
          tags: ['wind-fed', logic, 'non-green'],
        },
      ],
      ...(builderKind ? { builderKind } : {}),
      homeKind: 'wind-fed',
      playerVisible: true,
      causes: [`wind harvest ${budget.harvestableWindWM2.toFixed(2)} W/m^2 > light ${budget.usablePhotosyntheticWM2.toFixed(2)} W/m^2; wake spacing ${(widthM * 7.5).toFixed(1)} m`],
    };
  });
  return { home: 'wind-fed', enabled: true, species };
}

export function reefHome(query: Extract<HomeQuery, { readonly home: 'reef' }>): HomePlacementReport {
  const spot = query.reef;
  const kd = spot.kdPerM ?? 0.065;
  const surfaceLight = spot.surfaceLightShare ?? 1.0;
  // source: Beer-Lambert underwater irradiance I(z) = I_0 * exp(-k_d * z) (reef/old/zone.ts)
  const lightAtDepth = surfaceLight * Math.exp(-kd * Math.max(0, spot.depthM));
  const flow = spot.flowShare ?? Math.max(0.12, 0.85 * Math.exp(-spot.depthM / 22));
  const steep = spot.steepShare ?? (spot.depthM > 18 && spot.depthM < 90 ? 0.7 : 0.22);
  const tC = spot.temperatureC ?? (spot.depthM > 500 ? 4 : 26);

  const scored = REEF_SPECIES_BASES
    .map(base => {
      const ventFit = base.group === 'vent' ? (spot.ventActivityShare ?? (spot.depthM >= 1200 ? 0.8 : 0)) : 1;
      return { base, score: reefSuitability(base, lightAtDepth, flow, steep, spot.depthM) * ventFit };
    })
    .filter(entry => entry.score > 0.08)
    .sort((a, b) => b.score - a.score);

  const species: SpeciesRecord[] = scored.map(({ base, score }, idx) => {
    const spSeed = byName(spot.seed, 'species', base.id);
    const widthM = base.widthRangeM[0] + (base.widthRangeM[1] - base.widthRangeM[0]) * (0.35 + 0.5 * draw(spSeed, 'reef.w'));
    const heightM = Math.max(0.06, widthM * base.heightOverWidth);
    const density = base.group === 'stony-coral' ? 1950 : 1035;
    const massKg = Math.max(0.1, density * widthM * widthM * heightM * 0.16);
    const builderKind: BuilderKind | undefined = base.builder
      ? base.group === 'weed'
        ? base.id === 'reef-sargassum' ? 'float' : 'mat'
        : 'coral'
      : undefined;
    return {
      id: `${base.id}-d${Math.round(spot.depthM)}`,
      seed: spSeed + idx,
      base: base.id,
      kingdom: base.kingdom,
      media: { water: 1 },
      trophic: base.trophic,
      needs: makeNeeds({
        warmthC: base.group === 'vent' ? tol(1, 2, 18, 45, 'C') : base.id === 'reef-giant-kelp' ? tol(4, 8, 20, 25, 'C') : tol(18, 22, 30, 34, 'C'),
        depthM: tol(base.depthRangeM[0] * 0.5, base.depthRangeM[0], base.depthRangeM[1], base.depthRangeM[1] * 1.35, 'm'),
        lightShare: tol(base.group === 'vent' ? 0 : base.lightOptShare * 0.08, base.lightOptShare * 0.35, Math.min(1, base.lightOptShare * 2.2), 1.2, 'share'),
        saltPpt: tol(26, 32, 38, 42, 'ppt'),
        pressurePa: tol(1e5, 1e5 + spot.depthM * 1e4 * 0.5, 1e5 + spot.depthM * 1e4 * 1.5, 4.5e7, 'Pa'),
      }),
      body: makeBodyMetrics(massKg, heightM, widthM, widthM * 0.5, 0, 8, base.kingdom === 'plant' ? 3.8 : 0),
      parts: [
        { name: `${base.form}-colony`, kind: base.form, quantities: { suitability: qty(score, '1', 0, 1) }, tags: [base.group, base.form] },
      ],
      ...(builderKind ? { builderKind } : {}),
      homeKind: 'reef',
      playerVisible: true,
      causes: [`reef suitability ${score.toFixed(2)} at depth ${spot.depthM} m, light ${lightAtDepth.toFixed(3)}, flow ${flow.toFixed(2)} (${tC} C)`],
    };
  });

  return {
    home: 'reef',
    enabled: true,
    ...(species.length === 0 ? { reasonIfEmpty: 'depth and light outside coral, kelp and vent tolerances' } : {}),
    species,
  };
}
