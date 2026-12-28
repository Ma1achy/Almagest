import { broken } from '../../../core/result';
import { seconds, written, type Moment } from '../../../universe/time/clock';
import { hypot2 } from '../../../makers/life/minds/math';
import type {
  ActivityCounts,
  MindActivity,
  MindChange,
  MindRegion,
} from '../../../makers/life/minds/index';

export type MindInspectRequest =
  | { readonly action?: 'summary' }
  | { readonly action: 'beings'; readonly speciesId?: string; readonly nearM?: readonly [number, number]; readonly withinM?: number }
  | { readonly action: 'meetings'; readonly year?: bigint }
  | { readonly action: 'life'; readonly beingKey: string }
  | { readonly action: 'change'; readonly change: MindChange };

export interface InspectedBeingRow {
  readonly key: string;
  readonly speciesId: string;
  readonly label: string;
  readonly groupIndex: number;
  readonly slotIndex: number;
  readonly bornYear: string;
  readonly female: boolean;
  readonly ageYears: number;
  readonly shoulderHeightM: number;
  readonly massKg: number;
  readonly positionM: readonly [number, number, number];
  readonly speedMps: number;
  readonly headingRad: number;
  readonly activity: MindActivity;
  readonly reason: string;
  readonly pieceSpanMoment: readonly [string, string];
  readonly meetingId: string | null;
}

export interface MindInspectSummaryAnswer {
  readonly regionAddress: string;
  readonly moment: string;
  readonly seconds: number;
  readonly year: string;
  readonly dayOfYear: number;
  readonly dayShare: number;
  readonly climate: {
    readonly kelvin: number;
    readonly rainMmPerDay: number;
    readonly daylightShare: number;
    readonly yieldKgCm2Yr: number;
  };
  readonly totalLiving: number;
  readonly doing: Readonly<ActivityCounts>;
  readonly species: readonly {
    readonly speciesId: string;
    readonly label: string;
    readonly category: string;
    readonly livingCount: number;
    readonly capacityCount: number;
    readonly doing: Readonly<ActivityCounts>;
  }[];
  readonly groups: readonly {
    readonly speciesId: string;
    readonly groupIndex: number;
    readonly livingCount: number;
    readonly centerM: readonly [number, number, number];
    readonly dominantActivity: MindActivity;
    readonly reason: string;
  }[];
  readonly activeMeetingsCount: number;
  readonly changesRecorded: number;
  readonly meetingsNotAsPlanned: readonly string[];
}

export function inspectMindsAt(
  region: MindRegion,
  time: Moment,
  request: MindInspectRequest = { action: 'summary' },
): unknown {
  if (request.action === 'change') {
    region.recordChange(request.change);
    return inspectMindsAt(region, time, { action: 'summary' });
  }

  if (!request.action || request.action === 'summary') {
    const far = region.farSummaryAt(time);
    const answer: MindInspectSummaryAnswer = {
      regionAddress: far.regionAddress,
      moment: written(time),
      seconds: seconds(time),
      year: far.year.toString(),
      dayOfYear: far.dayOfYear,
      dayShare: far.dayShare,
      climate: {
        kelvin: far.climate.kelvin,
        rainMmPerDay: far.climate.rainMmPerDay,
        daylightShare: far.climate.daylightShare,
        yieldKgCm2Yr: far.climate.yieldKgCm2Yr,
      },
      totalLiving: far.totalLiving,
      doing: far.doing,
      species: far.bySpecies.map(s => ({
        speciesId: s.speciesId,
        label: s.label,
        category: s.category,
        livingCount: s.livingCount,
        capacityCount: s.capacityCount,
        doing: s.doing,
      })),
      groups: far.groups.map(g => ({
        speciesId: g.speciesId,
        groupIndex: g.groupIndex,
        livingCount: g.livingCount,
        centerM: g.centerM,
        dominantActivity: g.dominantActivity,
        reason: g.reason,
      })),
      activeMeetingsCount: far.activeMeetings.length,
      changesRecorded: region.store.all().length,
      meetingsNotAsPlanned: [...region.meetingsNotAsPlanned],
    };
    return answer;
  }

  if (request.action === 'beings') {
    const all = region.allBeingsAt(time);
    const filtered = all.filter(b => {
      if (request.speciesId && b.record.id !== request.speciesId) return false;
      if (request.nearM && request.withinM !== undefined) {
        const d = hypot2(b.positionM[0] - request.nearM[0], b.positionM[1] - request.nearM[1]);
        if (d > request.withinM) return false;
      }
      return true;
    });
    const rows: InspectedBeingRow[] = filtered.map(b => ({
      key: b.id.key,
      speciesId: b.record.id,
      label: b.record.label,
      groupIndex: b.id.groupIndex,
      slotIndex: b.id.slotIndex,
      bornYear: b.id.bornYear.toString(),
      female: b.female,
      ageYears: b.ageYears,
      shoulderHeightM: b.shoulderHeightM,
      massKg: b.massKg,
      positionM: b.positionM,
      speedMps: hypot2(b.velocityMps[0], b.velocityMps[1]),
      headingRad: b.headingRad,
      activity: b.activity,
      reason: b.reason,
      pieceSpanMoment: [written(b.pieceStart), written(b.pieceEnd)],
      meetingId: b.meeting?.meetingId ?? null,
    }));
    return { moment: written(time), count: rows.length, beings: rows };
  }

  if (request.action === 'meetings') {
    const year = request.year ?? region.world.grid.yearOf(time);
    const book = region.yearBook(year);
    return {
      year: year.toString(),
      count: book.meetings.length,
      meetings: book.meetings.map(m => {
        const solved = region.solveScheduledMeeting(m);
        return {
          id: m.id,
          kind: m.kind,
          outcome: m.outcome,
          startMoment: written(m.start),
          decisionMoment: written(solved.decisionAt),
          endMoment: written(m.end),
          placeM: m.placeM,
          decisionPlaceM: solved.decisionPlaceM,
          sideA: { key: m.sideA.beingId.key, role: m.sideA.role },
          sideB: { key: m.sideB.beingId.key, role: m.sideB.role },
          goods: m.goods,
        };
      }),
    };
  }

  if (request.action === 'life') {
    const found = region.followBeingLife(request.beingKey);
    if (!found.ok) return { fault: found.error };
    const life = found.value;
    return {
      key: life.id.key,
      speciesId: life.record.id,
      female: life.female,
      bornMoment: written(life.bornAt),
      motherKey: life.mother?.key ?? null,
      diedMoment: written(life.diedAt),
      deathCause: life.deathCause,
      deathPlaceM: life.deathPlaceM,
      hunterKey: life.hunterId?.key ?? null,
      meetings: life.meetings.map(m => ({
        id: m.id,
        kind: m.kind,
        role: m.role,
        partnerKey: m.partner.key,
        outcome: m.outcome,
        decisionMoment: written(m.decisionAt),
        placeM: m.placeM,
      })),
    };
  }

  return broken('every way of asking is answered');
}
