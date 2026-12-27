import { broken, failed, succeeded, type Result } from '../../core/result';
import { SECOND, type Moment } from '../../universe/time/clock';
import { byName } from '../../core/chain';
import { selectMindRecords, type MindRosterOptions } from './bases';
import {
  buildCompanyBlock,
  companyMemberAtMoment,
  stepMomentOf,
  type CompanyBlock,
  type CompanyLaw,
  type CompanyScript,
  type CompanyThreat,
} from './day/company';
import {
  buildGroupWindowPlan,
  closedPiecesOfWindow,
  memberActivityAt,
  memberPlainAt,
  type ClosedDayPiece,
  type GroupWindowPlan,
} from './day/plan';
import { DayGrid } from './day/grid';
import type { ClimateReading, PlaceFaces } from './faces';
import { OpenGround } from './open-ground';
import {
  isFemaleBeing,
  lifeInSlotAtYear,
  makeBeingId,
  massAtAgeKg,
  shoulderHeightAtAgeM,
  type BeingId,
} from './day/lives';
import {
  atan2Det,
  addVec3,
  easeQuintic,
  easeQuinticSlope,
  subVec3,
  lengthVec3,
  mixVec3,
  scaleVec3,
  ZERO_VEC3,
  type Vec3M,
} from './math';
import { solveMeeting, type KinematicState, type ScheduledMeeting, type SolvedMeeting } from './day/meetings';
import type { MindActivity, MindRecord } from './record';
import { MindChangeStore, type MindChange } from './store';
import type { MindWorld } from './world';
import { buildYearBook, groupHomeOf, slotMapKey, type DeathCause, type YearBook } from './day/year-book';
import { populationFromYield, type SpeciesPopulation } from './yield';

export interface MindRegionOptions extends MindRosterOptions {
  readonly universeSeed: number;
  readonly regionAddress: string;
  readonly faces: PlaceFaces;
  readonly records?: readonly MindRecord[];
  readonly store?: MindChangeStore;
}
export type MindRegionFault = { kind: 'year-too-short'; days: number };
const FEWEST_DAYS = 24;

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

function emptyActivityCounts(): ActivityCounts {
  return { travel: 0, feed: 0, rest: 0, shelter: 0, hunt: 0, mate: 0, trade: 0, quarrel: 0 };
}

function dominantActivityOf(counts: Readonly<ActivityCounts>, fallback: MindActivity): MindActivity {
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
  const match = /^([^:@]+):(\d+):(\d+)@(-?\d+)$/.exec(tail);
  if (!match) return null;
  return makeBeingId(regionAddress, match[1]!, Number(match[2]!), Number(match[3]!), BigInt(match[4]!));
}

const JOIN_S = 3;
function handedOver(calm: KinematicState, inside: KinematicState, share: number, sharePerS: number): KinematicState {
  const w = easeQuintic(share), slope = easeQuinticSlope(share) * sharePerS;
  return {
    positionM: mixVec3(calm.positionM, inside.positionM, w),
    velocityMps: addVec3(mixVec3(calm.velocityMps, inside.velocityMps, w), subVec3(inside.positionM, calm.positionM), slope),
    accelerationMps2: mixVec3(calm.accelerationMps2, inside.accelerationMps2, w),
  };
}

export class MindRegion {
  readonly world: MindWorld;
  readonly store: MindChangeStore;
  readonly recordsById: ReadonlyMap<string, MindRecord>;
  readonly populations: readonly SpeciesPopulation[];
  readonly popById: ReadonlyMap<string, SpeciesPopulation>;
  readonly work: MindWorkCounters = { yearBookDraws: 0, windowPlansBuilt: 0, companySteps: 0, meetingSteps: 0 };
  readonly meetingsNotAsPlanned = new Set<string>();

  private readonly yearBooks = new Map<bigint, YearBook>();
  private readonly solvedMeetings = new Map<string, SolvedMeeting>();
  private readonly windowPlans = new Map<string, GroupWindowPlan>();
  private readonly companyBlocks = new Map<string, CompanyBlock>();
  private seenStoreRevision: number;

  static open(options: MindRegionOptions): Result<MindRegion, MindRegionFault> {
    const { climate } = options.faces, days = Number(climate.yearSteps / climate.daySteps);
    return days < FEWEST_DAYS ? failed({ kind: 'year-too-short', days }) : succeeded(new MindRegion(options));
  }

  private constructor(options: MindRegionOptions) {
    const { climate, ground, ways, happenings } = options.faces;
    this.store = options.store ?? new MindChangeStore();
    this.seenStoreRevision = this.store.revision;
    this.world = { climate, ways, happenings, store: this.store, address: options.regionAddress, ground: new OpenGround(ground),
      grid: new DayGrid(climate.daySteps, climate.yearSteps), seed: byName(options.universeSeed >>> 0, 'community', options.regionAddress) };
    const records = options.records ?? selectMindRecords(options);
    this.recordsById = new Map(records.map(r => [r.id, r]));
    const quarters = [0n, 1n, 2n, 3n].map(q => climate.at(0, 0, climate.yearSteps * q / 4n));
    const sideKm = ground.sideM / 1000, mean = (of: (c: ClimateReading) => number) => quarters.reduce((sum, c) => sum + of(c), 0) / 4;
    this.populations = populationFromYield(records, sideKm * sideKm, mean(c => c.yieldKgCm2Yr), mean(c => c.kelvin), ground.openShare);
    this.popById = new Map(this.populations.map(p => [p.record.id, p]));
  }

  get regionAddress() { return this.world.address; }

  private syncStoreRevision(): void {
    if (this.store.revision !== this.seenStoreRevision) {
      this.forgetCaches();
      this.seenStoreRevision = this.store.revision;
    }
  }

  forgetCaches(): void {
    this.yearBooks.clear();
    this.solvedMeetings.clear();
    this.windowPlans.clear();
    this.companyBlocks.clear();
  }

  resetWorkCounters(): void {
    this.work.yearBookDraws = 0;
    this.work.windowPlansBuilt = 0;
    this.work.companySteps = 0;
    this.work.meetingSteps = 0;
  }

  recordChange(change: MindChange): void {
    this.store.record(change);
    this.syncStoreRevision();
  }

  yearBook(year: bigint): YearBook {
    this.syncStoreRevision();
    const cached = this.yearBooks.get(year);
    if (cached) return cached;
    const built = buildYearBook(this.world, this.populations, year);
    this.work.yearBookDraws += built.drawsUsed;
    if (this.yearBooks.size >= 48) this.yearBooks.clear();
    this.yearBooks.set(year, built);
    return built;
  }
  bookAt(time: Moment) { return this.yearBook(this.world.grid.yearOf(time)); }

  readonly solveScheduledMeeting = (meeting: ScheduledMeeting): SolvedMeeting => {
    this.syncStoreRevision();
    const cached = this.solvedMeetings.get(meeting.id);
    if (cached) return cached;
    const solved = solveMeeting(meeting, this.recordsById.get(meeting.sideA.speciesId)!, this.recordsById.get(meeting.sideB.speciesId)!, this.world.ground);
    this.work.meetingSteps += solved.stepsComputed;
    if (!solved.asPlanned) this.meetingsNotAsPlanned.add(meeting.id);
    if (this.solvedMeetings.size >= 64) this.solvedMeetings.clear();
    this.solvedMeetings.set(meeting.id, solved);
    return solved;
  };

  private windowAt(record: MindRecord, time: Moment) { return this.world.grid.windowOf(time, record.cycle.windowsPerDay); }

  groupWindowPlan(record: MindRecord, groupIndex: number, windowNumber: bigint): GroupWindowPlan {
    this.syncStoreRevision();
    const key = `${record.id}:${groupIndex}:${windowNumber}`;
    const cached = this.windowPlans.get(key);
    if (cached) return cached;
    const pop = this.groupsOf(record.id, groupIndex);
    const plan = buildGroupWindowPlan(this.world, pop, groupIndex, windowNumber, time => this.bookAt(time));
    this.work.windowPlansBuilt++;
    if (this.windowPlans.size >= 512) this.windowPlans.clear();
    this.windowPlans.set(key, plan);
    return plan;
  }

  private groupsOf(speciesId: string, groupIndex: number): SpeciesPopulation {
    const pop = this.popById.get(speciesId);
    return pop && groupIndex >= 0 && groupIndex < pop.groupCount ? pop : broken(`group ${speciesId}:${groupIndex} is one of this place`);
  }

  isSlotAliveAt(record: MindRecord, groupIndex: number, slotIndex: number, time: Moment): { alive: boolean; id: BeingId | null } {
    const holder = this.bookAt(time).holders.get(slotMapKey(record.id, groupIndex, slotIndex));
    if (!holder) return { alive: false, id: null };
    const { id, from, until, huntedAt } = holder;
    const alive = (from === null || time >= from) && (until === null || time < until) &&
      !(huntedAt && time >= huntedAt.start && time > this.solveScheduledMeeting(huntedAt).decisionAt);
    return { alive, id };
  }

  private companyBlock(record: MindRecord, groupIndex: number, blockNumber: bigint): CompanyBlock {
    this.syncStoreRevision();
    const key = `${record.id}:${groupIndex}:${blockNumber.toString()}`;
    const cached = this.companyBlocks.get(key);
    if (cached) return cached;

    const pop = this.popById.get(record.id)!;
    const { ground, seed: regionSeed } = this.world;
    const groupSeed = byName(regionSeed, 'stand', `${record.id}:${groupIndex}`);
    const law: CompanyLaw = {
      spacingM: record.body.spacingM,
      cruiseSpeedMps: record.body.cruiseSpeedMps,
      topSpeedMps: record.body.topSpeedMps,
      pullRadPerS: 1.8,
      alignPerS: 0.8,
      repelMps2: record.body.medium === 'ground' ? 1.6 : 5.0,
      whimMps2: record.body.medium === 'ground' ? 0.55 : 2.5,
      muscleLagS: 0.18,
      onGround: record.body.medium === 'ground',
    };

    const script: CompanyScript = {
      count: pop.slotsPerGroup,
      law,
      seed: groupSeed,
      plainAtStep: (slotIndex: number, stepNum: bigint) => {
        const t = stepMomentOf(stepNum);
        const { alive } = this.isSlotAliveAt(record, groupIndex, slotIndex, t);
        if (!alive) {
          return { positionM: ZERO_VEC3, velocityMps: ZERO_VEC3, present: false };
        }
        const plan = this.groupWindowPlan(record, groupIndex, this.windowAt(record, t));
        const plain = memberPlainAt(regionSeed, plan, slotIndex, t, ground, this.solveScheduledMeeting);
        return { positionM: plain.positionM, velocityMps: plain.velocityMps, present: true };
      },
      threatsAtStep: (stepNum: bigint): readonly CompanyThreat[] => {
        const t = stepMomentOf(stepNum);
        const threats: CompanyThreat[] = [];
        for (const ch of this.store.activeAt(t)) {
          if (ch.kind === 'scare') {
            threats.push({
              positionM: [ch.placeM[0], ch.placeM[1], ground.face.heightM(ch.placeM[0], ch.placeM[1])],
              fearRadiusM: ch.radiusM + record.fears.fleeRadiusM,
            });
          }
        }
        for (const hap of this.world.happenings.between(t, t)) {
          if (hap.kind === 'danger') {
            threats.push({
              positionM: [hap.placeM[0], hap.placeM[1], ground.face.heightM(hap.placeM[0], hap.placeM[1])],
              fearRadiusM: hap.radiusM + record.fears.fleeRadiusM,
            });
          }
        }
        return threats;
      },
      slopePushAtM: (xM: number, yM: number) => ground.slopePushMps2(xM, yM),
      heightAtM: (xM: number, yM: number) => ground.face.heightM(xM, yM),
    };

    const built = buildCompanyBlock(script, blockNumber);
    this.work.companySteps += built.stepsComputed;
    if (this.companyBlocks.size >= 64) {
      this.companyBlocks.clear();
    }
    this.companyBlocks.set(key, built);
    return built;
  }

  private snapshotSlotAt(record: MindRecord, groupIndex: number, slotIndex: number, time: Moment): BeingSnapshot | null {
    const { alive, id } = this.isSlotAliveAt(record, groupIndex, slotIndex, time);
    if (!alive || !id) return null;

    const { ground, grid, seed: regionSeed } = this.world, onGround = record.body.medium === 'ground';
    const plan = this.groupWindowPlan(record, groupIndex, this.windowAt(record, time));
    const meta = memberActivityAt(regionSeed, plan, slotIndex, time);
    const calm = () => companyMemberAtMoment(block => this.companyBlock(record, groupIndex, block), slotIndex, time, (x, y) => ground.face.heightM(x, y), onGround);
    let kin: KinematicState;
    let meetingInfo: BeingMeetingState | null = null;

    if (plan.meeting && plan.meetingSide && time >= plan.meeting.start && time <= plan.meeting.end) {
      const solved = this.solveScheduledMeeting(plan.meeting), inside = solved.stateAt(plan.meetingSide, slotIndex, time);
      const intoS = Number(time - plan.meeting.start) / Number(SECOND), leftS = Number(plan.meeting.end - time) / Number(SECOND), nearestS = Math.min(intoS, leftS);
      kin = nearestS < JOIN_S ? handedOver(calm(), inside, nearestS / JOIN_S, intoS < leftS ? 1 / JOIN_S : -1 / JOIN_S) : inside;
      if (onGround) kin = { ...kin, positionM: ground.on(kin.positionM[0], kin.positionM[1]) };

      const mePart = plan.meetingSide === 'A' ? plan.meeting.sideA : plan.meeting.sideB;
      const otherPart = plan.meetingSide === 'A' ? plan.meeting.sideB : plan.meeting.sideA;
      meetingInfo = {
        meetingId: plan.meeting.id,
        kind: plan.meeting.kind,
        role: slotIndex === mePart.slotIndex ? mePart.role : `${mePart.role}-company`,
        partnerKey: otherPart.beingId.key,
        outcome: plan.meeting.outcome,
        decisionAt: solved.decisionAt,
        decisionPlaceM: solved.decisionPlaceM,
      };
    } else kin = calm();

    const { positionM, velocityMps, accelerationMps2 } = kin;
    const { facingDir } = memberPlainAt(regionSeed, plan, slotIndex, time, ground, this.solveScheduledMeeting);
    const facing = lengthVec3(velocityMps) > 0.06 ? velocityMps : facingDir, headingRad = atan2Det(facing[1], facing[0]);
    const birthDay = grid.firstDay(id.bornYear) + BigInt(Math.floor(record.cycle.breedingYearShare * grid.daysIn(id.bornYear)));
    // source: OLD-exact-minds digest.rs, an age of whole days, so that a body does not grow in mid-stride
    const ageYears = Math.max(0, Number((grid.dayOf(time) - birthDay) * grid.daySteps) / Number(grid.yearSteps));

    return {
      id,
      record,
      female: isFemaleBeing(this.world.seed, record, id),
      ageYears,
      shoulderHeightM: shoulderHeightAtAgeM(record, ageYears),
      massKg: massAtAgeKg(record, ageYears),
      positionM,
      velocityMps,
      accelerationMps2,
      headingRad,
      activity: meta.activity,
      reason: meta.reason,
      pieceStart: meta.pieceStart,
      pieceEnd: meta.pieceEnd,
      meeting: meetingInfo,
    };
  }

  livingAt(time: Moment): number {
    let living = 0;
    for (const { record, groupCount, slotsPerGroup } of this.populations)
      for (let g = 0; g < groupCount; g++) for (let s = 0; s < slotsPerGroup; s++) living += Number(this.isSlotAliveAt(record, g, s, time).alive);
    return living;
  }

  farSummaryAt(time: Moment): RegionFarSummary {
    const { grid, climate, ground, seed: regionSeed } = this.world, day = grid.dayOf(time), year = grid.yearOfDay(day), book = this.yearBook(year);
    const dayOfYear = Number(day - grid.firstDay(year)), dayShare = Number(time - day * grid.daySteps) / Number(grid.daySteps);
    const climateNow = climate.at(0, 0, time);

    const totalDoing = emptyActivityCounts();
    let totalLiving = 0;
    const bySpecies: SpeciesFarSummary[] = [];
    const groups: GroupFarSummary[] = [];

    for (const pop of this.populations) {
      const rec = pop.record;
      const speciesDoing = emptyActivityCounts();
      let speciesLiving = 0;
      const winNum = this.windowAt(rec, time);

      for (let g = 0; g < pop.groupCount; g++) {
        const plan = this.groupWindowPlan(rec, g, winNum);
        const groupDoing = emptyActivityCounts();
        let groupLiving = 0;

        for (let s = 0; s < pop.slotsPerGroup; s++) {
          const { alive } = this.isSlotAliveAt(rec, g, s, time);
          if (!alive) continue;
          const act = memberActivityAt(regionSeed, plan, s, time).activity;
          groupDoing[act]++;
          speciesDoing[act]++;
          totalDoing[act]++;
          groupLiving++;
          speciesLiving++;
          totalLiving++;
        }

        const elapsedS = Number(time - plan.start) / Number(SECOND);
        const { meeting } = plan, goneM = plan.route.lengthM * Math.min(1, elapsedS / Math.max(1, plan.travelDurationS));
        const after = plan.meetingSide === 'A' ? meeting?.afterPlaceAM : meeting?.afterPlaceBM;
        const centre = meeting && time >= meeting.start ? time <= meeting.end ? meeting.placeM : after! :
          elapsedS < plan.travelDurationS ? plan.route.readAtDistanceM(goneM).positionM : plan.toM;
        const centerM = ground.on(centre[0], centre[1]);

        groups.push({
          speciesId: rec.id,
          label: rec.label,
          groupIndex: g,
          centerM,
          radiusM: Math.max(12, rec.body.spacingM * Math.sqrt(Math.max(1, groupLiving)) * 1.4),
          livingCount: groupLiving,
          dominantActivity: dominantActivityOf(groupDoing, plan.stayActivity),
          doing: groupDoing,
          reason: plan.reason,
        });
      }

      bySpecies.push({
        speciesId: rec.id,
        label: rec.label,
        category: rec.category,
        livingCount: speciesLiving,
        capacityCount: pop.capacityTotal,
        doing: speciesDoing,
      });
    }

    const activeMeetings = book.meetings.filter(m => time >= m.start && time <= m.end);

    return {
      regionAddress: this.regionAddress,
      time,
      year,
      dayOfYear,
      dayShare,
      climate: climateNow,
      totalLiving,
      doing: totalDoing,
      bySpecies,
      groups,
      activeMeetings,
    };
  }

  groupAt(speciesId: string, groupIndex: number, time: Moment): GroupSnapshot {
    const pop = this.groupsOf(speciesId, groupIndex);
    const rec = pop.record;
    const windowPlan = this.groupWindowPlan(rec, groupIndex, this.windowAt(rec, time));
    const members: BeingSnapshot[] = [];
    for (let s = 0; s < pop.slotsPerGroup; s++) {
      const snap = this.snapshotSlotAt(rec, groupIndex, s, time);
      if (snap) members.push(snap);
    }
    return { record: rec, groupIndex, windowPlan, members };
  }

  beingAt(idOrKey: BeingId | string, time: Moment): BeingSnapshot | null {
    const target = typeof idOrKey === 'string' ? parseBeingKey(idOrKey) : idOrKey;
    if (!target || target.regionAddress !== this.regionAddress) return null;
    const pop = this.popById.get(target.speciesId);
    if (!pop || target.groupIndex >= pop.groupCount || target.slotIndex >= pop.slotsPerGroup) return null;

    const { alive, id } = this.isSlotAliveAt(pop.record, target.groupIndex, target.slotIndex, time);
    if (!alive || !id || id.bornYear !== target.bornYear) return null;
    return this.snapshotSlotAt(pop.record, target.groupIndex, target.slotIndex, time);
  }

  allBeingsAt(time: Moment): BeingSnapshot[] {
    const out: BeingSnapshot[] = [];
    for (const pop of this.populations) {
      for (let g = 0; g < pop.groupCount; g++) {
        for (let s = 0; s < pop.slotsPerGroup; s++) {
          const snap = this.snapshotSlotAt(pop.record, g, s, time);
          if (snap) out.push(snap);
        }
      }
    }
    return out;
  }

  followBeingLife(key: string): Result<BeingLifeHistory, { kind: 'no-such-being'; key: string }> {
    const target = parseBeingKey(key), pop = target && this.popById.get(target.speciesId);
    if (!target || !pop || target.regionAddress !== this.regionAddress || target.groupIndex >= pop.groupCount || target.slotIndex >= pop.slotsPerGroup) return failed({ kind: 'no-such-being', key });
    const { grid, seed } = this.world, rec = pop.record;
    const { span } = lifeInSlotAtYear(seed, this.regionAddress, rec, target.groupIndex, target.slotIndex, target.bornYear);
    if (span.id.key !== key) return failed({ kind: 'no-such-being', key });
    const birth = this.yearBook(span.bornYear).births.find(b => b.id.key === key)!, { at: bornAt, mother } = birth;
    const gone = this.store.firstRemoval(key), lastYear = gone !== null && grid.yearOf(gone) < span.diedYear ? grid.yearOf(gone) : span.diedYear;
    const death = this.yearBook(lastYear).deaths.find(d => d.id.key === key);
    if (!death) return failed({ kind: 'no-such-being', key });
    const { cause: deathCause, hunterId } = death, hunt = this.yearBook(lastYear).meetings.find(m => m.id === death.meetingId);
    const solvedHunt = hunt && this.solveScheduledMeeting(hunt), diedAt = solvedHunt?.decisionAt ?? death.at;
    const deathPlaceM = solvedHunt?.decisionPlaceM ?? this.beingAt(span.id, diedAt - SECOND)?.positionM ?? groupHomeOf(this.world, rec, target.groupIndex, pop.groupCount).centerM;
    const actualDiedYear = lastYear;

    const lifeMeetings: BeingLifeHistory['meetings'][number][] = [];
    for (let y = span.bornYear; y <= actualDiedYear; y++) {
      const book = this.yearBook(y);
      for (const m of book.meetings) {
        if (m.start < bornAt || m.start > diedAt) continue;
        const isA = m.sideA.beingId.key === span.id.key;
        const isB = m.sideB.beingId.key === span.id.key;
        if (!isA && !isB) continue;
        const solved = this.solveScheduledMeeting(m);
        lifeMeetings.push({
          id: m.id,
          kind: m.kind,
          role: isA ? m.sideA.role : m.sideB.role,
          partner: isA ? m.sideB.beingId : m.sideA.beingId,
          outcome: m.outcome,
          start: m.start,
          decisionAt: solved.decisionAt,
          placeM: solved.decisionPlaceM,
        });
      }
    }

    return succeeded({
      id: span.id,
      record: rec,
      female: isFemaleBeing(this.world.seed, rec, span.id),
      bornAt,
      mother,
      diedAt,
      deathCause,
      deathPlaceM,
      hunterId,
      meetings: lifeMeetings,
    });
  }

  dayLineOfGroup(speciesId: string, groupIndex: number, time: Moment, samplesPerWindow = 6): GroupDayLine {
    const pop = this.groupsOf(speciesId, groupIndex);
    const rec = pop.record;
    const { grid, ground } = this.world;
    const dayStart = grid.dayOf(time) * grid.daySteps;
    const dayEnd = dayStart + grid.daySteps;
    const firstWin = this.windowAt(rec, dayStart);
    const countWin = rec.cycle.windowsPerDay;

    const pointsM: Vec3M[] = [];
    const pieces: ClosedDayPiece[] = [];
    const meetings: ScheduledMeeting[] = [];

    for (let w = 0; w < countWin; w++) {
      const plan = this.groupWindowPlan(rec, groupIndex, firstWin + BigInt(w));
      pieces.push(...closedPiecesOfWindow(plan));
      if (plan.meeting) meetings.push(plan.meeting);
      const stepsCount = Math.max(2, samplesPerWindow);
      for (let k = 0; k < stepsCount; k++) {
        const frac = k / stepsCount;
        const sampleDist = plan.route.lengthM * Math.min(1, frac / 0.35);
        const pt = plan.route.readAtDistanceM(sampleDist).positionM;
        const crept = frac > 0.35 ? scaleVec3(plan.creepVelocityMps, (frac - 1) * plan.durationS) : ZERO_VEC3;
        const x = pt[0] + crept[0];
        const y = pt[1] + crept[1];
        pointsM.push([x, y, ground.face.heightM(x, y)]);
      }
      if (w + 1 === countWin) {
        pointsM.push([plan.toM[0], plan.toM[1], ground.face.heightM(plan.toM[0], plan.toM[1])]);
      }
    }

    return {
      speciesId: rec.id,
      label: rec.label,
      groupIndex,
      dayStart,
      dayEnd,
      pointsM,
      pieces,
      meetings,
    };
  }
}
