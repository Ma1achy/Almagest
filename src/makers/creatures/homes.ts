import { byName, childOf, draw } from '../../core/chain';
import { pow } from '../../universe/det';
import { lith as growLith } from '../alien/life-core/lith';
import { type Sea as WildSeaInput, WATER as WILD_SEA_WATER, ways as wildSeaWays } from '../alien/life-core/sea';
import { HOME as DEFAULT_ROCK_WORLD, type Rec as RockWorldRec, airAt as rockAirAt, livesHere as rockLivesHere, lush as rockLush, pull as rockPull, unfit as rockUnfit } from '../alien/rock-world/globe';
import { OTHERS, type OtherId, otherSky } from '../alien/life/others';
import { AIRS, type Air as AloftAir } from '../fauna/aloft/air';
import { niches as aloftNiches } from '../fauna/aloft/place';
import type { WindBodyLogic } from './growth/bases';
import { REEF_SPECIES_BASES, reefSuitability } from './reef-records';
import type {
  BuilderKind,
  HomeKind,
  PartRecord,
  Quantity,
  SpeciesBody,
  SpeciesNeeds,
  SpeciesRecord,
  Tolerance,
} from './growth/types';

function qty(value: number, unit: string, minScale = 0.65, maxScale = 1.45): Quantity {
  return { value, unit, range: [value * minScale, value * maxScale] };
}

function tol(min: number, optLo: number, optHi: number, max: number, unit: string): Tolerance {
  return { min, optLo, optHi, max, unit };
}

function makeNeeds(overrides: Partial<SpeciesNeeds>): SpeciesNeeds {
  return {
    warmthC: overrides.warmthC ?? tol(-10, 8, 28, 44, 'C'),
    coldestMonthC: overrides.coldestMonthC ?? tol(-25, 0, 22, 40, 'C'),
    warmestMonthC: overrides.warmestMonthC ?? tol(2, 14, 34, 50, 'C'),
    rainMmYr: overrides.rainMmYr ?? tol(0, 400, 2200, 8000, 'mm/yr'),
    lightShare: overrides.lightShare ?? tol(0, 0.15, 1.0, 2.0, 'share'),
    soilShare: overrides.soilShare ?? tol(0, 0.1, 0.9, 1.0, 'share'),
    saltPpt: overrides.saltPpt ?? tol(0, 0, 38, 50, 'ppt'),
    depthM: overrides.depthM ?? tol(0, 0, 50, 200, 'm'),
    gravityMS2: overrides.gravityMS2 ?? tol(1.5, 4.0, 18.0, 32.0, 'm/s2'),
    pressurePa: overrides.pressurePa ?? tol(8000, 40000, 350000, 2.5e7, 'Pa'),
    oxygenShare: overrides.oxygenShare ?? tol(0.05, 0.14, 0.30, 0.45, 'share'),
  };
}

function makeBodyMetrics(
  massKg: number,
  heightM: number,
  lengthM: number,
  canopyRadiusM: number,
  speedMS: number,
  groupSize = 4,
  lai = 0,
): SpeciesBody {
  // source: Kleiber 1932 Hilgardia 6:315-353 basal metabolic rate B ~ 3.4 * M^0.75 W
  const metabolicW = 3.4 * pow(Math.max(1e-4, massKg), 0.75);
  const generationYr = Math.max(0.25, 1.1 * pow(Math.max(1e-3, massKg), 0.25));
  const homeRangeM2 = speedMS > 0.01 ? Math.max(10, 450 * pow(massKg, 1.05)) : Math.PI * Math.max(0.5, canopyRadiusM * 2) ** 2;
  return {
    massKg: qty(massKg, 'kg'),
    heightM: qty(heightM, 'm'),
    lengthM: qty(lengthM, 'm'),
    canopyRadiusM: qty(canopyRadiusM, 'm'),
    metabolicW: qty(metabolicW, 'W'),
    speedMS: qty(speedMS, 'm/s'),
    groupSize: qty(groupSize, '1', 1, 4),
    homeRangeM2: qty(homeRangeM2, 'm2'),
    lai: qty(lai, 'm2/m2'),
    generationYr: qty(generationYr, 'yr'),
  };
}

export interface WindHomeConditions {
  readonly seed: number;
  readonly windSpeedMS: number;
  readonly airDensityKgM3: number;
  readonly starLightFluxWM2: number;
  readonly gravityMS2?: number;
  readonly temperatureC?: number;
  readonly pressurePa?: number;
  readonly canyonChannelBoost?: number;
  readonly imaginedLife?: boolean;
}

export interface ReefSpotConditions {
  readonly seed: number;
  readonly depthM: number;
  readonly surfaceLightShare?: number;
  readonly kdPerM?: number;
  readonly flowShare?: number;
  readonly steepShare?: number;
  readonly temperatureC?: number;
  readonly ventActivityShare?: number;
}

export type HomeQuery =
  | { readonly home: 'giants-air'; readonly seed?: number; readonly air?: AloftAir; readonly imaginedLife?: boolean }
  | { readonly home: 'rock-world'; readonly world?: RockWorldRec; readonly basinDepthM?: number; readonly ventShare?: number; readonly imaginedLife?: boolean }
  | { readonly home: 'other-chemistry'; readonly place?: OtherId | 'sky-rope'; readonly seed?: number; readonly imaginedLife?: boolean }
  | { readonly home: 'wild-seas'; readonly sea?: Partial<WildSeaInput>; readonly imaginedLife?: boolean }
  | { readonly home: 'wind-fed'; readonly wind: WindHomeConditions }
  | { readonly home: 'reef'; readonly reef: ReefSpotConditions };

export interface WindEnergyBudget {
  readonly windKineticFluxWM2: number;
  readonly harvestableWindWM2: number;
  readonly usablePhotosyntheticWM2: number;
  readonly windBeatsLight: boolean;
  readonly wakeShadowLengthM: number;
}

// source: briefs_jobs_wind-life.md — wind kinetic power flux 0.5 * rho * v^3 * eta_bio (eta_bio = 0.038 << Betz 0.593) vs photosynthetic yield (eta_photo = 0.045)
export function evaluateWindLifeBudget(cond: WindHomeConditions, canopyWidthM = 1.5): WindEnergyBudget {
  const effectiveWindMS = cond.windSpeedMS * (1 + 0.45 * (cond.canyonChannelBoost ?? 0));
  const windKineticFluxWM2 = 0.5 * cond.airDensityKgM3 * effectiveWindMS * effectiveWindMS * effectiveWindMS;
  const harvestableWindWM2 = windKineticFluxWM2 * 0.038;
  const usablePhotosyntheticWM2 = Math.max(0, cond.starLightFluxWM2) * 0.045;
  return {
    windKineticFluxWM2,
    harvestableWindWM2,
    usablePhotosyntheticWM2,
    windBeatsLight: harvestableWindWM2 >= 1.5 && harvestableWindWM2 > usablePhotosyntheticWM2,
    wakeShadowLengthM: canopyWidthM * 7.5,
  };
}

export interface HomePlacementReport {
  readonly home: HomeKind;
  readonly enabled: boolean;
  readonly reasonIfEmpty?: string;
  readonly species: readonly SpeciesRecord[];
}

export function speciesForHome(query: HomeQuery): HomePlacementReport {
  if (query.home === 'giants-air') {
    const imaginedLife = query.imaginedLife ?? false;
    if (!imaginedLife) {
      return { home: 'giants-air', enabled: false, reasonIfEmpty: 'imaginedLife is off by default', species: [] };
    }
    const air = query.air ?? AIRS.thick!;
    const foundNiches = aloftNiches(air, { imaginedLife: true });
    if (foundNiches.length === 0) {
      return { home: 'giants-air', enabled: true, reasonIfEmpty: 'no cloud deck satisfies water, heat and food larder limits', species: [] };
    }
    const seed = query.seed ?? 0x414c4f46;
    const species: SpeciesRecord[] = [];
    for (let i = 0; i < foundNiches.length; i++) {
      const n = foundNiches[i]!;
      if (n.way === 'haze') continue;
      const meanSpanM = 0.5 * (n.size[0] + Math.min(n.size[1], n.size[0] * 4));
      const pPa = n.p * 1e5;
      const baseId = n.way === 'great float'
        ? air.star < 4000 ? 'aloft-sablecap' : 'aloft-hollowhill'
        : n.way === 'gas float'
          ? 'aloft-mistcomb'
          : n.way === 'swimmer'
            ? 'aloft-strainling'
            : n.way === 'guest'
              ? 'aloft-reeffan'
              : air.mu > 20 ? 'aloft-stayer' : 'aloft-nightjib';
      const isFloater = n.way === 'great float' || n.way === 'gas float';
      const massKg = isFloater
        ? Math.max(0.8, 0.45 * meanSpanM * meanSpanM)
        : Math.max(0.15, 0.18 * pow(meanSpanM, 2.4));
      const builderKind: BuilderKind | undefined = n.way === 'great float' ? 'float' : undefined;
      const parts: PartRecord[] = [
        { name: isFloater ? 'hydrogen-envelope' : 'fuselage-hull', kind: 'hull', quantities: { spanM: qty(meanSpanM, 'm') }, tags: [n.way] },
        { name: n.way === 'flier' ? 'tandem-sails' : 'trailing-comb-skirt', kind: n.way === 'flier' ? 'wing' : 'filter', quantities: { areaM2: qty(meanSpanM * meanSpanM * 0.35, 'm2') }, tags: [n.way === 'flier' ? 'fly' : 'drift'] },
      ];
      species.push({
        id: `cloud-${n.way.replace(/\s+/g, '-')}-${i}`,
        seed: childOf(seed, 'species', i),
        base: baseId,
        kingdom: n.eats.includes('light') ? 'plant' : 'animal',
        media: { air: 1 },
        trophic: n.eats.includes('light') ? 'autotroph' : n.way === 'flier' ? 'carnivore' : 'filter',
        needs: makeNeeds({
          warmthC: tol(-35, -10, 45, 75, 'C'),
          pressurePa: tol(pPa * 0.35, pPa * 0.7, pPa * 1.4, pPa * 2.4, 'Pa'),
          gravityMS2: tol(1.5, air.g * 0.6, air.g * 1.3, 35, 'm/s2'),
          oxygenShare: tol(0, 0, 0.25, 0.4, 'share'),
          soilShare: tol(0, 0, 0, 0.1, 'share'),
        }),
        body: makeBodyMetrics(massKg, meanSpanM * 0.55, meanSpanM, meanSpanM * 0.5, isFloater ? 0.4 : 6.5, n.way === 'swimmer' ? 18 : 3),
        parts,
        ...(builderKind ? { builderKind } : {}),
        homeKind: 'giants-air',
        playerVisible: true,
        causes: [`aloft/place.ts niche '${n.way}' at ${n.p.toFixed(2)} bar eating ${n.eats}`],
      });
    }
    return { home: 'giants-air', enabled: true, species };
  }

  if (query.home === 'rock-world') {
    const imaginedLife = query.imaginedLife ?? query.world?.imaginedLife ?? false;
    const rec: RockWorldRec = { ...(query.world ?? DEFAULT_ROCK_WORLD), imaginedLife };
    if (!imaginedLife) {
      return { home: 'rock-world', enabled: false, reasonIfEmpty: 'imaginedLife is off by default', species: [] };
    }
    const reason = rockUnfit(rec);
    if (!rockLivesHere(rec) || reason !== null) {
      return { home: 'rock-world', enabled: true, reasonIfEmpty: reason ?? 'world failed livesHere rule', species: [] };
    }
    const depthM = query.basinDepthM ?? rec.basin * 0.75;
    const basinAir = rockAirAt(rec, depthM);
    const rho = basinAir.rho;
    const green = rockLush(rho, query.ventShare ?? 0.65);
    if (green < 0.02) {
      return { home: 'rock-world', enabled: true, reasonIfEmpty: 'supercritical CO2 density too low in this basin to dissolve silicones', species: [] };
    }
    const gMS2 = rockPull(rec);
    const species: SpeciesRecord[] = [];
    for (let lineIdx = 0; lineIdx < 3; lineIdx++) {
      const sample = growLith({ seed: rec.seed, g: gMS2 / 9.81, air: rho / 1.225, star: rec.teff, T: rec.T - 273.15, wet: rec.water, wind: 0.1, light: 0.001 }, lineIdx + 1, 1, 180);
      species.push({
        id: `clast-${rec.seed}-${lineIdx}`,
        seed: sample.seed,
        base: `lith-${rec.seed}-${lineIdx}`,
        kingdom: 'mineral',
        media: { land: 1 },
        trophic: 'chemotroph',
        needs: makeNeeds({
          warmthC: tol(150, 175, 275, 300, 'C'),
          coldestMonthC: tol(150, 170, 270, 300, 'C'),
          warmestMonthC: tol(150, 180, 285, 300, 'C'),
          rainMmYr: tol(0, 0, 0, 0.5, 'mm/yr'),
          pressurePa: tol(100 * 101325, basinAir.p * 0.7, basinAir.p * 1.4, 9e7, 'Pa'),
          gravityMS2: tol(1.5 * 9.81, gMS2 * 0.85, gMS2 * 1.4, 42, 'm/s2'),
          oxygenShare: tol(0, 0, 0, 1e4 / Math.max(1e5, basinAir.p), 'share'),
        }),
        body: makeBodyMetrics(sample.mass, sample.plan.H, sample.plan.R * 2, sample.plan.R, 0.004, 1),
        parts: [
          { name: 'silicate-hub', kind: 'hub', quantities: { radiusM: qty(sample.plan.R, 'm') }, tags: ['mineral'] },
          { name: 'radial-blocks', kind: 'leg', quantities: { count: qty(sample.plan.limbs.length, '1') }, tags: ['radial'] },
        ],
        homeKind: 'rock-world',
        playerVisible: false,
        causes: [`rock-world livesHere() at CO2 density ${rho.toFixed(0)} kg/m^3, lush=${green.toFixed(2)}`],
      });
    }
    return { home: 'rock-world', enabled: true, species };
  }

  if (query.home === 'other-chemistry') {
    const imaginedLife = query.imaginedLife ?? false;
    if (!imaginedLife) {
      return { home: 'other-chemistry', enabled: false, reasonIfEmpty: 'imaginedLife is off by default', species: [] };
    }
    const seed = query.seed ?? 0x4f544852;
    const requestedPlaces: readonly (OtherId | 'sky-rope')[] = query.place ? [query.place] : [...OTHERS, 'sky-rope'];
    const species: SpeciesRecord[] = requestedPlaces.map((place, idx) => {
      if (place === 'sky-rope') {
        return {
          id: 'chem-sky-rope',
          seed: childOf(seed, 'species', idx),
          base: 'aloft-glimnet',
          kingdom: 'plant',
          media: { air: 1 },
          trophic: 'chemotroph',
          needs: makeNeeds({
            warmthC: tol(-55, -25, 15, 35, 'C'),
            pressurePa: tol(500, 2000, 25000, 80000, 'Pa'),
            oxygenShare: tol(0, 0, 0.05, 0.25, 'share'),
            soilShare: tol(0, 0, 0, 0, 'share'),
          }),
          body: makeBodyMetrics(42, 95, 180, 14, 0.2, 1),
          parts: [
            { name: 'upper-buoyant-bulb', kind: 'hull', quantities: { lengthM: qty(24, 'm') }, tags: ['float'] },
            { name: 'ninety-km-tether-strand', kind: 'tether', quantities: { lengthM: qty(160, 'm') }, tags: ['shear-harvest'] },
          ],
          builderKind: 'web',
          homeKind: 'other-chemistry',
          playerVisible: true,
          causes: ['90 km altitude wind-shear tethered sky-rope'],
        };
      }
      const sky = otherSky(place);
      const starK = sky.star[0];
      const isMat = place === 'moor' || place === 'pan' || place === 'slag';
      const tempCByPlace: Record<OtherId, number> = {
        slag: 330,
        brim: 135,
        clang: 42,
        tallow: -179,
        pan: 48,
        moor: 310,
        press: 210,
      };
      const tC = tempCByPlace[place];
      return {
        id: `chem-${place}`,
        seed: childOf(seed, 'species', idx),
        base: isMat ? 'wind-cilia-mat' : place === 'brim' || place === 'clang' ? 'wind-reed-organ' : 'weir',
        kingdom: isMat ? 'plant' : 'animal',
        media: place === 'clang' || place === 'tallow' || place === 'pan' ? { land: 0.5, water: 0.5 } : { land: 1 },
        trophic: 'chemotroph',
        needs: makeNeeds({
          warmthC: tol(tC - 35, tC - 15, tC + 15, tC + 35, 'C'),
          coldestMonthC: tol(tC - 45, tC - 20, tC + 10, tC + 30, 'C'),
          warmestMonthC: tol(tC - 25, tC - 10, tC + 25, tC + 45, 'C'),
          oxygenShare: tol(0, 0, 0.02, 0.12, 'share'),
          lightShare: tol(0, 0.01, 0.8, 1.5, 'share'),
        }),
        body: makeBodyMetrics(isMat ? 28 : 16, isMat ? 0.35 : 1.15, isMat ? 2.6 : 1.6, isMat ? 1.3 : 0.8, isMat ? 0 : 0.65, 3),
        parts: [
          { name: `${place}-body`, kind: isMat ? 'sheet' : 'trunk', quantities: { starTempK: qty(starK, 'K', 0.9, 1.1) }, tags: [place] },
        ],
        ...(isMat ? { builderKind: 'mat' as const } : {}),
        homeKind: 'other-chemistry',
        playerVisible: true,
        causes: [`others.ts '${place}' chemistry under ${starK} K star`],
      };
    });
    return { home: 'other-chemistry', enabled: true, species };
  }

  if (query.home === 'wild-seas') {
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

  if (query.home === 'wind-fed') {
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

export function playerVisibleSpecies(records: readonly SpeciesRecord[]): readonly SpeciesRecord[] {
  return records.filter(r => r.playerVisible !== false && r.homeKind !== 'rock-world' && r.kingdom !== 'mineral');
}
