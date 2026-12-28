export type MindCategory = 'animal' | 'imagined' | 'people';
export type MindDiet = 'graze' | 'forage' | 'hunt' | 'craft';
export type MindMedium = 'ground' | 'air' | 'water';
export type MindActivity = 'travel' | 'feed' | 'rest' | 'shelter' | 'hunt' | 'mate' | 'trade' | 'quarrel';

export interface MindBodyPart {
  readonly massKg: number;
  readonly shoulderM: number;
  readonly newbornShare: number;
  readonly growthYears: number;
  readonly cruiseSpeedMps: number;
  readonly topSpeedMps: number;
  readonly pushMps2: number;
  readonly brakeMps2: number;
  readonly gripMps2: number;
  readonly enduranceS: number;
  readonly spacingM: number;
  readonly legPairs: number;
  readonly medium: MindMedium;
}

export interface MindNeedsPart {
  readonly diet: MindDiet;
  readonly preyIds: readonly string[];
  readonly foodShare: number;
  readonly waterShare: number;
  readonly restShare: number;
  readonly shelterShare: number;
  readonly warmthRangeK: readonly [minK: number, maxK: number];
  readonly trophicFactor: number;
}

export interface MindFearsPart {
  readonly predators: readonly string[];
  readonly fleeRadiusM: number;
  readonly slopeLimit: number;
  readonly avoidWater: boolean;
  readonly stormRainMmPerDay: number;
}

export interface MindSensesPart {
  readonly sightM: number;
  readonly smellM: number;
  readonly hearingM: number;
  readonly nightShare: number;
}

export interface MindBondsPart {
  readonly groupMin: number;
  readonly groupMax: number;
  readonly careYears: number;
  readonly maturityYears: number;
  readonly femaleShare: number;
  readonly territorial: boolean;
  readonly homeRadiusM: number;
}

export interface MindCyclePart {
  readonly windowsPerDay: number;
  readonly activeDayShare: readonly [startShare: number, endShare: number];
  readonly restMidday: boolean;
  readonly breedingYearShare: number;
  readonly safeYearShare: number;
  readonly maxAgeYears: number;
  readonly yearlyMortality: readonly number[];
}

export interface MindTradePart {
  readonly goods: readonly string[];
  readonly marketEveryDays: number;
  readonly marketDayShare: number;
  readonly workShare: number;
  readonly craft: string | null;
}

export interface MindRecord {
  readonly id: string;
  readonly baseId: string;
  readonly label: string;
  readonly category: MindCategory;
  readonly body: MindBodyPart;
  readonly needs: MindNeedsPart;
  readonly fears: MindFearsPart;
  readonly senses: MindSensesPart;
  readonly bonds: MindBondsPart;
  readonly cycle: MindCyclePart;
  readonly trade: MindTradePart;
}
