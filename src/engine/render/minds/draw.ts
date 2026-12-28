import { cos, sin } from '../../../core/math/det';
import { SECOND, type Moment } from '../../../universe/time/clock';
import { FlatScene, SCREEN, Shape, type FlatPoint, type MarkShape } from '../debug-picture/scene';
import type { GroupFarSummary, MindActivity, MindRegion, ScheduledMeeting } from '../../../makers/life/minds/index';

const SCREEN_ORIGIN: FlatPoint = [0, 0, 0];

const ACTIVITY_COLOURS: Readonly<Record<MindActivity, number>> = {
  feed: 0xff5ce67e,
  travel: 0xff4cb8ff,
  rest: 0xff9aa6b8,
  shelter: 0xffb388ff,
  hunt: 0xffff4747,
  mate: 0xffff7ad9,
  trade: 0xffffd24c,
  quarrel: 0xffff8838,
};

const { hunt, mate: mating, trade: market, quarrel } = ACTIVITY_COLOURS;
const MEETING_COLOURS: Readonly<Record<ScheduledMeeting['kind'], number>> = { hunt, mating, market, quarrel };

const DAY_LINE_COLOUR = 0x994cb8ff;
const TIMELINE_BAR_COLOUR = 0xff8090a8;
const TIMELINE_NOW_COLOUR = 0xffffffff;

function shapeForActivity(activity: MindActivity): MarkShape {
  switch (activity) {
    case 'hunt':
    case 'quarrel':
      return Shape.diamond;
    case 'trade':
      return Shape.square;
    case 'mate':
      return Shape.cross;
    case 'rest':
    case 'shelter':
      return Shape.disc;
    case 'feed':
    case 'travel':
      return Shape.pin;
  }
}

function toFramePoint(positionM: readonly [number, number, number], metresPerUnit: number): FlatPoint {
  const inv = 1 / Math.max(1e-9, metresPerUnit);
  return [positionM[0] * inv, positionM[1] * inv, positionM[2] * inv];
}

export function drawMindPlace(out: FlatScene, frameSpace: number, centreM: readonly [number, number, number], living: number, metresPerUnit: number, writeWords: boolean): void {
  const point = toFramePoint(centreM, metresPerUnit);
  out.mark(frameSpace, ...point, ACTIVITY_COLOURS.rest, 7, 3, Shape.disc);
  if (writeWords) out.text(frameSpace, point, `${living} living`, ACTIVITY_COLOURS.rest, 8, -6, 1);
}

export function drawMindGroupFar(
  out: FlatScene,
  frameSpace: number,
  group: GroupFarSummary,
  metresPerUnit = 1,
  writeWords = true,
): void {
  if (group.livingCount <= 0) return;
  const point = toFramePoint(group.centerM, metresPerUnit);
  const colour = ACTIVITY_COLOURS[group.dominantActivity];
  out.mark(frameSpace, point[0], point[1], point[2], colour, 7, 3, shapeForActivity(group.dominantActivity));
  if (writeWords) {
    const word = `${group.livingCount} ${group.label} ${group.dominantActivity}`;
    out.text(frameSpace, point, word, colour, 8, -6, 1);
  }
}

export interface DrawGroupNearOptions {
  readonly metresPerUnit?: number;
  readonly writeWords?: boolean;
  readonly showDayLine?: boolean;
}

export function drawMindGroupNear(
  out: FlatScene,
  frameSpace: number,
  region: MindRegion,
  speciesId: string,
  groupIndex: number,
  time: Moment,
  options: DrawGroupNearOptions = {},
): number {
  const metresPerUnit = options.metresPerUnit ?? 1;
  const writeWords = options.writeWords ?? true;
  const showDayLine = options.showDayLine ?? true;

  if (showDayLine) {
    const dayLine = region.dayLineOfGroup(speciesId, groupIndex, time, 5);
    for (let i = 1; i < dayLine.pointsM.length; i++) {
      const a = toFramePoint(dayLine.pointsM[i - 1]!, metresPerUnit);
      const b = toFramePoint(dayLine.pointsM[i]!, metresPerUnit);
      out.line(frameSpace, a, b, DAY_LINE_COLOUR);
    }
    for (const meeting of dayLine.meetings) {
      const mp = toFramePoint(meeting.placeM, metresPerUnit);
      const mCol = MEETING_COLOURS[meeting.kind];
      out.mark(frameSpace, mp[0], mp[1], mp[2], mCol, 7, 3, Shape.cross);
      if (writeWords) {
        out.text(frameSpace, mp, meeting.kind, mCol, 6, 6, 1);
      }
    }
  }

  const group = region.groupAt(speciesId, groupIndex, time);
  for (const member of group.members) {
    const p = toFramePoint(member.positionM, metresPerUnit);
    const colour = ACTIVITY_COLOURS[member.activity];
    out.mark(frameSpace, p[0], p[1], p[2], colour, 5, 2, shapeForActivity(member.activity));

    const headingLineLenM = Math.max(0.8, member.shoulderHeightM * 1.4);
    const tipM: readonly [number, number, number] = [
      member.positionM[0] + cos(member.headingRad) * headingLineLenM,
      member.positionM[1] + sin(member.headingRad) * headingLineLenM,
      member.positionM[2] + member.shoulderHeightM * 0.4,
    ];
    const elevatedBase: readonly [number, number, number] = [
      member.positionM[0],
      member.positionM[1],
      member.positionM[2] + member.shoulderHeightM * 0.4,
    ];
    out.line(frameSpace, toFramePoint(elevatedBase, metresPerUnit), toFramePoint(tipM, metresPerUnit), colour);

    if (writeWords) {
      out.text(frameSpace, p, `${member.record.label} ${member.activity}`, colour, 6, -7, 1);
    }
  }
  return group.members.length;
}

export interface TimelineOptions {
  readonly screenWidthPx?: number;
  readonly screenHeightPx?: number;
  readonly writeWords?: boolean;
}

export function drawMindTimeline(
  out: FlatScene,
  region: MindRegion,
  time: Moment,
  options: TimelineOptions = {},
): void {
  const widthPx = options.screenWidthPx ?? 640;
  const heightPx = options.screenHeightPx ?? 360;
  const writeWords = options.writeWords ?? true;

  const leftX = 24;
  const rightX = Math.max(leftX + 120, widthPx - 24);
  const spanX = rightX - leftX;
  const barY = Math.max(32, heightPx - 24);

  out.line(SCREEN, [leftX, barY, 0], [rightX, barY, 0], TIMELINE_BAR_COLOUR);

  const windowTickCount = 12;
  for (let i = 0; i <= windowTickCount; i++) {
    const tx = leftX + (spanX * i) / windowTickCount;
    const tickH = i % 3 === 0 ? 6 : 3;
    out.line(SCREEN, [tx, barY - tickH, 0], [tx, barY + tickH, 0], TIMELINE_BAR_COLOUR);
  }

  const { grid } = region.world, day = grid.dayOf(time), dayStart = day * grid.daySteps, dayEnd = dayStart + grid.daySteps;
  const book = region.bookAt(time), dayShare = Number(time - dayStart) / Number(grid.daySteps);

  const xOfMoment = (m: Moment): number => {
    const share = Number(m - dayStart) / Number(grid.daySteps);
    return leftX + Math.max(0, Math.min(1, share)) * spanX;
  };

  const dayMeetings: ScheduledMeeting[] = book.meetings.filter(m => m.end >= dayStart && m.start <= dayEnd);
  for (const meeting of dayMeetings) {
    const mx = xOfMoment(meeting.start);
    const col = MEETING_COLOURS[meeting.kind];
    out.mark(SCREEN, mx, barY, 0, col, 6, 3, Shape.diamond);
    if (writeWords) {
      out.text(SCREEN, SCREEN_ORIGIN, meeting.kind, col, Math.round(mx - 10), barY - 16, 1);
    }
  }

  for (const change of region.store.all()) {
    if (change.at >= dayStart && change.at <= dayEnd) {
      const cx = xOfMoment(change.at);
      out.mark(SCREEN, cx, barY, 0, 0xff40f0d0, 6, 3, Shape.square);
    }
  }

  const nowX = leftX + dayShare * spanX;
  out.line(SCREEN, [nowX, barY - 9, 0], [nowX, barY + 9, 0], TIMELINE_NOW_COLOUR);
  out.mark(SCREEN, nowX, barY, 0, TIMELINE_NOW_COLOUR, 7, 3, Shape.diamond);

  if (writeWords) {
    const hour = Math.floor(dayShare * Number(grid.daySteps / SECOND) / 3600);
    out.text(SCREEN, SCREEN_ORIGIN, `year ${book.year} day ${day - grid.firstDay(book.year)} ${hour}h`, TIMELINE_NOW_COLOUR, leftX, barY - 28, 1);
  }
}
