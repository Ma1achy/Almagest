import type { Moment } from '../../../../universe/time/clock';
import type { MindRosterOptions } from '../bases';
import type { ClosedDayPiece } from '../day/plan';
import type { GroupWindowPlan } from '../day/window';
import type { ClimateReading, PlaceFaces } from '../faces';
import { makeBeingId, type BeingId } from '../day/lives';
import type { FlatM, Vec3M } from '../math';
import type { ScheduledMeeting } from '../day/meetings';
import type { MindActivity, MindRecord } from '../record';
import type { MindChangeStore } from './store';
import type { SpeciesPopulation } from '../yield';
import type { DeathCause } from '../day/year-book';

interface RegionPlace extends MindRosterOptions {
  readonly universeSeed: number;
  readonly regionAddress: string;
  readonly faces: PlaceFaces;
  readonly store?: MindChangeStore;
}

export type MindRegionOptions = RegionPlace & (
  | { readonly populations: readonly SpeciesPopulation[]; readonly records?: never }
  | { readonly records?: readonly MindRecord[]; readonly populations?: never }
);

export type MindRegionFault = { kind: 'year-too-short'; days: number };

export interface ActivityCounts {
  travel: number;
  feed: number;
  rest: number;
  shelter: number;
  hunt: number;
  mate: number;
  trade: number;
  quarrel: number;
}

export interface GroupFarSummary {
  readonly speciesId: string;
  readonly label: string;
  readonly groupIndex: number;
  readonly centerM: Vec3M;
  readonly radiusM: number;
  readonly livingCount: number;
  readonly dominantActivity: MindActivity;
  readonly doing: Readonly<ActivityCounts>;
  readonly reason: string;
}

export interface SpeciesFarSummary {
  readonly speciesId: string;
  readonly label: string;
  readonly category: MindRecord['category'];
  readonly livingCount: number;
  readonly capacityCount: number;
  readonly doing: Readonly<ActivityCounts>;
}

export interface RegionFarSummary {
  readonly regionAddress: string;
  readonly time: Moment;
  readonly year: bigint;
  readonly dayOfYear: number;
  readonly dayShare: number;
  readonly climate: ClimateReading;
  readonly totalLiving: number;
  readonly doing: Readonly<ActivityCounts>;
  readonly bySpecies: readonly SpeciesFarSummary[];
  readonly groups: readonly GroupFarSummary[];
  readonly activeMeetings: readonly ScheduledMeeting[];
}

export interface BeingMeetingState {
  readonly meetingId: string;
  readonly kind: ScheduledMeeting['kind'];
  readonly role: string;
  readonly partnerKey: string;
  readonly outcome: ScheduledMeeting['outcome'];
  readonly decisionAt: Moment;
  readonly decisionPlaceM: Vec3M;
}

export type PlannedPlace = Pick<BeingSnapshot, 'id' | 'shoulderHeightM'> & { readonly placeM: FlatM };

export interface BeingSnapshot {
  readonly id: BeingId;
  readonly record: MindRecord;
  readonly female: boolean;
  readonly ageYears: number;
  readonly shoulderHeightM: number;
  readonly massKg: number;
  readonly positionM: Vec3M;
  readonly velocityMps: Vec3M;
  readonly accelerationMps2: Vec3M;
  readonly headingRad: number;
  readonly activity: MindActivity;
  readonly reason: string;
  readonly pieceStart: Moment;
  readonly pieceEnd: Moment;
  readonly meeting: BeingMeetingState | null;
}

export interface GroupSnapshot {
  readonly record: MindRecord;
  readonly groupIndex: number;
  readonly windowPlan: GroupWindowPlan;
  readonly members: readonly BeingSnapshot[];
}

export interface BeingLifeHistory {
  readonly id: BeingId;
  readonly record: MindRecord;
  readonly female: boolean;
  readonly bornAt: Moment;
  readonly mother: BeingId | null;
  readonly diedAt: Moment;
  readonly deathCause: DeathCause;
  readonly deathPlaceM: Vec3M;
  readonly hunterId: BeingId | null;
  readonly meetings: readonly {
    readonly id: string;
    readonly kind: ScheduledMeeting['kind'];
    readonly role: string;
    readonly partner: BeingId;
    readonly outcome: ScheduledMeeting['outcome'];
    readonly start: Moment;
    readonly decisionAt: Moment;
    readonly placeM: Vec3M;
  }[];
}

export interface GroupDayLine {
  readonly speciesId: string;
  readonly label: string;
  readonly groupIndex: number;
  readonly dayStart: Moment;
  readonly dayEnd: Moment;
  readonly pointsM: readonly Vec3M[];
  readonly pieces: readonly ClosedDayPiece[];
  readonly meetings: readonly ScheduledMeeting[];
}

export interface MindWorkCounters {
  yearBookDraws: number;
  windowPlansBuilt: number;
  companySteps: number;
  meetingSteps: number;
}

export function emptyActivityCounts(): ActivityCounts {
  return { travel: 0, feed: 0, rest: 0, shelter: 0, hunt: 0, mate: 0, trade: 0, quarrel: 0 };
}

export function dominantActivityOf(counts: Readonly<ActivityCounts>, fallback: MindActivity): MindActivity {
  const order: readonly MindActivity[] = ['hunt', 'trade', 'quarrel', 'mate', 'shelter', 'travel', 'feed', 'rest'];
  let best = fallback;
  let bestVal = -1;
  for (const act of order) {
    if (counts[act] > bestVal) {
      bestVal = counts[act];
      best = act;
    }
  }
  return bestVal > 0 ? best : fallback;
}

export function parseBeingKey(key: string): BeingId | null {
  const slashIdx = key.lastIndexOf('/');
  if (slashIdx < 0) return null;
  const regionAddress = key.slice(0, slashIdx);
  const tail = key.slice(slashIdx + 1);
  const match = /^(.+):(\d+):(\d+)@(-?\d+)$/.exec(tail);
  if (!match) return null;
  return makeBeingId(regionAddress, match[1]!, Number(match[2]!), Number(match[3]!), BigInt(match[4]!));
}
