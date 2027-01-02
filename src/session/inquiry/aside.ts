import { existingWork } from '../../engine/run/jobs/index';
import { startTimes } from '../../core/tape/start';
import { profileMs } from '../../core/tape/profile';
import { tellWaits, watchWaits } from '../../core/tape/waits';
import { tellPieces, watchPieces } from '../../core/tape/pieces-watch';
import type { AsideAsk } from '../../engine/render/frame/aside';
import type { FrameReading } from '../../engine/render/level/world';
import type { BareSelection } from '../selection';
import { heldFor } from './follow/held';
import { surveyed } from './survey/index';

export function answerAside(selection: BareSelection, ask: AsideAsk, reading: FrameReading | undefined = selection.reading) {
  if (ask.of === 'held') return heldFor(selection, ask, reading);
  if (ask.of === 'late' && ask.restart) { existingWork()?.restartTimeline(ask.spans); watchWaits(); watchPieces(); selection.longPieces.clear(); }
  if (!reading) return null;
  return ask.of === 'survey' ? surveyed(selection, reading) : ask.of === 'late' && ask.brief ? stands(selection, reading) : waiting(selection, reading);
}

// source: an arrival on the twin (1 January 2027), a list of all that waits took the worker of the pictures .1 s, four times a second; a sample needs only what stands
function stands(selection: BareSelection, reading: FrameReading) {
  const groups = new Map<string, number>();
  for (const name of reading.late) {
    const group = name.replace(/(\/\d+)+$/, '').replace(/ \d+$/, '');
    groups.set(group, (groups.get(group) ?? 0) + 1);
  }
  return { late: [...groups].map(([what, count]) => ({ what, count })), standing: standing(selection), grounds: selection.ground?.standingFrom };
}

function waiting(selection: BareSelection, reading: FrameReading) {
  const work = existingWork();
  return {
    ...stands(selection, reading),
    jobs: [
      ...selection.ground?.opening ?? [],
      ...[...work?.wishes() ?? []].map(({ data, key, ...wish }) => ({ ...wish, about: key.slice(0, 120) })),
    ],
    failing: work?.retries ?? [],
    refused: { list: work?.refusals.list ?? [], dropped: work?.refusals.dropped ?? 0 },
    ground: selection.ground?.retries ?? [],
    names: reading.late,
    overBudget: reading.over,
    leftOut: reading.leftOut ?? 0,
    room: selection.worlds?.room,
    homes: selection.homes.moves,
    nowMs: profileMs(),
    marks: startTimes(), startedMs: performance.timeOrigin,
    globesWaiting: selection.ground?.waiting ?? false,
    queue: work?.status(),
    arrival: work?.arrival(),
    waits: tellWaits(),
    pieces: tellPieces(),
    landings: selection.ground?.landings,
    longPieces: [...selection.longPieces].map(([what, row]) => ({ what, ...row })).sort((a, b) => b.mostMs - a.mostMs),
    faults: reading.faults,
  };
}
function standing({ ground, around }: BareSelection) {
  return {
    ground: { ready: ground?.patches ?? 0, coarse: (ground?.late ?? 0) - (ground?.unmade ?? 0), missing: (ground?.unmade ?? 0) + (ground?.waiting ?? 0), withoutDetail: ground?.sheets ?? 0, waitForRoom: ground?.roomWaits },
    galaxies: around.standing,
  };
}
export type Waiting = ReturnType<typeof waiting>;
