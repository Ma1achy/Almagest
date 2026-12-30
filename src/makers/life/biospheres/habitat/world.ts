import { draw } from '../../../../core/random/chain';
import { phase, rate, seconds, steps, YEAR_S, type Moment } from '../../../../universe/time/clock';
import { LEAF_OXYGEN, oxygenHistory } from '../../../../universe/systems/air/oxygen';
import { leafFor } from '../../../land/terrain/patterns/biomes';
import { sat, smooth } from '../../../land/terrain/noise';
import type { Dir3 } from './barriers';
import type { LandName } from '../../alien/vegetation/needs';
import type { LifeStage } from '../record';

export interface LifeChange {
  readonly kind: 'extinct' | 'introduce' | 'clear';
  readonly speciesId?: string;
  readonly dir?: Dir3;
  readonly radiusM?: number;
  readonly sinceMoment: Moment;
}

export interface LifeWorld {
  readonly worldSeed: number;
  readonly address: string;
  readonly radiusM: number;
  readonly gravityMS2: number;
  readonly pressurePa: number;
  readonly meanWarmthK: number;
  readonly liquidSea: boolean;
  readonly starTempK: number;
  readonly dayS: number;
  readonly yearS: number;
  readonly tidallyLocked: boolean;
  readonly ageGyr: number;
  readonly oxygenShare?: number;
  readonly oxygenAgeGyr?: number;
  readonly imagined: number;
  readonly imaginedLand?: LandName;
  readonly earthLike?: boolean;
  readonly changes?: readonly LifeChange[];
}

export interface EraTimeline {
  readonly genesisGyr: number;
  readonly reefGyr: number;
  readonly forestGyr: number;
  readonly complexGyr: number;
}

const YEAR_STEPS = steps(YEAR_S);
const BILLION_YEAR_STEPS = YEAR_STEPS * 1_000_000_000n;

const SPAN = YEAR_STEPS * 1000n;
export const spanStart = (date: Moment): Moment => date - (date % SPAN + SPAN) % SPAN;

export function worldAgeAt(baseAgeGyr: number, moment: Moment): number {
  const wholeGyr = Number(moment / BILLION_YEAR_STEPS), rest = moment - BigInt(wholeGyr) * BILLION_YEAR_STEPS;
  return Math.max(0, baseAgeGyr + wholeGyr + seconds(rest) / (YEAR_S * 1e9));
}

export function seasonAt(moment: Moment, yearS: number): { yearPhase: number; month: number } {
  const yearPhase = phase(moment, rate(Math.max(1, yearS)));
  return { yearPhase, month: Math.min(11, Math.floor(yearPhase * 12)) };
}

export function dayPhaseAt(moment: Moment, dayS: number, dir: Dir3, tidallyLocked: boolean): number {
  if (tidallyLocked) return smooth(-0.08, 0.18, dir[0]);
  const turn = (phase(moment, rate(Math.max(60, dayS))) + Math.atan2(dir[1], dir[0]) / (2 * Math.PI) + 1) % 1;
  return 0.5 + 0.5 * Math.sin(2 * Math.PI * turn);
}

type LifeClock = Pick<LifeWorld, 'worldSeed' | 'ageGyr' | 'oxygenShare' | 'oxygenAgeGyr' | 'liquidSea' | 'imagined' | 'pressurePa' | 'meanWarmthK'>;

function eraTimeline(world: Pick<LifeClock, 'worldSeed'>): EraTimeline {
  const u = (key: string) => draw(world.worldSeed, `life.era.${key}`);
  // source: Earth fossil milestones (~0.6 Gyr microbial, ~1.8 Gyr complex seas, ~3.8 Gyr land forests, ~4.1 Gyr complex webs)
  const pace = 0.78 + 0.44 * u('pace');
  const genesisGyr = (0.35 + 0.45 * u('genesis')) * pace;
  const reefGyr = genesisGyr + (1.0 + 0.8 * u('reef')) * pace;
  const forestGyr = reefGyr + (0.9 + 0.7 * u('forest')) * pace;
  const complexGyr = forestGyr + (0.35 + 0.45 * u('complex')) * pace;
  return { genesisGyr, reefGyr, forestGyr, complexGyr };
}

export function oxygenAtAge(world: Pick<LifeClock, 'worldSeed' | 'ageGyr' | 'oxygenShare' | 'oxygenAgeGyr' | 'liquidSea'>, ageGyr: number): number {
  if (world.oxygenShare !== undefined && Math.abs(ageGyr - (world.oxygenAgeGyr ?? world.ageGyr)) < 1e-4) return world.oxygenShare;
  return world.liquidSea ? oxygenHistory(world.worldSeed, ageGyr).o2 : 0;
}

export function lifeStageAt(world: LifeClock, ageGyr: number): { stage: LifeStage; timeline: EraTimeline; oxygenShare: number; why: string } {
  const timeline = eraTimeline(world), oxygenShare = oxygenAtAge(world, ageGyr), imagined = world.imagined > 0;
  const at = (stage: LifeStage, why: string) => ({ stage, timeline, oxygenShare, why });
  const breathes = (least: number) => imagined || !world.liquidSea || oxygenShare >= least;
  if (!world.liquidSea && !imagined) return at('lifeless', 'No liquid sea');
  if (!world.liquidSea && (world.pressurePa < 100 || world.meanWarmthK < 60 || world.meanWarmthK > 460)) return at('lifeless', 'Too thin, frozen or hot even for imagined life');
  if (ageGyr < timeline.genesisGyr) return at('lifeless', `${ageGyr.toFixed(2)} Gyr old, life begins at ${timeline.genesisGyr.toFixed(2)}`);
  if (ageGyr < timeline.reefGyr || !breathes(0.005)) return at('slime', `Microbial mats, oxygen ${(oxygenShare * 100).toFixed(1)} %`);
  if (ageGyr < timeline.forestGyr || !breathes(LEAF_OXYGEN)) return at('reef', `Life in the sea and on shores, oxygen ${(oxygenShare * 100).toFixed(1)} %`);
  if (ageGyr < timeline.complexGyr) return at('forest', `Forests spread over land at ${ageGyr.toFixed(2)} Gyr`);
  return at('complex', `Life of sea and land at ${ageGyr.toFixed(2)} Gyr`);
}

export function complexLifeAgeGyr(world: LifeClock, ageGyr: number): number | null {
  const now = lifeStageAt(world, ageGyr);
  if (now.stage !== 'complex') return null;
  const earliest = now.timeline.complexGyr;
  if (lifeStageAt(world, earliest).stage === 'complex') return earliest;
  let beforeYr = Math.floor(earliest * 1e9), afterYr = Math.ceil(ageGyr * 1e9);
  while (afterYr - beforeYr > 1) {
    const betweenYr = Math.floor((beforeYr + afterYr) / 2);
    if (lifeStageAt(world, betweenYr / 1e9).stage === 'complex') afterYr = betweenYr;
    else beforeYr = betweenYr;
  }
  return Math.min(ageGyr, afterYr / 1e9);
}

export function earthLikeness(world: LifeWorld): number {
  const pull = smooth(0.45, 0.1, Math.abs(world.gravityMS2 / 9.81 - 1)), star = smooth(1800, 600, Math.abs(world.starTempK - 5772));
  const air = smooth(1.6, 0.3, Math.abs(Math.log10(Math.max(100, world.pressurePa) / 101325))), warmth = smooth(28, 6, Math.abs(world.meanWarmthK - 288));
  return pull * star * air * warmth;
}

export function worldLeafColour(starTempK: number): readonly [number, number, number] {
  const f = leafFor(starTempK);
  // source: a green leaf's reflectance at red, green and blue (Jacquemoud & Baret 1990, PROSPECT, rounded)
  return [sat(0.11 * f[0]), sat(0.24 * f[1]), sat(0.07 * f[2])];
}
