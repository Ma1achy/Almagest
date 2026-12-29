import { failed, succeeded, type Result } from '../../../../core/result';
import { moment, type Moment } from '../../../../universe/time/clock';
import type { Inventory } from '../../../../universe/elements';
import otherPeoplesRaw from '../../../life/alien/town-plans/records.json';
import settlementPeoplesRaw from '../../towns/settlements/records.json';
import type { DevelopmentPlan, DevelopmentStepId } from '../../settlements/development';
import type { WorldPeopleRecord } from '../../settlements/people/index';
import { evaluateCivilisationAt } from '../../settlements/people/evaluate';
import type { SpaceWorkFault } from '../faults';
import {
  STANDARD_GRAVITY_MS2,
  clampRange,
  clampRatio,
  momentAfterYears,
  wattsToKardashev,
  type CubicMetres,
  type Kelvin,
  type Kilograms,
  type Metres,
  type Newtons,
  type Pascals,
  type Ratio,
  type Watts,
  type Years,
} from '../units';

export type BodySymmetryPlan = 'two' | 'five' | 'radial';
export type JoinStyle = 'bolt' | 'weld' | 'spun' | 'grown';

export interface PeopleSenses {
  readonly sight: Ratio;
  readonly smell: Ratio;
  readonly sound: Ratio;
  readonly touch: Ratio;
  readonly bandNm: readonly [number, number];
}

export interface PeopleSmallFace {
  readonly id: string;
  readonly name: string;
  readonly seed: number;
  readonly homeBodyId?: string;
  readonly bodyHeightM: Metres;
  readonly bodyMassKg: Kilograms;
  readonly doorWidthM: Metres;
  readonly doorHeightM: Metres;
  readonly reachM: Metres;
  readonly gripBreadthM: Metres;
  readonly gripForceN: Newtons;
  readonly limbs: number;
  readonly symmetry: BodySymmetryPlan;
  readonly roomPerPersonM3: CubicMetres;
  readonly medium: 'air' | 'water';
  readonly solvent: string;
  readonly breathPressurePa: Pascals;
  readonly comfortTempRangeK: readonly [Kelvin, Kelvin];
  readonly homeGravityMs2: number;
  readonly fliesInAir: boolean;
  readonly radiationHardness: Ratio;
  readonly senses: PeopleSenses;
  readonly foundedMoment: Moment;
  readonly collapseMoment: Moment | undefined;
  readonly activeAtMoment: boolean;
  readonly population: number;
  readonly powerPerPersonW: Watts;
  readonly totalPowerW: Watts;
  readonly kardashev: number;
  readonly techLevel: Ratio;
  readonly spaceCapable: boolean;
  readonly joinStyle: JoinStyle;
  readonly maxLaunchPieceM: Metres;
  readonly elements: Inventory | undefined;
  readonly imagined: boolean;
}

interface RawPersonJson {
  readonly id?: string;
  readonly base?: string;
  readonly seed?: number;
  readonly body?: {
    readonly height?: number;
    readonly mass?: number;
    readonly door?: readonly number[];
    readonly reach?: number;
    readonly limbs?: number;
    readonly plan?: string;
    readonly room?: number;
  };
  readonly senses?: {
    readonly sight?: number;
    readonly smell?: number;
    readonly sound?: number;
    readonly touch?: number;
    readonly band?: readonly number[];
  };
  readonly stands?: {
    readonly T?: readonly number[];
    readonly medium?: string;
    readonly solvent?: string;
  };
  readonly craft?: {
    readonly iron?: number;
    readonly steel?: number;
    readonly glass?: number;
    readonly beyond?: number;
  };
  readonly carry?: readonly string[];
  readonly piece?: number;
  readonly power?: number;
  readonly lift?: boolean;
  readonly other?: {
    readonly level?: number;
  };
}

const basePeopleModules = import.meta.glob<RawPersonJson>(
  '../../made/records/{base,craft,instruments}/peoples/*.json',
  { eager: true, import: 'default' },
);

function parseSymmetry(plan: string | undefined): BodySymmetryPlan {
  if (plan === 'five') return 'five';
  if (plan === 'radial') return 'radial';
  return 'two';
}

// source: src/makers/life/alien/machines/tree.ts holdOf grip force 420 * (mass / 70)^(2/3) N
export function gripForceForMassN(massKg: Kilograms): Newtons {
  return 420 * Math.pow(Math.max(massKg, 1) / 70, 2 / 3);
}

function rawRecordToFace(fallbackId: string, raw: RawPersonJson): PeopleSmallFace {
  const id = raw.id ?? fallbackId;
  const heightM = raw.body?.height ?? 1.7;
  const massKg = raw.body?.mass ?? 65;
  const door = raw.body?.door ?? [0.8, 2.0];
  const medium: 'air' | 'water' = raw.stands?.medium === 'water' ? 'water' : 'air';
  const tempC = raw.stands?.T ?? [5, 28];
  const beyond = raw.craft?.beyond ?? 0;
  const steel = raw.craft?.steel ?? 0;
  const iron = raw.craft?.iron ?? 0;
  const otherLevel = raw.other?.level ?? (raw.lift ? 1.0 : steel > 0.3 ? 0.45 : iron > 0.1 ? 0.25 : 0.12);
  const powerPerHeadW = Math.max(80, raw.power ?? 900);
  const flies = (raw.carry ?? []).includes('wing');
  const techLevel = clampRatio(
    beyond > 1.2
      ? 0.78 + Math.min(0.2, (beyond - 1.2) * 0.18)
      : raw.lift
        ? 0.52 + Math.min(0.22, otherLevel * 0.12)
        : 0.12 + 0.28 * clampRatio(otherLevel),
  );
  const pop = techLevel >= 0.75 ? 1.4e10 : raw.lift ? 7.5e9 : 8e7;
  const totalPowerW = pop * powerPerHeadW;
  const joinStyle: JoinStyle =
    medium === 'water' || beyond > 1.3
      ? 'grown'
      : flies || id.includes('spinner')
        ? 'spun'
        : techLevel > 0.62
          ? 'weld'
          : 'bolt';
  const homeGravityMs2 =
    flies
      ? 0.32 * STANDARD_GRAVITY_MS2
      : massKg > 500
        ? 1.85 * STANDARD_GRAVITY_MS2
        : medium === 'water'
          ? 0.95 * STANDARD_GRAVITY_MS2
          : STANDARD_GRAVITY_MS2;
  const breathPa = medium === 'water' ? 220000 : flies ? 135000 : 101325;
  const sensesBand = raw.senses?.band ?? [390, 700];
  return {
    id,
    name: raw.base ?? id,
    seed: raw.seed ?? 101,
    bodyHeightM: heightM,
    bodyMassKg: massKg,
    doorWidthM: door[0] ?? 0.8,
    doorHeightM: door[1] ?? 2.0,
    reachM: raw.body?.reach ?? heightM * 1.1,
    gripBreadthM: clampRange(0.05 * Math.cbrt(massKg / 65), 0.03, 0.4),
    gripForceN: gripForceForMassN(massKg),
    limbs: raw.body?.limbs ?? 4,
    symmetry: parseSymmetry(raw.body?.plan),
    roomPerPersonM3: Math.max(4, raw.body?.room ?? 16),
    medium,
    solvent: raw.stands?.solvent ?? 'water',
    breathPressurePa: breathPa,
    comfortTempRangeK: [(tempC[0] ?? 5) + 273.15, (tempC[1] ?? 28) + 273.15],
    homeGravityMs2,
    fliesInAir: flies,
    radiationHardness: medium === 'water' ? 0.75 : beyond > 1 ? 0.65 : 0.35,
    senses: {
      sight: clampRatio(raw.senses?.sight ?? 0.8),
      smell: clampRatio(raw.senses?.smell ?? 0.05),
      sound: clampRatio(raw.senses?.sound ?? 0.12),
      touch: clampRatio(raw.senses?.touch ?? 0.05),
      bandNm: [sensesBand[0] ?? 390, sensesBand[1] ?? 700],
    },
    foundedMoment: momentAfterYears(moment(0n), -12000),
    collapseMoment: undefined,
    activeAtMoment: true,
    population: pop,
    powerPerPersonW: powerPerHeadW,
    totalPowerW,
    kardashev: wattsToKardashev(totalPowerW),
    techLevel,
    spaceCapable: techLevel >= 0.36 || Boolean(raw.lift),
    joinStyle,
    maxLaunchPieceM: clampRange(Math.cbrt(Math.max(10, raw.piece ?? 600)) * 0.55, 2.2, 24),
    elements: undefined,
    imagined: beyond > 1.5,
  };
}

function buildKnownPeoplesTable(): ReadonlyMap<string, PeopleSmallFace> {
  const table = new Map<string, PeopleSmallFace>();
  const settlementMap = settlementPeoplesRaw as Readonly<Record<string, RawPersonJson>>;
  for (const [key, rec] of Object.entries(settlementMap)) {
    table.set(key, rawRecordToFace(key, rec));
  }
  const otherMap = otherPeoplesRaw as Readonly<Record<string, RawPersonJson>>;
  for (const [key, rec] of Object.entries(otherMap)) {
    table.set(key, rawRecordToFace(key, rec));
  }
  for (const [path, rec] of Object.entries(basePeopleModules)) {
    const fileName = path.split('/').pop() ?? path;
    const key = rec.id ?? fileName.replace(/\.json$/, '');
    table.set(key, rawRecordToFace(key, rec));
  }
  return table;
}

const KNOWN_PEOPLES = buildKnownPeoplesTable();

export function listKnownBasePeoples(): readonly PeopleSmallFace[] {
  return [...KNOWN_PEOPLES.values()];
}

export function peopleSmallFaceFromBase(id: string): Result<PeopleSmallFace, SpaceWorkFault> {
  const found = KNOWN_PEOPLES.get(id);
  if (!found) return failed({ kind: 'unknown-base', id });
  return succeeded(found);
}

// source: OURS, craft from 0 to 1 by the last step reached and the way to the next: it opens stuffs and engines
const CRAFT_AT: Readonly<Record<DevelopmentStepId, Ratio>> = { fire: 0.02, farming: 0.05, metal: 0.16, steam: 0.24, electric: 0.3, atom: 0.36, orbit: 0.4, system: 0.58, swarm: 0.74, stars: 0.86, beyond: 0.95 };
export function craftAt({ steps }: DevelopmentPlan, years: Years): Ratio {
  const reached = Object.values(steps).flatMap(s => s.firstReachedYears === null ? [] : [{ at: s.firstReachedYears, craft: CRAFT_AT[s.id] }]).sort((a, b) => a.at - b.at || a.craft - b.craft);
  let now = 0;
  for (const [i, { at, craft }] of reached.entries()) {
    if (at > years) break;
    const next = reached[i + 1];
    now = Math.max(now, next && next.at > years ? craft + (Math.max(craft, next.craft) - craft) * (years - at) / (next.at - at) : craft);
  }
  return now;
}

const AIR_IN_WATER_PA = 200000, SMALL_ROOM_M = 2.4;
export function makersAt(record: WorldPeopleRecord, at: Moment, elements?: Inventory): PeopleSmallFace | null {
  const snapshot = evaluateCivilisationAt(record, at), { baseRecord: { id, body, senses, environment, movers, craft }, causes, plan, fall } = record;
  if (!snapshot.alive) return null;
  const { medium } = environment, techLevel = craftAt(plan, snapshot.elapsedYears), flies = movers.includes('wing');
  return {
    id, name: id, seed: record.peopleSeed, homeBodyId: record.bodyAddress,
    bodyHeightM: body.heightM, bodyMassKg: body.massKg, doorWidthM: body.doorWidthM, doorHeightM: body.doorHeightM, reachM: body.reachM, gripBreadthM: 0.05 * Math.cbrt(body.massKg / 65), gripForceN: gripForceForMassN(body.massKg),
    limbs: body.limbs, symmetry: body.symmetry === 'radial' ? 'radial' : 'two', roomPerPersonM3: Math.max(4, body.minRoomM2 * Math.max(SMALL_ROOM_M, body.heightM * 1.3)),
    medium, solvent: environment.solvent, breathPressurePa: medium === 'water' ? AIR_IN_WATER_PA : causes.pressurePa,
    comfortTempRangeK: [environment.tempRangeC[0] + 273.15, environment.tempRangeC[1] + 273.15], homeGravityMs2: causes.gravityMs2, fliesInAir: flies, radiationHardness: medium === 'water' ? 0.75 : 0.35, senses,
    foundedMoment: record.originMoment, collapseMoment: momentAfterYears(record.originMoment, fall.years), activeAtMoment: true, population: snapshot.populationCount, powerPerPersonW: snapshot.powerPerHeadW, totalPowerW: snapshot.totalPowerW, kardashev: snapshot.kardashev,
    techLevel, spaceCapable: snapshot.development.active.has('orbit'), joinStyle: medium === 'water' || craft.beyond > 1.3 ? 'grown' : flies ? 'spun' : techLevel > 0.52 ? 'weld' : 'bolt',
    maxLaunchPieceM: clampRange(2.8 + techLevel * 13.5, 2.4, 24), elements, imagined: false,
  };
}
