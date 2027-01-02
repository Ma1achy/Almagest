import { failed, succeeded, type Result } from '../../../../core/result';
import { SECOND, type Moment } from '../../../../universe/time/clock';
import { isFemaleBeing, lifeInSlotAtYear, type BeingId } from '../day/lives';
import type { ScheduledMeeting, SolvedMeeting } from '../day/meetings';
import { closedPiecesOfWindow, memberActivityAt, type ClosedDayPiece } from '../day/plan';
import type { GroupWindowPlan } from '../day/window';
import { groupHomeOf, type YearBook } from '../day/year-book';
import { scaleVec3, ZERO_VEC3, type Vec3M } from '../math';
import type { MindRecord } from '../record';
import {
  dominantActivityOf,
  emptyActivityCounts,
  parseBeingKey,
  type BeingLifeHistory,
  type BeingSnapshot,
  type GroupDayLine,
  type GroupFarSummary,
  type RegionFarSummary,
  type SpeciesFarSummary,
} from './snapshots';
import type { MindChangeStore } from './store';
import type { MindWorld } from '../world';
import { slotsInGroup, type SpeciesPopulation } from '../yield';

export interface MindRegionReader {
  readonly regionAddress: string;
  readonly world: MindWorld;
  readonly store: MindChangeStore;
  readonly populations: readonly SpeciesPopulation[];
  readonly popById: ReadonlyMap<string, SpeciesPopulation>;
  yearBook(year: bigint): YearBook;
  solveScheduledMeeting(meeting: ScheduledMeeting): SolvedMeeting;
  windowAt(record: MindRecord, time: Moment): bigint;
  groupsOf(speciesId: string, groupIndex: number): SpeciesPopulation;
  groupWindowPlan(record: MindRecord, groupIndex: number, windowNumber: bigint): GroupWindowPlan;
  isSlotAliveAt(record: MindRecord, groupIndex: number, slotIndex: number, time: Moment): { alive: boolean; id: BeingId | null };
  beingAt(idOrKey: BeingId | string, time: Moment): BeingSnapshot | null;
}

export function buildFarSummary(region: MindRegionReader, time: Moment): RegionFarSummary {
  const { grid, climate, ground } = region.world;
  const day = grid.dayOf(time);
  const year = grid.yearOfDay(day);
  const book = region.yearBook(year);
  const dayOfYear = Number(day - grid.firstDay(year));
  const dayShare = Number(time - day * grid.daySteps) / Number(grid.daySteps);
  const climateNow = climate.at(0, 0, time);

  const totalDoing = emptyActivityCounts();
  let totalLiving = 0;
  const bySpecies: SpeciesFarSummary[] = [];
  const groups: GroupFarSummary[] = [];

  for (const pop of region.populations) {
    const rec = pop.record;
    const speciesDoing = emptyActivityCounts();
    let speciesLiving = 0;
    const winNum = region.windowAt(rec, time);

    for (let g = 0; g < pop.groupCount; g++) {
      const plan = region.groupWindowPlan(rec, g, winNum);
      const groupDoing = emptyActivityCounts();
      let groupLiving = 0;

      for (let s = 0; s < slotsInGroup(pop, g); s++) {
        const { alive } = region.isSlotAliveAt(rec, g, s, time);
        if (!alive) continue;
        const act = memberActivityAt(plan, s, time).activity;
        groupDoing[act]++;
        speciesDoing[act]++;
        totalDoing[act]++;
        groupLiving++;
        speciesLiving++;
        totalLiving++;
      }

      const elapsedS = Number(time - plan.start) / Number(SECOND);
      const { meeting } = plan;
      const goneM = plan.route.lengthM * Math.min(1, elapsedS / Math.max(1, plan.travelDurationS));
      const after = plan.meetingSide === 'A' ? meeting?.afterPlaceAM : meeting?.afterPlaceBM;
      const centre = meeting && time >= meeting.start
        ? time <= meeting.end ? meeting.placeM : after!
        : elapsedS < plan.travelDurationS
          ? plan.route.readAtDistanceM(goneM).positionM
          : plan.toM;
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
    regionAddress: region.regionAddress,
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

export function buildBeingLifeHistory(
  region: MindRegionReader,
  key: string,
): Result<BeingLifeHistory, { kind: 'no-such-being'; key: string }> {
  const target = parseBeingKey(key);
  const pop = target && region.popById.get(target.speciesId);
  if (
    !target
    || !pop
    || target.regionAddress !== region.regionAddress
    || target.groupIndex >= pop.groupCount
    || target.slotIndex >= slotsInGroup(pop, target.groupIndex)
  ) {
    return failed({ kind: 'no-such-being', key });
  }
  const { grid, seed } = region.world;
  const rec = pop.record;
  const { span } = lifeInSlotAtYear(seed, region.regionAddress, rec, target.groupIndex, target.slotIndex, target.bornYear);
  if (span.id.key !== key) return failed({ kind: 'no-such-being', key });
  const birth = region.yearBook(span.bornYear).births.find(b => b.id.key === key)!;
  const { at: bornAt, mother } = birth;
  const gone = region.store.firstRemoval(key);
  const lastYear = gone !== null && grid.yearOf(gone) < span.diedYear ? grid.yearOf(gone) : span.diedYear;
  const death = region.yearBook(lastYear).deaths.find(d => d.id.key === key);
  if (!death) return failed({ kind: 'no-such-being', key });
  const { cause: deathCause, hunterId } = death;
  const hunt = region.yearBook(lastYear).meetings.find(m => m.id === death.meetingId);
  const solvedHunt = hunt && region.solveScheduledMeeting(hunt);
  const diedAt = solvedHunt?.decisionAt ?? death.at;
  const deathPlaceM = solvedHunt?.decisionPlaceM
    ?? region.beingAt(span.id, diedAt - SECOND)?.positionM
    ?? region.world.ground.on(...groupHomeOf(region.world, rec, target.groupIndex, pop.groupCount).centerM);
  const actualDiedYear = lastYear;

  const lifeMeetings: BeingLifeHistory['meetings'][number][] = [];
  for (let y = span.bornYear; y <= actualDiedYear; y++) {
    const book = region.yearBook(y);
    for (const m of book.meetings) {
      if (m.start < bornAt || m.start > diedAt) continue;
      const isA = m.sideA.beingId.key === span.id.key;
      const isB = m.sideB.beingId.key === span.id.key;
      if (!isA && !isB) continue;
      const solved = region.solveScheduledMeeting(m);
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
    female: isFemaleBeing(region.world.seed, rec, span.id),
    bornAt,
    mother,
    diedAt,
    deathCause,
    deathPlaceM,
    hunterId,
    meetings: lifeMeetings,
  });
}

export function buildGroupDayLine(
  region: MindRegionReader,
  speciesId: string,
  groupIndex: number,
  time: Moment,
  samplesPerWindow = 6,
): GroupDayLine {
  const pop = region.groupsOf(speciesId, groupIndex);
  const rec = pop.record;
  const { grid, ground } = region.world;
  const dayStart = grid.dayOf(time) * grid.daySteps;
  const dayEnd = dayStart + grid.daySteps;
  const firstWin = region.windowAt(rec, dayStart);
  const countWin = rec.cycle.windowsPerDay;

  const pointsM: Vec3M[] = [];
  const pieces: ClosedDayPiece[] = [];
  const meetings: ScheduledMeeting[] = [];

  for (let w = 0; w < countWin; w++) {
    const plan = region.groupWindowPlan(rec, groupIndex, firstWin + BigInt(w));
    pieces.push(...closedPiecesOfWindow(plan, region.world.ground));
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
