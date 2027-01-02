import { broken, failed, succeeded, type Result } from '../../../core/result';
import { SECOND, type Moment } from '../../../universe/time/clock';
import { BoundedMap } from '../../../core/memory/cache';
import { byName } from '../../../core/random/chain';
import { selectMindRecords } from './bases';
import {
  buildCompanyBlock,
  companyMemberAtMoment,
  stepMomentOf,
  type CompanyBlock,
  type CompanyLaw,
  type CompanyScript,
  type CompanyThreat,
} from './day/company';
import { memberActivityAt, memberPlainAt } from './day/plan';
import { buildGroupWindowPlan, type GroupWindowPlan } from './day/window';
import { DayGrid } from './day/grid';
import type { ClimateReading } from './faces';
import { OpenGround } from './open-ground';
import {
  isFemaleBeing,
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
} from './math';
import { solveMeeting, type KinematicState, type ScheduledMeeting, type SolvedMeeting } from './day/meetings';
import type { MindRecord } from './record';
import {
  parseBeingKey,
  type BeingLifeHistory,
  type BeingMeetingState,
  type BeingSnapshot,
  type GroupDayLine,
  type GroupSnapshot,
  type MindRegionFault,
  type MindRegionOptions,
  type MindWorkCounters,
  type PlannedPlace,
  type RegionFarSummary,
} from './memory/snapshots';
import { buildBeingLifeHistory, buildFarSummary, buildGroupDayLine } from './memory/summaries';
import { MindChangeStore, type MindChange } from './memory/store';
import type { MindWorld } from './world';
import { buildYearBook, slotMapKey, type YearBook, type SlotYearHolder } from './day/year-book';
import { populationFromYield, slotsInGroup, type SpeciesPopulation } from './yield';

const FEWEST_DAYS = 24;
const JOIN_S = 3;
// source: ESTIMATE, thirty groups each followed for a hundred seconds in stretches of eight
const MOST_COMPANIES = 400, MOST_COMPANY_BYTES = 24e6;

function handedOver(calm: KinematicState, inside: KinematicState, share: number, sharePerS: number): KinematicState {
  const w = easeQuintic(share), slope = easeQuinticSlope(share) * sharePerS;
  return {
    positionM: mixVec3(calm.positionM, inside.positionM, w),
    velocityMps: addVec3(mixVec3(calm.velocityMps, inside.velocityMps, w), subVec3(inside.positionM, calm.positionM), slope),
    accelerationMps2: mixVec3(calm.accelerationMps2, inside.accelerationMps2, w),
  };
}

function localCensus(options: MindRegionOptions): SpeciesPopulation[] {
  const { climate, ground } = options.faces;
  const records = options.records ?? selectMindRecords(options);
  const quarters = [0n, 1n, 2n, 3n].map(q => climate.at(0, 0, climate.yearSteps * q / 4n));
  const sideKm = ground.sideM / 1000;
  const mean = (of: (c: ClimateReading) => number) => quarters.reduce((sum, c) => sum + of(c), 0) / quarters.length;
  return populationFromYield(records, sideKm * sideKm, mean(c => c.yieldKgCm2Yr), mean(c => c.kelvin), ground.openShare);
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
  private readonly companyBlocks = new BoundedMap<string, CompanyBlock>(MOST_COMPANIES, { maxBytes: MOST_COMPANY_BYTES, sizeOf: block => block.states.byteLength });
  private seenStoreRevision: number;

  static open(options: MindRegionOptions): Result<MindRegion, MindRegionFault> {
    const { climate } = options.faces, days = Number(climate.yearSteps / climate.daySteps);
    return days < FEWEST_DAYS ? failed({ kind: 'year-too-short', days }) : succeeded(new MindRegion(options));
  }

  private constructor(options: MindRegionOptions) {
    const { climate, ground, ways, happenings } = options.faces;
    this.store = options.store ?? new MindChangeStore();
    this.seenStoreRevision = this.store.revision;
    this.world = {
      climate,
      ways,
      happenings,
      store: this.store,
      address: options.regionAddress,
      ground: new OpenGround(ground),
      grid: new DayGrid(climate.daySteps, climate.yearSteps),
      seed: byName(options.universeSeed >>> 0, 'community', options.regionAddress),
    };
    this.populations = options.populations ?? localCensus(options);
    this.recordsById = new Map(this.populations.map(({ record }) => [record.id, record]));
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
    const solved = solveMeeting(
      meeting,
      this.recordsById.get(meeting.sideA.speciesId)!,
      this.recordsById.get(meeting.sideB.speciesId)!,
      this.world.ground,
    );
    this.work.meetingSteps += solved.stepsComputed;
    if (!solved.asPlanned) this.meetingsNotAsPlanned.add(meeting.id);
    if (this.solvedMeetings.size >= 64) this.solvedMeetings.clear();
    this.solvedMeetings.set(meeting.id, solved);
    return solved;
  };

  windowAt(record: MindRecord, time: Moment) { return this.world.grid.windowOf(time, record.cycle.windowsPerDay); }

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

  groupsOf(speciesId: string, groupIndex: number): SpeciesPopulation {
    const pop = this.popById.get(speciesId);
    return pop && groupIndex >= 0 && groupIndex < pop.groupCount ? pop : broken(`group ${speciesId}:${groupIndex} is one of this place`);
  }

  isSlotAliveAt(record: MindRecord, groupIndex: number, slotIndex: number, time: Moment): { alive: boolean; id: BeingId | null } {
    const holder = this.bookAt(time).holders.get(slotMapKey(record.id, groupIndex, slotIndex));
    return { alive: this.holds(holder, time), id: holder?.id ?? null };
  }

  private holds(holder: SlotYearHolder | undefined, time: Moment): boolean {
    if (!holder) return false;
    const { from, until, huntedAt } = holder;
    return (from === null || time >= from) && (until === null || time < until) &&
      !(huntedAt && time >= huntedAt.start && time > this.solveScheduledMeeting(huntedAt).decisionAt);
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

    const count = slotsInGroup(pop, groupIndex), keys = Array.from({ length: count }, (_, slot) => slotMapKey(record.id, groupIndex, slot));
    let held: { readonly step: bigint; readonly t: Moment; readonly book: YearBook; plan?: GroupWindowPlan } | undefined;
    const script: CompanyScript = {
      count,
      law,
      seed: groupSeed,
      plainAtStep: (slotIndex: number, stepNum: bigint) => {
        if (held?.step !== stepNum) {
          const t = stepMomentOf(stepNum);
          held = { step: stepNum, t, book: this.bookAt(t) };
        }
        const { t, book } = held;
        if (!this.holds(book.holders.get(keys[slotIndex]!), t)) {
          return undefined;
        }
        const plan = held.plan ??= this.groupWindowPlan(record, groupIndex, this.windowAt(record, t));
        return memberPlainAt(plan, slotIndex, t, ground, this.solveScheduledMeeting);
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
    this.companyBlocks.set(key, built);
    return built;
  }

  private ageYearsOf({ cycle }: MindRecord, { bornYear }: BeingId, time: Moment): number {
    const { grid } = this.world, birthDay = grid.firstDay(bornYear) + BigInt(Math.floor(cycle.breedingYearShare * grid.daysIn(bornYear)));
    // source: OLD-exact-minds digest.rs, an age of whole days, so that a body does not grow in mid-stride
    return Math.max(0, Number((grid.dayOf(time) - birthDay) * grid.daySteps) / Number(grid.yearSteps));
  }

  private snapshotSlotAt(record: MindRecord, groupIndex: number, slotIndex: number, time: Moment): BeingSnapshot | null {
    const { alive, id } = this.isSlotAliveAt(record, groupIndex, slotIndex, time);
    if (!alive || !id) return null;

    const { ground } = this.world;
    const onGround = record.body.medium === 'ground';
    const plan = this.groupWindowPlan(record, groupIndex, this.windowAt(record, time));
    const meta = memberActivityAt(plan, slotIndex, time);
    const calm = () => companyMemberAtMoment(
      block => this.companyBlock(record, groupIndex, block),
      slotIndex,
      time,
      (x, y) => ground.face.heightM(x, y),
      onGround,
    );
    let kin: KinematicState;
    let meetingInfo: BeingMeetingState | null = null;

    if (plan.meeting && plan.meetingSide && time >= plan.meeting.start && time <= plan.meeting.end) {
      const solved = this.solveScheduledMeeting(plan.meeting);
      const inside = solved.stateAt(plan.meetingSide, slotIndex, time);
      const intoS = Number(time - plan.meeting.start) / Number(SECOND);
      const leftS = Number(plan.meeting.end - time) / Number(SECOND);
      const nearestS = Math.min(intoS, leftS);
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
    const { facingDir } = memberPlainAt(plan, slotIndex, time, ground, this.solveScheduledMeeting);
    const facing = lengthVec3(velocityMps) > 0.06 ? velocityMps : facingDir;
    const headingRad = atan2Det(facing[1], facing[0]);
    const ageYears = this.ageYearsOf(record, id, time);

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
    for (const { record, g, s } of this.slots()) living += Number(this.isSlotAliveAt(record, g, s, time).alive);
    return living;
  }

  farSummaryAt(time: Moment): RegionFarSummary {
    return buildFarSummary(this, time);
  }

  groupAt(speciesId: string, groupIndex: number, time: Moment): GroupSnapshot {
    const pop = this.groupsOf(speciesId, groupIndex);
    const rec = pop.record;
    const windowPlan = this.groupWindowPlan(rec, groupIndex, this.windowAt(rec, time));
    const members: BeingSnapshot[] = [];
    for (let s = 0; s < slotsInGroup(pop, groupIndex); s++) {
      const snap = this.snapshotSlotAt(rec, groupIndex, s, time);
      if (snap) members.push(snap);
    }
    return { record: rec, groupIndex, windowPlan, members };
  }

  beingAt(idOrKey: BeingId | string, time: Moment): BeingSnapshot | null {
    const target = typeof idOrKey === 'string' ? parseBeingKey(idOrKey) : idOrKey;
    if (!target || target.regionAddress !== this.regionAddress) return null;
    const pop = this.popById.get(target.speciesId);
    if (!pop || target.groupIndex >= pop.groupCount || target.slotIndex >= slotsInGroup(pop, target.groupIndex)) return null;

    const { alive, id } = this.isSlotAliveAt(pop.record, target.groupIndex, target.slotIndex, time);
    if (!alive || !id || id.bornYear !== target.bornYear) return null;
    return this.snapshotSlotAt(pop.record, target.groupIndex, target.slotIndex, time);
  }

  private *slots(populations = this.populations) {
    for (const pop of populations) {
      for (let g = 0; g < pop.groupCount; g++) for (let s = 0; s < slotsInGroup(pop, g); s++) yield { record: pop.record, g, s };
    }
  }

  allBeingsAt(time: Moment): BeingSnapshot[] {
    return [...this.slots()].flatMap(({ record, g, s }) => this.snapshotSlotAt(record, g, s, time) ?? []);
  }

  plannedPlacesAt(time: Moment, populations = this.populations): PlannedPlace[] {
    const { ground } = this.world;
    return [...this.slots(populations)].flatMap(({ record, g, s }) => {
      const { alive, id } = this.isSlotAliveAt(record, g, s, time);
      if (!alive || !id) return [];
      const plan = this.groupWindowPlan(record, g, this.windowAt(record, time));
      return { id, positionM: memberPlainAt(plan, s, time, ground, this.solveScheduledMeeting).positionM, shoulderHeightM: shoulderHeightAtAgeM(record, this.ageYearsOf(record, id, time)) };
    });
  }

  followBeingLife(key: string): Result<BeingLifeHistory, { kind: 'no-such-being'; key: string }> {
    return buildBeingLifeHistory(this, key);
  }

  dayLineOfGroup(speciesId: string, groupIndex: number, time: Moment, samplesPerWindow = 6): GroupDayLine {
    return buildGroupDayLine(this, speciesId, groupIndex, time, samplesPerWindow);
  }
}
