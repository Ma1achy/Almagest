import { powerAtKardashevW } from '../../shared/kardashev';
import { irradianceWm2 } from '../../../core/physics/light/stellar';
import { draw } from '../../../core/random/chain';
import { exp, log } from '../../../core/math/det';
import { LEAF_OXYGEN } from '../../../universe/systems/air/oxygen';
import type { PeopleLifeHistory } from '../../life/biospheres/gives';
import type { WorldCauses } from './people';
import type { PeopleBaseRecord } from './records';
import { clampUnit, saganKardashevOfWatts, SPEED_OF_LIGHT_MS, squareMetresToHectares, YEAR_S, type PopulationCount, type Ratio, type Watts, type Years } from './units';

export const DEVELOPMENT_STEPS = ['fire', 'farming', 'metal', 'steam', 'electric', 'atom', 'orbit', 'system', 'swarm', 'stars', 'beyond'] as const;
export type DevelopmentStepId = typeof DEVELOPMENT_STEPS[number];

export interface WorldGives {
  readonly fossilFuelJ: PeopleLifeHistory['fossilFuelJ'];
  readonly uraniumKg: number;
  readonly heatFlowWm2: number;
  readonly reliefM: number;
  readonly neighbours: number;
  readonly feedstockKg: number;
  readonly workableNativeMetalKg?: number;
  readonly underwaterPowerW?: Watts;
  readonly underwaterFoodW?: Watts;
}
const UNKNOWN: WorldGives = { fossilFuelJ: 0, uraniumKg: 0, heatFlowWm2: 0, reliefM: 0, neighbours: 0, feedstockKg: 0 };

export interface DevelopmentStepRecord {
  readonly id: DevelopmentStepId;
  readonly possible: boolean;
  readonly firstReachedYears: Years | null;
  readonly passedVia: string | null;
  readonly reason: string;
}
interface HeadsPiece { readonly from: Years; readonly heads: number; readonly most: number; readonly perYear: number; readonly livedBefore: number }
interface PowerSource {
  readonly id: Exclude<keyof EnergyBudget, 'totalPowerUsedW' | 'planetaryWasteHeatW' | 'swarmWasteHeatW' | 'wasteHeatGivenOffW' | 'kardashev'>;
  readonly from: Years;
  readonly startW: Watts;
  readonly mostW: Watts;
  readonly stockJ: number;
}
export interface DevelopmentPlan {
  readonly peopleSeed: number;
  readonly people: PeopleBaseRecord;
  readonly steps: Readonly<Record<DevelopmentStepId, DevelopmentStepRecord>>;
  readonly pieces: readonly HeadsPiece[];
  readonly sources: readonly PowerSource[];
  readonly needPerHeadW: Watts;
  readonly woodMostW: Watts;
  readonly wildFoodHeadsPerHa: number;
  readonly handFoodCapacityHeads: PopulationCount;
  readonly heatMostW: Watts;
  readonly starLuminosityW: Watts;
  readonly leaveDeltaVMs: number;
  readonly citiesYears: Years | null;
  readonly sailsYears: Years | null;
  readonly fleetSpeedC: number;
  readonly unknown: readonly string[];
  readonly nobody: boolean;
  readonly stopSummary: string;
}
export interface EnergyBudget {
  readonly foodW: Watts;
  readonly woodW: Watts;
  readonly fossilW: Watts;
  readonly waterW: Watts;
  readonly windW: Watts;
  readonly sunW: Watts;
  readonly groundHeatW: Watts;
  readonly atomW: Watts;
  readonly swarmW: Watts;
  readonly totalPowerUsedW: Watts;
  readonly planetaryWasteHeatW: Watts;
  readonly swarmWasteHeatW: Watts;
  readonly wasteHeatGivenOffW: Watts;
  readonly kardashev: number;
}
export interface DevelopmentState {
  readonly elapsedYears: Years;
  readonly alive: boolean;
  readonly populationHeads: PopulationCount;
  readonly foodCapacityHeads: PopulationCount;
  readonly highestActiveStep: DevelopmentStepId | 'none';
  readonly active: ReadonlySet<DevelopmentStepId>;
  readonly energy: EnergyBudget;
  readonly swarmCollectedShare: Ratio;
  readonly reasons: readonly string[];
}
export interface DevelopmentOptions {
  readonly mostKardashev?: number;
  readonly choosesToStay?: boolean;
  readonly brings?: ReadonlySet<DevelopmentStepId>;
}

// source: McEvoy & Jones 1978, Atlas of World Population History, heads on Earth by year
const EARTH_HEADS: readonly (readonly [year: number, heads: number])[] = [[-8000, 4.5e6], [-5000, 5e6], [-4000, 7e6], [-3000, 14e6], [-2000, 27e6], [-1000, 50e6], [-500, 100e6], [-200, 150e6], [1, 170e6], [1000, 265e6],
  [1500, 425e6], [1650, 545e6], [1750, 720e6], [1800, 900e6], [1850, 1200e6], [1900, 1625e6], [1950, 2500e6], [1975, 3900e6]];
// source: Uruk, sails on the Nile, first smelted bronze, Newcomen's engine, Pearl Street station, Chicago Pile-1, Sputnik
const EARTH_YEAR = { cities: -3500, sails: -3000, metal: -3300, steam: 1712, electric: 1882, atom: 1942, orbit: 1957 } as const;
type Craft = keyof typeof EARTH_YEAR;
const CRAFTS = Object.keys(EARTH_YEAR) as Craft[];

function livedOnEarthTo(year: number): number {
  let lived = 0;
  for (let i = 1; i < EARTH_HEADS.length; i++) {
    const [from, a] = EARTH_HEADS[i - 1]!, [until, b] = EARTH_HEADS[i]!, k = log(b / a) / (until - from), end = Math.min(year, until);
    if (end > from) lived += a * (exp(k * (end - from)) - 1) / k;
  }
  return lived;
}
const LIVED = Object.fromEntries(CRAFTS.map(c => [c, livedOnEarthTo(EARTH_YEAR[c])])) as Record<Craft, number>;
// source: OURS, half as many years lived again as to the first reactor: nobody has done it yet
const LIVED_FUSION = 1.5 * LIVED.atom;

const EARTH_AREA_M2 = 5.1e14, EARTH_FIRST_HEADS = EARTH_HEADS[0]![1], EARTH_LAND_SHARE = 0.29;
// source: Lieth 1975, the Miami model, g dry matter a m2 and year; 17.8 kJ/g (Lieth 1975)
const DRY_MATTER_J_G = 17800;
const miamiWm2 = (kelvin: number, rainMm: number) => Math.min(3000 / (1 + exp(1.315 - 0.119 * (kelvin - 273.15))), 3000 * (1 - exp(-0.000664 * rainMm))) * DRY_MATTER_J_G / YEAR_S;
// source: Zhu, Long & Ort 2008, at most 4.6 % of the sunlight becomes plant
const LEAF_MOST = 0.046;
// source: Trenberth, Fasullo & Kiehl 2009, 161 of 341 W/m2 reach and warm the ground
const GROUND_LIGHT = 161 / 341;
const EARTH_PLANTS_WM2 = miamiWm2(288, 1000);

// source: cleared share of 16 million km2 that could bear, Klein Goldewijk 2011 (HYDE), 3 in 1700 and 8.5 in 1900; tonnes a ha, Slicher van Bath 1963 and FAOSTAT 1900 and 2020; growth, McEvoy & Jones 8000 BC to 1750, 1750 to 1900, 1900 to 1975
const GRAIN_WM2_PER_T_HA = 15e6 * 1000 / 1e4 / YEAR_S;
const FIELDS = {
  hand: { cleared: 3 / 16, tonnesHa: 1, perYear: log(720 / 4.5) / 9750 },
  steam: { cleared: 8.5 / 16, tonnesHa: 1.3, perYear: log(1625 / 720) / 150 },
  electric: { cleared: 1, tonnesHa: 4.1, perYear: log(3900 / 1625) / 75 },
} as const;
// source: Smil 2000, Feeding the World: half of a harvest is eaten by people, the rest is seed, feed and loss
const EATEN = 0.5;
// source: FAO 2022, State of World Fisheries: 90 million t a year of wild catch from 3.6e14 m2 of sea, 5 MJ/kg
const CATCH_WM2 = 9e10 * 5e6 / 3.6e14 / YEAR_S;
// source: Kleiber 1947, 3.39 W kg^-3/4 at rest; FAO/WHO 2004, 1.75 times that at work
const needOf = (massKg: number) => 3.39 * exp(0.75 * log(massKg)) * 1.75;
const HUMAN_GENERATION_YEARS = 25;
// source: Smith 2014, Acta Astronautica 97: 14,000 to 44,000 heads found a people that lasts
export const LANDING_HEADS = 14000;
// source: OURS, a colony sends its own ships at a thousand million heads
const SENDS_HEADS = 1e9;
export const settleYears = (generationYears: Years): Years => log(SENDS_HEADS / LANDING_HEADS) / FIELDS.electric.perYear * generationYears / HUMAN_GENERATION_YEARS;
// source: OURS, food from one part in a hundred of the light under glass
const GLASS = 0.01;

// source: Belcher & McElwain 2008, Science 321: no fire spreads under 15 % oxygen
const FIRE_OXYGEN = 0.15;
// source: OURS, on the scale of WorldCauses where Earth has 0.6
const LEAST_ORE = 0.05, LEAST_WOOD = 0.02;
// source: Smil 2017, Energy and Civilization: wood and beasts of 500 W a head before coal
const WOOD_PER_HEAD_W = 500;
// source: Smil 2015, Power Density: a forest gives a fifth of its growth for good
const WOOD_FOR_GOOD = 0.2;
// source: Smil 2017: coal, oil and gas from 0.4 EJ in 1800, among 0.9e9 heads, to 490 EJ in 2019
const FOSSIL_START_PER_HEAD_W = 0.4e18 / YEAR_S / 0.9e9, FOSSIL_PER_YEAR = log(490 / 0.4) / 219;
// source: Smil 2017: all energy from 44 EJ in 1900 to 400 EJ in 2000
export const POWER_PER_YEAR = log(400 / 44) / 100;
const NEW_START_PER_HEAD_W = 1;
// source: Fekete 2002: 0.38 of the rain on land runs off; a turbine takes 0.9
const RUNOFF = 0.38, TURBINE = 0.9, WATER_KG_M3 = 1000;
// source: Miller, Gans & Kleidon 2011: 18 to 68 TW can be taken from Earth's winds over land
const WIND_WM2_AT_EARTH = 40e12 / 1.49e14, EARTH_FLUX_WM2 = 1361, WIND_LEAST_PA = 1e4;
// source: OURS, a twentieth of the land under collectors; 0.2 is a silicon panel's share (Green 2023, efficiency tables)
const COLLECTOR_LAND = 0.05, COLLECTOR = 0.2;
// source: Tester 2006, The Future of Geothermal Energy: a tenth of the heat becomes work
const HEAT_ENGINE = 0.1;
// source: OURS, a world is not warmed by more than 1.5 K by its people; dP/P = 4 dT/T (Stefan-Boltzmann), albedo 0.3
const WARMING_MOST_K = 1.5, ABSORBED = 0.7;
// source: NuDat 3: half-lives 0.7038 and 4.468 Gyr; 0.72 % of Earth's uranium at 4.567 Gyr; WNA: under 0.3 % is thrown away
const FISSILE_NOW = 0.0072, FISSILE_LEAST = 0.003, EARTH_GYR = 4.567, FISSILE_PER_GYR = Math.LN2 / 0.7038 - Math.LN2 / 4.468;
const FISSION_J_KG = 8.2e13;

// source: Hippke 2018 (arXiv 1804.04727): exhaust of 4.4 km/s for hydrogen; NERVA 8.3 km/s; Sutton & Biblarz: tanks and engines a tenth of a stage, 1.5 km/s lost to pull and 0.15 km/s to air on Earth
const EXHAUST_MS = { chemical: 4400, nuclear: 8300 } as const, STAGES = 4, STAGE_DRY = 0.1, PULL_LOSS_MS = 1500, AIR_LOSS_MS = 150, LEAST_PAYLOAD = 1e-4;
export function leaveDeltaVMs({ gravityMs2: g, radiusM, pressurePa }: Pick<WorldCauses, 'gravityMs2' | 'radiusM' | 'pressurePa'>): number {
  return Math.sqrt(g * radiusM) + PULL_LOSS_MS * Math.sqrt(g / 9.81) + AIR_LOSS_MS * (pressurePa / 101325) * (9.81 / g);
}
export function payloadShare(deltaVMs: number, exhaustMs: number): number {
  const stage = (exp(-deltaVMs / STAGES / exhaustMs) - STAGE_DRY) / (1 - STAGE_DRY);
  return stage > 0 ? stage * stage * stage * stage : 0;
}
// source: McDowell 2024: 1500 t lifted in 2023, of 6.2e20 J used that year (Energy Institute 2024); hydrogen and oxygen 13.4 MJ/kg
const LIFT_KG = 1.5e6, EARTH_PAYLOAD = payloadShare(Math.sqrt(9.81 * 6.371e6) + PULL_LOSS_MS + AIR_LOSS_MS, EXHAUST_MS.chemical), LIFT_SHARE_OF_POWER = LIFT_KG * 13.4e6 / EARTH_PAYLOAD / 6.2e20;
// source: O'Neill 1974: 5e8 kg for the first town in space; Glaser 1977: 5 GW for a power station there
const FIRST_TOWN_KG = 5e8, FIRST_STATION_W = 5e9;
// source: OURS, 1 kg of collector to a m2
export const COLLECTOR_KG_M2 = 1;
const SWARM_MOST = 0.9;
// source: Bond & Martin 1978, Daedalus: 0.12 c; Forward 1984: light pushes a sail to 0.5 c. OURS: 1e9 kg, a two-thousandth of the power for thirty years
const FUSION_C = 0.12, SAIL_C = 0.5, LEAST_C = 0.05, SHIP_SHARE = 0.0005, SHIP_YEARS = 30;
export const SHIP_KG = 1e9;
const fleetPowerW = (c: number) => 0.5 * SHIP_KG * (c * SPEED_OF_LIGHT_MS) ** 2 / (SHIP_SHARE * SHIP_YEARS * YEAR_S);
// source: Shkadov 1987: a mirror over a third of the star moves it
export const MOVES_STAR_SHARE = 0.3;

const headsIn = ({ from, heads, most, perYear }: HeadsPiece, years: Years) => most / (1 + (most / heads - 1) * exp(-perYear * (years - from)));
function livedIn(piece: HeadsPiece, years: Years): number {
  const { from, heads, most, perYear } = piece, a = most / heads - 1;
  return piece.livedBefore + most * (years - from) + most / perYear * (log(1 + a * exp(-perYear * (years - from))) - log(1 + a));
}
const FOREVER: Years = 1e10;
function whenLived(piece: HeadsPiece, lived: number): Years {
  if (livedIn(piece, piece.from) >= lived) return piece.from;
  let low = piece.from, high = piece.from + 1;
  while (livedIn(piece, high) < lived && high < FOREVER) high = piece.from + 2 * (high - piece.from);
  for (let n = 0; n < 64; n++) { const mid = 0.5 * (low + high); if (livedIn(piece, mid) < lived) low = mid; else high = mid; }
  return high;
}
function sourceW({ from, startW, mostW, stockJ }: PowerSource, years: Years): Watts {
  const t = years - from;
  if (t < 0 || !(mostW > 0)) return 0;
  if (stockJ === Infinity) return startW >= mostW ? mostW : mostW / (1 + (mostW / startW - 1) * exp(-POWER_PER_YEAR * t));
  // source: Hubbert 1956: what is dug follows the logistic of what is left; its rate begins at startW
  const k = FOSSIL_PER_YEAR, all = stockJ / YEAR_S, a = Math.max(1, all * k / startW - 2), fall = a * exp(-k * t);
  return all * k * fall / ((1 + fall) * (1 + fall));
}
const said = (x: number) => String(Number(x.toPrecision(3)));

export function developmentOf(peopleSeed: number, people: PeopleBaseRecord, causes: WorldCauses, options: DevelopmentOptions = {}): DevelopmentPlan {
  const { gravityMs2, radiusM, temperatureK, pressurePa, waterShare, rainMYr, oxygenFraction, starLuminosityW, orbitRadiusM } = causes;
  const gives = causes.gives ?? UNKNOWN, unknown = causes.gives ? [] : ['fuel laid down by life', 'uranium', 'heat from inside', 'relief', 'bodies of the system'];
  const brings = options.brings ?? new Set<DevelopmentStepId>(), mostKardashev = options.mostKardashev ?? 4;
  const area = 4 * Math.PI * radiusM * radiusM, land = area * clampUnit(1 - waterShare), sea = area - land, fluxWm2 = irradianceWm2(starLuminosityW, orbitRadiusM);
  const groundLightWm2 = fluxWm2 / 4 * GROUND_LIGHT, leafy = oxygenFraction >= LEAF_OXYGEN;
  const plantsWm2 = leafy ? Math.min(miamiWm2(temperatureK, rainMYr * 1000), LEAF_MOST * groundLightWm2) : 0;
  const lit = Math.min(1, LEAF_MOST * groundLightWm2 / EARTH_PLANTS_WM2), needPerHeadW = needOf(people.body.massKg), inWater = people.environment.medium === 'water';
  const fields = inWater ? 0 : land * clampUnit(causes.arableShare);
  const fedBySeaW = leafy ? sea * CATCH_WM2 * lit : 0;
  const underGlassW = !inWater && brings.has('electric') && waterShare > 0 ? land * COLLECTOR_LAND * groundLightWm2 * GLASS : 0;
  const feeds = ({ cleared, tonnesHa }: typeof FIELDS[keyof typeof FIELDS]) => (fields * cleared * plantsWm2 * tonnesHa * GRAIN_WM2_PER_T_HA / EARTH_PLANTS_WM2 * EATEN
    + fedBySeaW + underGlassW + (inWater ? gives.underwaterFoodW ?? 0 : 0)) / needPerHeadW;
  if (inWater) {
    if (gives.workableNativeMetalKg === undefined) unknown.push('native metal that can be worked cold');
    if (gives.underwaterPowerW === undefined) unknown.push('power available under water');
    if (gives.underwaterFoodW === undefined) unknown.push('food that can be cultivated under water');
  }

  const steps = {} as Record<DevelopmentStepId, DevelopmentStepRecord>;
  const has = (id: DevelopmentStepId) => steps[id].possible;
  const yes = (id: DevelopmentStepId, years: Years, reason: string, passedVia: string | null = null) => { steps[id] = { id, possible: true, firstReachedYears: brings.has(id) ? 0 : years, passedVia: brings.has(id) ? 'brought along' : passedVia, reason }; };
  const no = (id: DevelopmentStepId, reason: string) => { steps[id] = { id, possible: false, firstReachedYears: null, passedVia: null, reason }; };
  const why = (...tests: readonly (readonly [boolean, string])[]) => tests.find(([holds]) => !holds)?.[1];

  const noFire = why([!inWater, 'they live in water, where nothing burns'], [land > 0, 'there is no dry land to make a fire on'],
    [oxygenFraction >= FIRE_OXYGEN, `${said(oxygenFraction * 100)} % oxygen: a fire goes out under ${FIRE_OXYGEN * 100} %`], [plantsWm2 > 0, 'nothing grows that could burn']);
  if (noFire) no('fire', noFire); else yes('fire', 0, `plants burn in ${said(oxygenFraction * 100)} % oxygen`);

  const sources: PowerSource[] = [], pieces: HeadsPiece[] = [], growth = HUMAN_GENERATION_YEARS / Math.max(1, people.demography.generationYears);
  const foragingAreaM2 = (inWater ? 0 : land) + 0.1 * sea;
  const wildHeads = EARTH_FIRST_HEADS * foragingAreaM2 / (EARTH_AREA_M2 * EARTH_LAND_SHARE) * plantsWm2 / EARTH_PLANTS_WM2;
  const founderHeads = brings.size ? LANDING_HEADS : wildHeads;
  const handFoodCapacityHeads = feeds(FIELDS.hand);
  const farms = handFoodCapacityHeads > wildHeads && (!inWater || (gives.underwaterFoodW ?? 0) > 0);
  // source: Fuller et al. 2014, PNAS 111: domestication traits took centuries to millennia to become dominant.
  const cultivationYears = brings.size ? 0 : people.demography.generationYears * 20;
  if (farms) yes('farming', cultivationYears, `fields, seas and enclosed crops here can feed ${said(handFoodCapacityHeads)} heads`, fields > 0 || underGlassW > 0 ? null : 'from the sea');
  else no('farming', !leafy ? `${said(oxygenFraction * 100)} % oxygen is too little for leaves and for those who eat them` : 'cultivation does not feed more people than wild food');
  const wildFoodHeadsPerHa = foragingAreaM2 > 0 ? wildHeads / squareMetresToHectares(foragingAreaM2) : 0;
  pieces.push({ from: 0, heads: founderHeads, most: Math.max(founderHeads, brings.size ? handFoodCapacityHeads : wildHeads), perYear: FIELDS.hand.perYear * growth, livedBefore: 0 });
  const last = () => pieces[pieces.length - 1]!;
  const nobody = founderHeads < 2;
  const widen = (from: Years, by: typeof FIELDS[keyof typeof FIELDS]) => {
    const now = last(), heads = headsIn(now, from);
    pieces.push({ from, heads, most: Math.max(heads, feeds(by)), perYear: by.perYear * growth, livedBefore: livedIn(now, from) });
  };
  const opens = (id: PowerSource['id'], from: Years, mostW: Watts, startPerHeadW = NEW_START_PER_HEAD_W, stockJ = Infinity) => {
    if (mostW > 0) sources.push({ id, from, mostW, stockJ, startW: Math.min(mostW, Math.max(1e6, headsIn(last(), from) * startPerHeadW)) });
  };
  if (farms && cultivationYears > 0 && !nobody) widen(cultivationYears, FIELDS.hand);
  const citiesYears = nobody || !farms ? null : brings.size ? 0 : whenLived(last(), LIVED.cities);
  const sailsYears = nobody || sea <= 0 ? null : brings.size ? 0 : whenLived(last(), LIVED.sails);

  const bringsAtom = brings.has('atom');
  const stays = options.choosesToStay ?? (brings.size === 0 && draw(peopleSeed, 'people.stays.small') < 0.1 * (people.sacred.workShare + 1 - people.society.wealthInequality));
  const chosen = 'they know how and choose not to', ore = causes.oreRichness >= LEAST_ORE, wood = causes.woodShare >= LEAST_WOOD && plantsWm2 > 0;
  const { fossilFuelJ } = gives, fossil = typeof fossilFuelJ === 'number' && fossilFuelJ > 0;
  const fuelGap = typeof fossilFuelJ === 'number' ? null : `${fossilFuelJ.what} is not in yet`;
  if (fuelGap) unknown.push(fuelGap);

  // source: Vernon 1990, The Old Copper Complex: native copper can be hammered into tools without smelting.
  const coldMetal = (gives.workableNativeMetalKg ?? 0) > 0;
  const noMetal = why([!nobody, 'nobody can live here'], [ore || coldMetal || brings.has('metal'), `ore ${said(causes.oreRichness)}: too little lies near the ground`],
    [has('fire') || coldMetal || brings.has('metal'), 'without fire metal requires workable native metal'],
    [coldMetal || wood || fossil || brings.has('metal'), fuelGap ? `no wood for charcoal, and ${fuelGap}` : 'no wood for charcoal, and no coal']);
  if (noMetal) no('metal', noMetal);
  else if (coldMetal && !has('fire')) yes('metal', whenLived(last(), LIVED.metal),
    `${said(gives.workableNativeMetalKg!)} kg of workable native metal can be shaped cold`, 'by cold working');
  else yes('metal', whenLived(last(), wood ? LIVED.metal : LIVED.steam), wood ? 'ore and charcoal' : 'without wood ore waits until coal is made into coke', wood ? null : 'by coke');

  const noSteam = why([has('metal'), 'no metal for a boiler'], [!stays, chosen],
    [has('fire') || brings.has('steam'), 'no combustion for a boiler'], [fossil || wood, fuelGap ?? 'nothing to burn under a boiler']);
  if (noSteam) no('steam', noSteam);
  else {
    yes('steam', whenLived(last(), LIVED.steam), fossil ? `${said(fossilFuelJ)} J of fuel that old life laid down` : `wood alone: ${fuelGap ?? 'no recoverable coal or oil'}`, fossil ? null : 'by wood');
    const from = steps.steam.firstReachedYears!;
    if (fossil) { opens('fossilW', from, Infinity, FOSSIL_START_PER_HEAD_W, fossilFuelJ); widen(from, FIELDS.steam); }
  }

  const waterW = inWater ? gives.underwaterPowerW ?? 0 : land * rainMYr / YEAR_S * RUNOFF * WATER_KG_M3 * gravityMs2 * gives.reliefM * TURBINE;
  const windW = !inWater && pressurePa >= WIND_LEAST_PA ? land * WIND_WM2_AT_EARTH * fluxWm2 / EARTH_FLUX_WM2 : 0;
  const sunW = inWater ? 0 : land * COLLECTOR_LAND * groundLightWm2 * COLLECTOR;
  const groundHeatW = inWater ? 0 : land * gives.heatFlowWm2 * HEAT_ENGINE, turns = waterW + windW + groundHeatW;
  const noElectric = why([has('metal'), 'no metal to wind and to lead it'], [!stays, chosen], [has('steam') || turns > 0 || sunW > 1e9, 'nothing to drive it: no fuel, water, wind or light']);
  if (noElectric) no('electric', noElectric);
  else {
    const path = has('steam') ? null : inWater ? 'by water currents' : 'by water and wind';
    yes('electric', whenLived(last(), LIVED.electric), `water ${said(waterW)} W, wind ${said(windW)} W, sun ${said(sunW)} W, ground ${said(groundHeatW)} W to be had`, path);
    const from = steps.electric.firstReachedYears!;
    opens('waterW', from, waterW); opens('windW', from, windW); opens('sunW', from, sunW); opens('groundHeatW', from, groundHeatW);
    widen(from, FIELDS.electric);
  }

  const fissile = FISSILE_NOW * exp(-FISSILE_PER_GYR * (causes.systemAgeGyr - EARTH_GYR)), splits = gives.uraniumKg > 0 && fissile >= FISSILE_LEAST;
  const absorbedW = fluxWm2 * Math.PI * radiusM * radiusM * ABSORBED, heatMostW = 4 * WARMING_MOST_K / temperatureK * absorbedW;
  const noAtom = why([has('electric'), 'no electricity'], [!stays, chosen],
    [splits || waterShare > 0 || bringsAtom, gives.uraniumKg > 0 ? `at ${said(causes.systemAgeGyr)} Gyr ${said(fissile * 100)} % of the uranium still splits, and there is no water to take heavy hydrogen from` : 'no uranium, and no water to take heavy hydrogen from']);
  if (noAtom) no('atom', noAtom);
  else {
    yes('atom', bringsAtom ? 0 : splits ? whenLived(last(), LIVED.atom) : whenLived(last(), LIVED_FUSION), splits ? `${said(gives.uraniumKg)} kg of uranium, ${said(fissile * 100)} % of it splits` : 'uranium is missing or too old: heavy hydrogen from the sea, much later', splits ? null : 'by fusion');
    const from = steps.atom.firstReachedYears!;
    if (splits) opens('atomW', from, Infinity, FOSSIL_START_PER_HEAD_W, gives.uraniumKg * fissile * FISSION_J_KG);
    if (waterShare > 0 || bringsAtom) opens('atomW', bringsAtom ? 0 : whenLived(last(), LIVED_FUSION), heatMostW);
  }

  const deltaV = leaveDeltaVMs(causes), chemical = payloadShare(deltaV, EXHAUST_MS.chemical), nuclear = payloadShare(deltaV, EXHAUST_MS.nuclear), byAtom = chemical < LEAST_PAYLOAD;
  const noOrbit = why([has('electric'), 'no electricity to build and steer by'], [!stays, chosen],
    [!inWater || brings.has('orbit'), 'surface launch works for people living under water are not in yet'],
    [!byAtom || has('atom') && nuclear >= LEAST_PAYLOAD, `${said(deltaV / 1000)} km/s to leave: ${byAtom && has('atom') ? 'too much for any rocket they can build' : 'too much for burning fuel, and they have no atom'}`]);
  if (noOrbit) no('orbit', noOrbit);
  else {
    const arrives = byAtom ? nuclear : chemical, waits = Math.max(0, log(EARTH_PAYLOAD / arrives) / POWER_PER_YEAR);
    yes('orbit', Math.max(whenLived(last(), LIVED.orbit) + waits, byAtom ? steps.atom.firstReachedYears! : 0), `${said(deltaV / 1000)} km/s, ${said(arrives * 100)} % of a rocket arrives${waits > 1 ? `: ${said(waits)} years till they can feed one` : ''}`, byAtom ? 'by nuclear rockets' : null);
  }

  const half: Omit<DevelopmentPlan, 'steps' | 'citiesYears' | 'sailsYears' | 'fleetSpeedC' | 'nobody' | 'stopSummary'> = { peopleSeed, people, pieces, sources, needPerHeadW, heatMostW, starLuminosityW, unknown, leaveDeltaVMs: deltaV, wildFoodHeadsPerHa,
    handFoodCapacityHeads, woodMostW: wood && has('fire') ? land * clampUnit(causes.woodShare) * plantsWm2 * WOOD_FOR_GOOD : 0 };
  const noSystem = why([has('orbit'), 'they do not leave their world'], [gives.neighbours > 0, 'no moon, planet or belt is known to go to']);
  if (noSystem) no('system', noSystem);
  else {
    const from = steps.orbit.firstReachedYears!, liftedKgYear = Math.max(1, powerOn(half, from).totalPowerUsedW * YEAR_S * LIFT_SHARE_OF_POWER * (byAtom ? nuclear : chemical) / 13.4e6);
    yes('system', from + log(1 + FIRST_TOWN_KG * POWER_PER_YEAR / liftedKgYear) / POWER_PER_YEAR, `${gives.neighbours} bodies to mine, once ${said(FIRST_TOWN_KG)} kg are lifted`);
  }

  const shellM2 = 4 * Math.PI * orbitRadiusM * orbitRadiusM, collects = Math.min(SWARM_MOST, gives.feedstockKg / COLLECTOR_KG_M2 / shellM2, powerAtKardashevW(mostKardashev) / starLuminosityW), swarmMostW = collects * starLuminosityW;
  const whenW = (watts: Watts, from: Years) => from + Math.max(0, (log(swarmMostW / FIRST_STATION_W - 1) - log(swarmMostW / watts - 1)) / POWER_PER_YEAR);
  const noSwarm = why([has('system'), 'no works in space'], [swarmMostW > heatMostW, `${said(gives.feedstockKg)} kg of loose rock and ${said(starLuminosityW)} W of starlight give less than their world`]);
  if (has('system') && swarmMostW > FIRST_STATION_W) sources.push({ id: 'swarmW', from: steps.system.firstReachedYears!, startW: FIRST_STATION_W, mostW: swarmMostW, stockJ: Infinity });
  if (noSwarm) no('swarm', noSwarm);
  else yes('swarm', whenW(heatMostW, steps.system.firstReachedYears!), `mirrors for ${said(collects * 100)} % of the star's light from ${said(gives.feedstockKg)} kg`);

  const fastest = !has('swarm') ? 0 : has('atom') ? SAIL_C : 0, wants = LEAST_C + (Math.min(fastest, FUSION_C + (SAIL_C - FUSION_C) * collects) - LEAST_C) * draw(peopleSeed, 'people.fleet.speed');
  const affords = fastest > 0 ? Math.min(wants, Math.sqrt(swarmMostW / 2 / fleetPowerW(1))) : 0;
  const noStars = why([has('swarm'), 'one world has not the power to send a town to another star'], [has('atom'), 'no atom to brake by'], [affords >= LEAST_C, `${said(swarmMostW)} W: not enough for ships of ${LEAST_C} c`]);
  if (noStars) no('stars', noStars);
  else yes('stars', Math.max(steps.atom.firstReachedYears!, whenW(fleetPowerW(affords), steps.system.firstReachedYears!)), `${said(fleetPowerW(affords))} W let ships of ${said(SHIP_KG)} kg go at ${said(affords)} c`);

  const noBeyond = why([has('stars'), 'no way to other stars'], [collects > MOVES_STAR_SHARE, `mirrors for ${said(collects * 100)} % of the star: too few to move it`]);
  if (noBeyond) no('beyond', noBeyond);
  else yes('beyond', whenW(MOVES_STAR_SHARE * starLuminosityW, steps.system.firstReachedYears!), 'mirrors over a third of the star move it');

  const stop = DEVELOPMENT_STEPS.find(id => !steps[id].possible && id !== 'fire' || id === 'fire' && !steps.fire.possible && !brings.size);
  return { ...half, steps, citiesYears, sailsYears, nobody, fleetSpeedC: has('stars') ? affords : 0, stopSummary: nobody ? `nobody: ${steps.farming.reason}` : stop ? `no ${stop}: ${steps[stop].reason}` : 'nothing here holds them back' };
}

function powerOn(plan: Pick<DevelopmentPlan, 'pieces' | 'sources' | 'needPerHeadW' | 'woodMostW' | 'heatMostW'>, years: Years, headsShare: Ratio = 1): EnergyBudget & { readonly heads: number; readonly mostHeads: number } {
  const piece = plan.pieces.filter(p => p.from <= years).at(-1) ?? plan.pieces[0]!, heads = headsIn(piece, years) * headsShare;
  const w = { foodW: heads * plan.needPerHeadW / EATEN, woodW: Math.min(plan.woodMostW, heads * WOOD_PER_HEAD_W), fossilW: 0, waterW: 0, windW: 0, sunW: 0, groundHeatW: 0, atomW: 0, swarmW: 0 };
  for (const source of plan.sources) w[source.id] += sourceW(source, years) * (source.id === 'swarmW' ? 1 : headsShare);
  const grown = w.foodW + w.woodW, made = w.fossilW + w.waterW + w.windW + w.sunW + w.groundHeatW + w.atomW, fits = made > 0 ? Math.min(1, Math.max(0, plan.heatMostW - grown) / made) : 1;
  for (const id of ['fossilW', 'waterW', 'windW', 'sunW', 'groundHeatW', 'atomW'] as const) w[id] *= fits;
  const planetaryWasteHeatW = grown + made * fits, totalPowerUsedW = planetaryWasteHeatW + w.swarmW;
  // source: first law: what is used ends as heat, on the world and at the mirrors
  return { ...w, heads, mostHeads: piece.most, planetaryWasteHeatW, swarmWasteHeatW: w.swarmW, totalPowerUsedW, wasteHeatGivenOffW: totalPowerUsedW, kardashev: saganKardashevOfWatts(totalPowerUsedW) };
}
const NO_POWER: EnergyBudget = { foodW: 0, woodW: 0, fossilW: 0, waterW: 0, windW: 0, sunW: 0, groundHeatW: 0, atomW: 0, swarmW: 0, totalPowerUsedW: 0, planetaryWasteHeatW: 0, swarmWasteHeatW: 0, wasteHeatGivenOffW: 0, kardashev: 0 };

export function developmentAt(plan: DevelopmentPlan, elapsedYears: Years, fall: Fall | null = null, headsShare: Ratio = 1): DevelopmentState {
  const gone = fall !== null && elapsedYears >= fall.years, { nobody } = plan;
  if (elapsedYears < 0 || gone || nobody) return { elapsedYears, alive: false, populationHeads: 0, foodCapacityHeads: 0, highestActiveStep: 'none', active: new Set(), energy: NO_POWER, swarmCollectedShare: 0,
    reasons: [elapsedYears < 0 ? 'before their time' : gone ? `ended after ${said(fall.years)} years: ${fall.cause}` : plan.stopSummary] };
  const { heads, mostHeads, ...energy } = powerOn(plan, elapsedYears, headsShare), spent = plan.steps.steam.passedVia === null && plan.steps.steam.possible && energy.fossilW < 0.01 * energy.totalPowerUsedW;
  const active = new Set(DEVELOPMENT_STEPS.filter(id => { const at = plan.steps[id].firstReachedYears; return at !== null && at <= elapsedYears; }));
  const steamAt = plan.steps.steam.firstReachedYears ?? Infinity, past = spent && elapsedYears > steamAt + 100;
  if (past) active.delete('steam');
  const highest = DEVELOPMENT_STEPS.filter(id => active.has(id)).at(-1) ?? 'none';
  return { elapsedYears, alive: true, populationHeads: Math.round(heads), foodCapacityHeads: Math.round(Math.max(heads, mostHeads)), highestActiveStep: highest, active, energy, swarmCollectedShare: clampUnit(energy.swarmW / plan.starLuminosityW),
    reasons: [`${highest} after ${said(elapsedYears)} years: ${highest === 'none' ? plan.stopSummary : plan.steps[highest].reason}`, plan.stopSummary, ...past ? ['their coal and oil are spent'] : [], ...plan.unknown.length ? [`not known here: ${plan.unknown.join(', ')}`] : []] };
}

export interface Fall { readonly years: Years; readonly cause: string }
// source: Chapman & Morrison 1994, a killing impact in 100 Myr; Ellis & Schramm 1995, a supernova within 10 pc in some 300 Myr
export const USUAL_DANGERS = { impactsPerMyr: 0.01, supernovaePerGyr: 3 };
export interface Dangers { readonly impactsPerMyr: number; readonly supernovaePerGyr: number; readonly warRisk: Ratio }
// source: OURS, a people of the atom with the worst risk of war ends itself once in 20,000 years
const WAR_PER_YEAR = 1 / 20000;
// source: OURS, a people among many stars holds together so long on the average, and none for longer than a kind like ours lasts (Wood & Lonergan 2008: 0.2 to 1.5 million years)
const APART_YEARS = 300000;
export const LONGEST_LIFE: Years = 500000;
export function fallOf(plan: DevelopmentPlan, dangers: Dangers): Fall {
  const { atom, stars } = plan.steps, wait = (use: string, perYear: number) => perYear > 0 ? -log(1 - draw(plan.peopleSeed, use)) / perYear : Infinity;
  const war = atom.possible ? atom.firstReachedYears! + wait('people.end.war', dangers.warRisk * WAR_PER_YEAR) : Infinity;
  const ends: Fall[] = [
    { years: wait('people.end.impact', dangers.impactsPerMyr * 1e-6), cause: 'a great impact' },
    { years: wait('people.end.supernova', dangers.supernovaePerGyr * 1e-9), cause: 'a star burst nearby' },
    { years: war, cause: 'a war with the atom' },
  ].filter(({ years }) => !(stars.possible && years > stars.firstReachedYears!));
  if (stars.possible) ends.push({ years: stars.firstReachedYears! + wait('people.end.apart', 1 / APART_YEARS), cause: 'its stars drifted apart' });
  ends.push({ years: LONGEST_LIFE, cause: 'they are another kind by now' });
  const { years, cause } = ends.reduce((a, b) => b.years < a.years ? b : a);
  return { years: Math.round(years), cause };
}

