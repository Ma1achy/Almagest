import { LEAST_STEP, STRIDE_GRIP, WALKER_KG } from '../../../core/physics/dynamics/stride';
import type { UnitInterval } from '../../../core/units';
export type MediumKind = 'air' | 'water' | 'any' | 'vacuum';

export interface BodyPart {
  readonly widthM: number;
  readonly heightM: number;
  readonly lengthM: number;
  readonly massKg: number;
  readonly turnRadiusM: number;
}

export interface LandGaitPart {
  readonly enabled: boolean;
  readonly speedMps: number;
  readonly gradeSlopeTan: number;
  readonly maxSlopeTan: number;
  readonly maxStepM: number;
  readonly minGrip: number;
  readonly leastStep?: UnitInterval;
  readonly baseEffort: number;
}

export interface WaterGaitPart {
  readonly canWade: boolean;
  readonly wadeDepthM: number;
  readonly wadeEffort: number;
  readonly canSwim: boolean;
  readonly swimMinDepthM: number;
  readonly swimMaxDepthM: number;
  readonly swimSpeedMps: number;
  readonly swimEffort: number;
}

export interface ClimbGaitPart {
  readonly enabled: boolean;
  readonly maxClimbM: number;
  readonly treeCoverMin: number;
  readonly buildingWall: boolean;
  readonly speedMps: number;
  readonly effort: number;
}

export interface AirGaitPart {
  readonly enabled: boolean;
  readonly minClearanceM: number;
  readonly maxAltitudeM: number;
  readonly minAirDensityKgM3: number;
  readonly speedMps: number;
  readonly climbEffortPerM: number;
  readonly effort: number;
}

export interface BurrowGaitPart {
  readonly enabled: boolean;
  readonly maxDepthM: number;
  readonly minLoose: number;
  readonly speedMps: number;
  readonly effort: number;
}

export interface InsideGaitPart {
  readonly useDoors: boolean;
  readonly canEnterBuildings: boolean;
  readonly indoorEffort: number;
}

export interface SpaceGaitPart {
  readonly enabled: boolean;
  readonly maxDeltaVMps: number;
  readonly pushMps2: number;
  readonly minBurnS: number;
  readonly dockPushMps2: number;
}

export interface BreathPart {
  readonly medium: MediumKind;
  readonly minPressurePa: number;
  readonly holdSecondsS: number;
}

export interface WarmthPart {
  readonly minKelvin: number;
  readonly comfortLowKelvin: number;
  readonly comfortHighKelvin: number;
  readonly maxKelvin: number;
  readonly coldCostPerK: number;
  readonly heatCostPerK: number;
}

export interface FearPart {
  readonly hazardWeight: number;
  readonly exposureWeight: number;
  readonly steepDropWeight: number;
  readonly maxFear: number;
}

export interface RoadPart {
  readonly discountAtFullUse: number;
  readonly wearWeight: number;
  readonly leavesWear: number;
}

export interface WayParts {
  readonly body: BodyPart;
  readonly land: LandGaitPart;
  readonly water: WaterGaitPart;
  readonly climb: ClimbGaitPart;
  readonly air: AirGaitPart;
  readonly burrow: BurrowGaitPart;
  readonly inside: InsideGaitPart;
  readonly space: SpaceGaitPart;
  readonly breath: BreathPart;
  readonly warmth: WarmthPart;
  readonly fear: FearPart;
  readonly roads: RoadPart;
}

export type WayPartName = keyof WayParts;

export interface FieldSpec {
  readonly unit: string;
  readonly range: readonly [min: number, max: number];
}

export interface WayBodyRecord {
  readonly id: string;
  readonly name: string;
  readonly parts: WayParts;
}

export const WAY_FIELD_SPECS: Readonly<Record<string, FieldSpec>> = {
  'body.widthM': { unit: 'm', range: [0.001, 500] },
  'body.heightM': { unit: 'm', range: [0.001, 500] },
  'body.lengthM': { unit: 'm', range: [0.002, 1000] },
  'body.massKg': { unit: 'kg', range: [1e-6, 1e9] },
  'body.turnRadiusM': { unit: 'm', range: [0.001, 5000] },
  'land.speedMps': { unit: 'm/s', range: [0.01, 80] },
  'land.gradeSlopeTan': { unit: 'ratio', range: [0.005, 2] },
  'land.maxSlopeTan': { unit: 'ratio', range: [0.01, 5] },
  'land.maxStepM': { unit: 'm', range: [0, 10] },
  'land.minGrip': { unit: 'ratio', range: [0, 1] },
  'land.leastStep': { unit: 'ratio', range: [0.1, 1] },
  'land.baseEffort': { unit: 'ratio', range: [0.05, 20] },
  'water.wadeDepthM': { unit: 'm', range: [0, 20] },
  'water.wadeEffort': { unit: 'ratio', range: [1, 20] },
  'water.swimMinDepthM': { unit: 'm', range: [0, 500] },
  'water.swimMaxDepthM': { unit: 'm', range: [0, 20000] },
  'water.swimSpeedMps': { unit: 'm/s', range: [0.01, 40] },
  'water.swimEffort': { unit: 'ratio', range: [0.1, 20] },
  'climb.maxClimbM': { unit: 'm', range: [0, 200] },
  'climb.treeCoverMin': { unit: 'ratio', range: [0, 1] },
  'climb.speedMps': { unit: 'm/s', range: [0.005, 20] },
  'climb.effort': { unit: 'ratio', range: [0.2, 30] },
  'air.minClearanceM': { unit: 'm', range: [0, 5000] },
  'air.maxAltitudeM': { unit: 'm', range: [0.1, 200000] },
  'air.minAirDensityKgM3': { unit: 'kg/m3', range: [0, 50] },
  'air.speedMps': { unit: 'm/s', range: [0.1, 500] },
  'air.climbEffortPerM': { unit: 's/m', range: [0, 5] },
  'air.effort': { unit: 'ratio', range: [0.1, 20] },
  'burrow.maxDepthM': { unit: 'm', range: [0, 200] },
  'burrow.minLoose': { unit: 'ratio', range: [0, 1] },
  'burrow.speedMps': { unit: 'm/s', range: [0.002, 5] },
  'burrow.effort': { unit: 'ratio', range: [0.2, 40] },
  'inside.indoorEffort': { unit: 'ratio', range: [0.2, 10] },
  'space.maxDeltaVMps': { unit: 'm/s', range: [0, 1e7] },
  'space.pushMps2': { unit: 'm/s2', range: [0.001, 500] },
  'space.minBurnS': { unit: 's', range: [0.1, 3600] },
  'space.dockPushMps2': { unit: 'm/s2', range: [0.001, 50] },
  'breath.minPressurePa': { unit: 'Pa', range: [0, 1e7] },
  'breath.holdSecondsS': { unit: 's', range: [0, 86400] },
  'warmth.minKelvin': { unit: 'K', range: [0, 2000] },
  'warmth.comfortLowKelvin': { unit: 'K', range: [0, 2000] },
  'warmth.comfortHighKelvin': { unit: 'K', range: [0, 2500] },
  'warmth.maxKelvin': { unit: 'K', range: [1, 3000] },
  'warmth.coldCostPerK': { unit: 'ratio/K', range: [0, 2] },
  'warmth.heatCostPerK': { unit: 'ratio/K', range: [0, 2] },
  'fear.hazardWeight': { unit: 'ratio', range: [0, 50] },
  'fear.exposureWeight': { unit: 'ratio', range: [0, 20] },
  'fear.steepDropWeight': { unit: 'ratio', range: [0, 20] },
  'fear.maxFear': { unit: 'ratio', range: [0.05, 1] },
  'roads.discountAtFullUse': { unit: 'ratio', range: [0.05, 1] },
  'roads.wearWeight': { unit: 'ratio', range: [0, 5] },
  'roads.leavesWear': { unit: 'trips', range: [0, 20] },
};

const NO_SPACE: SpaceGaitPart = {
  enabled: false,
  maxDeltaVMps: 0,
  pushMps2: 1,
  minBurnS: 1,
  dockPushMps2: 0.2,
};

// source: PRIOR: limits of walkers and carts as in src/makers/life/alien/town-plans/people.ts MOVERS; the boat, draught 0.3 m and 0.2 m under it.
export const WAY_BASE_LIST = [
  {
    id: 'walker',
    name: 'Biped walker',
    parts: {
      body: { widthM: 0.65, heightM: 1.75, lengthM: 0.55, massKg: WALKER_KG, turnRadiusM: 0.5 },
      land: { enabled: true, speedMps: 1.4, gradeSlopeTan: 0.12, maxSlopeTan: 0.6, maxStepM: 0.45, minGrip: STRIDE_GRIP, leastStep: LEAST_STEP, baseEffort: 1 },
      water: { canWade: true, wadeDepthM: 0.95, wadeEffort: 2.6, canSwim: true, swimMinDepthM: 0.8, swimMaxDepthM: 8, swimSpeedMps: 0.85, swimEffort: 3.4 },
      climb: { enabled: true, maxClimbM: 3.2, treeCoverMin: 0.45, buildingWall: false, speedMps: 0.45, effort: 4.2 },
      air: { enabled: false, minClearanceM: 2, maxAltitudeM: 100, minAirDensityKgM3: 0.4, speedMps: 5, climbEffortPerM: 0.2, effort: 2 },
      burrow: { enabled: false, maxDepthM: 0, minLoose: 0.5, speedMps: 0.1, effort: 8 },
      inside: { useDoors: true, canEnterBuildings: true, indoorEffort: 0.9 },
      space: NO_SPACE,
      breath: { medium: 'air', minPressurePa: 35000, holdSecondsS: 75 },
      warmth: { minKelvin: 235, comfortLowKelvin: 278, comfortHighKelvin: 303, maxKelvin: 328, coldCostPerK: 0.04, heatCostPerK: 0.06 },
      fear: { hazardWeight: 4, exposureWeight: 0.4, steepDropWeight: 2.2, maxFear: 0.92 },
      roads: { discountAtFullUse: 0.38, wearWeight: 0.6, leavesWear: 1 },
    },
  },
  {
    id: 'ant',
    name: 'Foraging ant',
    parts: {
      body: { widthM: 0.004, heightM: 0.004, lengthM: 0.009, massKg: 5e-6, turnRadiusM: 0.005 },
      land: { enabled: true, speedMps: 0.08, gradeSlopeTan: 0.6, maxSlopeTan: 2.4, maxStepM: 0.03, minGrip: 0.12, baseEffort: 1 },
      water: { canWade: false, wadeDepthM: 0, wadeEffort: 10, canSwim: false, swimMinDepthM: 0, swimMaxDepthM: 0, swimSpeedMps: 0.01, swimEffort: 12 },
      climb: { enabled: true, maxClimbM: 35, treeCoverMin: 0.15, buildingWall: true, speedMps: 0.06, effort: 1.35 },
      air: { enabled: false, minClearanceM: 0.1, maxAltitudeM: 10, minAirDensityKgM3: 0.3, speedMps: 0.5, climbEffortPerM: 0.2, effort: 2 },
      burrow: { enabled: true, maxDepthM: 3.5, minLoose: 0.35, speedMps: 0.03, effort: 1.8 },
      inside: { useDoors: true, canEnterBuildings: true, indoorEffort: 0.95 },
      space: NO_SPACE,
      breath: { medium: 'air', minPressurePa: 15000, holdSecondsS: 180 },
      warmth: { minKelvin: 268, comfortLowKelvin: 286, comfortHighKelvin: 309, maxKelvin: 323, coldCostPerK: 0.07, heatCostPerK: 0.08 },
      fear: { hazardWeight: 6, exposureWeight: 0.9, steepDropWeight: 0.2, maxFear: 0.88 },
      roads: { discountAtFullUse: 0.22, wearWeight: 1.35, leavesWear: 0.25 },
    },
  },
  {
    id: 'grazer',
    name: 'Herd grazer',
    parts: {
      body: { widthM: 0.95, heightM: 1.5, lengthM: 2.2, massKg: 280, turnRadiusM: 1.8 },
      land: { enabled: true, speedMps: 2.1, gradeSlopeTan: 0.1, maxSlopeTan: 0.45, maxStepM: 0.55, minGrip: 0.22, baseEffort: 1 },
      water: { canWade: true, wadeDepthM: 1.1, wadeEffort: 2.3, canSwim: true, swimMinDepthM: 1.0, swimMaxDepthM: 5, swimSpeedMps: 0.9, swimEffort: 4.0 },
      climb: { enabled: false, maxClimbM: 0, treeCoverMin: 1, buildingWall: false, speedMps: 0.2, effort: 8 },
      air: { enabled: false, minClearanceM: 2, maxAltitudeM: 50, minAirDensityKgM3: 0.5, speedMps: 5, climbEffortPerM: 0.3, effort: 3 },
      burrow: { enabled: false, maxDepthM: 0, minLoose: 0.5, speedMps: 0.1, effort: 10 },
      inside: { useDoors: false, canEnterBuildings: false, indoorEffort: 3 },
      space: NO_SPACE,
      breath: { medium: 'air', minPressurePa: 30000, holdSecondsS: 90 },
      warmth: { minKelvin: 230, comfortLowKelvin: 268, comfortHighKelvin: 298, maxKelvin: 320, coldCostPerK: 0.03, heatCostPerK: 0.06 },
      fear: { hazardWeight: 7.5, exposureWeight: 0.5, steepDropWeight: 3.5, maxFear: 0.8 },
      roads: { discountAtFullUse: 0.48, wearWeight: 0.75, leavesWear: 1.4 },
    },
  },
  {
    id: 'swimmer',
    name: 'Pelagic swimmer',
    parts: {
      body: { widthM: 0.45, heightM: 0.5, lengthM: 1.8, massKg: 65, turnRadiusM: 1.4 },
      land: { enabled: false, speedMps: 0.05, gradeSlopeTan: 0.05, maxSlopeTan: 0.1, maxStepM: 0, minGrip: 0.5, baseEffort: 15 },
      water: { canWade: false, wadeDepthM: 0, wadeEffort: 10, canSwim: true, swimMinDepthM: 1.2, swimMaxDepthM: 1200, swimSpeedMps: 2.8, swimEffort: 1 },
      climb: { enabled: false, maxClimbM: 0, treeCoverMin: 1, buildingWall: false, speedMps: 0.1, effort: 10 },
      air: { enabled: false, minClearanceM: 2, maxAltitudeM: 50, minAirDensityKgM3: 0.5, speedMps: 5, climbEffortPerM: 0.2, effort: 3 },
      burrow: { enabled: false, maxDepthM: 0, minLoose: 0.5, speedMps: 0.1, effort: 10 },
      inside: { useDoors: false, canEnterBuildings: false, indoorEffort: 4 },
      space: NO_SPACE,
      breath: { medium: 'water', minPressurePa: 1000, holdSecondsS: 12 },
      warmth: { minKelvin: 270, comfortLowKelvin: 276, comfortHighKelvin: 301, maxKelvin: 315, coldCostPerK: 0.04, heatCostPerK: 0.07 },
      fear: { hazardWeight: 5, exposureWeight: 0.3, steepDropWeight: 0, maxFear: 0.85 },
      roads: { discountAtFullUse: 0.85, wearWeight: 0.15, leavesWear: 0.05 },
    },
  },
  {
    id: 'flier',
    name: 'Soaring flier',
    parts: {
      body: { widthM: 1.6, heightM: 0.4, lengthM: 0.9, massKg: 4.5, turnRadiusM: 4.0 },
      land: { enabled: true, speedMps: 0.6, gradeSlopeTan: 0.15, maxSlopeTan: 0.5, maxStepM: 0.25, minGrip: 0.2, baseEffort: 2.2 },
      water: { canWade: true, wadeDepthM: 0.2, wadeEffort: 3.0, canSwim: false, swimMinDepthM: 0, swimMaxDepthM: 0, swimSpeedMps: 0.2, swimEffort: 10 },
      climb: { enabled: true, maxClimbM: 25, treeCoverMin: 0.25, buildingWall: false, speedMps: 0.8, effort: 1.8 },
      air: { enabled: true, minClearanceM: 3, maxAltitudeM: 3500, minAirDensityKgM3: 0.38, speedMps: 11, climbEffortPerM: 0.14, effort: 1.1 },
      burrow: { enabled: false, maxDepthM: 0, minLoose: 0.5, speedMps: 0.1, effort: 10 },
      inside: { useDoors: false, canEnterBuildings: false, indoorEffort: 4 },
      space: NO_SPACE,
      breath: { medium: 'air', minPressurePa: 22000, holdSecondsS: 45 },
      warmth: { minKelvin: 240, comfortLowKelvin: 272, comfortHighKelvin: 304, maxKelvin: 320, coldCostPerK: 0.03, heatCostPerK: 0.05 },
      fear: { hazardWeight: 4.5, exposureWeight: 0.1, steepDropWeight: 0, maxFear: 0.9 },
      roads: { discountAtFullUse: 0.9, wearWeight: 0.1, leavesWear: 0 },
    },
  },
  {
    id: 'burrower',
    name: 'Subterranean burrower',
    parts: {
      body: { widthM: 0.18, heightM: 0.16, lengthM: 0.35, massKg: 1.8, turnRadiusM: 0.25 },
      land: { enabled: true, speedMps: 0.75, gradeSlopeTan: 0.18, maxSlopeTan: 0.7, maxStepM: 0.2, minGrip: 0.15, baseEffort: 1.6 },
      water: { canWade: true, wadeDepthM: 0.12, wadeEffort: 3.5, canSwim: false, swimMinDepthM: 0, swimMaxDepthM: 0, swimSpeedMps: 0.2, swimEffort: 9 },
      climb: { enabled: false, maxClimbM: 0, treeCoverMin: 1, buildingWall: false, speedMps: 0.1, effort: 10 },
      air: { enabled: false, minClearanceM: 2, maxAltitudeM: 20, minAirDensityKgM3: 0.5, speedMps: 2, climbEffortPerM: 0.3, effort: 4 },
      burrow: { enabled: true, maxDepthM: 8, minLoose: 0.3, speedMps: 0.35, effort: 1.15 },
      inside: { useDoors: false, canEnterBuildings: false, indoorEffort: 3 },
      space: NO_SPACE,
      breath: { medium: 'air', minPressurePa: 10000, holdSecondsS: 240 },
      warmth: { minKelvin: 250, comfortLowKelvin: 276, comfortHighKelvin: 302, maxKelvin: 325, coldCostPerK: 0.04, heatCostPerK: 0.06 },
      fear: { hazardWeight: 6, exposureWeight: 3.2, steepDropWeight: 1.5, maxFear: 0.85 },
      roads: { discountAtFullUse: 0.45, wearWeight: 0.8, leavesWear: 0.8 },
    },
  },
  {
    id: 'wheeled',
    name: 'Wheeled carrier',
    parts: {
      body: { widthM: 2.4, heightM: 2.2, lengthM: 4.8, massKg: 1800, turnRadiusM: 7.5 },
      land: { enabled: true, speedMps: 11, gradeSlopeTan: 0.06, maxSlopeTan: 0.17, maxStepM: 0.18, minGrip: 0.32, baseEffort: 1 },
      water: { canWade: true, wadeDepthM: 0.45, wadeEffort: 4.0, canSwim: false, swimMinDepthM: 0, swimMaxDepthM: 0, swimSpeedMps: 0.5, swimEffort: 20 },
      climb: { enabled: false, maxClimbM: 0, treeCoverMin: 1, buildingWall: false, speedMps: 0.1, effort: 20 },
      air: { enabled: false, minClearanceM: 5, maxAltitudeM: 50, minAirDensityKgM3: 0.5, speedMps: 10, climbEffortPerM: 0.5, effort: 5 },
      burrow: { enabled: false, maxDepthM: 0, minLoose: 0.5, speedMps: 0.1, effort: 20 },
      inside: { useDoors: true, canEnterBuildings: true, indoorEffort: 1.4 },
      space: NO_SPACE,
      breath: { medium: 'any', minPressurePa: 0, holdSecondsS: 86400 },
      warmth: { minKelvin: 140, comfortLowKelvin: 210, comfortHighKelvin: 360, maxKelvin: 420, coldCostPerK: 0.008, heatCostPerK: 0.01 },
      fear: { hazardWeight: 3, exposureWeight: 0, steepDropWeight: 4, maxFear: 0.95 },
      roads: { discountAtFullUse: 0.2, wearWeight: 1.2, leavesWear: 3.5 },
    },
  },
  {
    id: 'ship',
    name: 'Interplanetary craft',
    parts: {
      body: { widthM: 18, heightM: 14, lengthM: 42, massKg: 120000, turnRadiusM: 120 },
      land: { enabled: false, speedMps: 2, gradeSlopeTan: 0.04, maxSlopeTan: 0.12, maxStepM: 0.4, minGrip: 0.25, baseEffort: 4 },
      water: { canWade: false, wadeDepthM: 0, wadeEffort: 10, canSwim: false, swimMinDepthM: 0, swimMaxDepthM: 0, swimSpeedMps: 1, swimEffort: 10 },
      climb: { enabled: false, maxClimbM: 0, treeCoverMin: 1, buildingWall: false, speedMps: 0.1, effort: 20 },
      air: { enabled: true, minClearanceM: 25, maxAltitudeM: 120000, minAirDensityKgM3: 0, speedMps: 180, climbEffortPerM: 0.02, effort: 1 },
      burrow: { enabled: false, maxDepthM: 0, minLoose: 0.5, speedMps: 0.1, effort: 20 },
      inside: { useDoors: false, canEnterBuildings: false, indoorEffort: 10 },
      space: { enabled: true, maxDeltaVMps: 45000, pushMps2: 12, minBurnS: 20, dockPushMps2: 0.4 },
      breath: { medium: 'any', minPressurePa: 0, holdSecondsS: 86400 },
      warmth: { minKelvin: 20, comfortLowKelvin: 80, comfortHighKelvin: 550, maxKelvin: 900, coldCostPerK: 0.002, heatCostPerK: 0.004 },
      fear: { hazardWeight: 4, exposureWeight: 0, steepDropWeight: 1, maxFear: 0.96 },
      roads: { discountAtFullUse: 0.7, wearWeight: 0.3, leavesWear: 0 },
    },
  },
  {
    id: 'boat',
    name: 'Rowed boat',
    parts: {
      body: { widthM: 1.6, heightM: 1.2, lengthM: 6, massKg: 450, turnRadiusM: 6 },
      land: { enabled: false, speedMps: 0.2, gradeSlopeTan: 0.03, maxSlopeTan: 0.08, maxStepM: 0, minGrip: 0.3, baseEffort: 10 },
      water: { canWade: false, wadeDepthM: 0, wadeEffort: 10, canSwim: true, swimMinDepthM: 0.5, swimMaxDepthM: 0.05, swimSpeedMps: 1.6, swimEffort: 1 },
      climb: { enabled: false, maxClimbM: 0, treeCoverMin: 1, buildingWall: false, speedMps: 0.1, effort: 20 },
      air: { enabled: false, minClearanceM: 5, maxAltitudeM: 50, minAirDensityKgM3: 0.5, speedMps: 10, climbEffortPerM: 0.5, effort: 5 },
      burrow: { enabled: false, maxDepthM: 0, minLoose: 0.5, speedMps: 0.1, effort: 20 },
      inside: { useDoors: false, canEnterBuildings: false, indoorEffort: 10 },
      space: NO_SPACE,
      breath: { medium: 'air', minPressurePa: 35000, holdSecondsS: 75 },
      warmth: { minKelvin: 260, comfortLowKelvin: 275, comfortHighKelvin: 305, maxKelvin: 328, coldCostPerK: 0.04, heatCostPerK: 0.06 },
      fear: { hazardWeight: 4, exposureWeight: 0, steepDropWeight: 0, maxFear: 0.9 },
      roads: { discountAtFullUse: 0.95, wearWeight: 0.05, leavesWear: 0 },
    },
  },
] as const satisfies readonly WayBodyRecord[];

export type WayBaseId = (typeof WAY_BASE_LIST)[number]['id'];
export const wayBase = (id: WayBaseId): WayBodyRecord => WAY_BASE_LIST.find(b => b.id === id)!;
