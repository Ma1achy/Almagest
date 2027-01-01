import type { BareAnswer, BareRequest, Inquiry } from '../../engine/render/frame/choice';
import { existingWork } from '../../engine/run/jobs/index';
import { profileMs } from '../../core/tape/profile';
import { tellWaits, watchWaits } from '../../core/tape/waits';
import { markPixels, type MarkInquiry } from './mark-pixels';
import { picked, pixelCandidates } from './pick';
import { galaxyAt, widestGalaxy } from './galaxy';
import { catalogueAddress } from '../galaxy/scene';
import { startOf } from '../../universe/starts';
import { nebulaAt } from './nebula';
import { heldFor } from './follow/held';
import type { AsideAsk } from '../../engine/render/frame/aside';
import type { FrameReading } from '../../engine/render/level/world';
import { surveyed } from './survey/index';
import { asksHere, asksJobs, asksTogether, type Asks } from '../../engine/run/fields/asks';
import type { BareSelection } from '../selection';

export function askedAlone(selection: BareSelection, ask: Inquiry): ((result: BareAnswer) => Promise<unknown>) | undefined {
  if (ask.of === 'late' || ask.of === 'survey' || ask.of === 'held') return async ({ reading }: BareAnswer) => answerAside(selection, ask, reading);
  if (ask.of === 'asks') return asked;
  if (ask.of === 'galaxy-address') return async () => {
    const address = catalogueAddress(ask.address);
    return address.ok ? await selection.around.axesAt(address.value) : address;
  };
  if (ask.of === 'nebula') return () => nebulaAt(selection.worlds?.universe, ask);
  if (ask.of === 'galaxy-near') return () => selection.around.nearest({ start: startOf(ask.start), fromMpc: [...ask.fromMpc] });
}

export function inquiry(selection: BareSelection, request: BareRequest, ask: Inquiry) {
  const alone = askedAlone(selection, ask);
  if (alone) return alone;
  const out = selection.out;
  out.owners = new Map();
  out.beside = [];
  return async (result: BareAnswer) => {
    const told = ask.of === 'pixel' ? pixelCandidates(selection.out, result.reading, request, ask.at) :
      ask.of === 'galaxy' ? ask.at ? galaxyAt(selection, request, result.reading, ask.at) : widestGalaxy(selection, request, result.reading) :
      'marks' in ask ? markPixels(selection, request, result.reading, (ask as MarkInquiry).marks) :
      await picked(selection, request, result.reading, ask as Extract<Inquiry, { of: 'what' }>);
    out.owners = undefined;
    out.beside = undefined;
    return told;
  };
}

async function asked(): Promise<Asks[]> {
  const crew = await existingWork()?.each(asksJobs, 'list') as { asks: Asks[] }[] | undefined;
  return asksTogether([asksHere(), ...crew?.map(({ asks }) => asks) ?? []]);
}

export function answerAside(selection: BareSelection, ask: AsideAsk, reading: FrameReading | undefined = selection.reading) {
  if (ask.of === 'held') return heldFor(selection, ask, reading);
  if (ask.of === 'late' && ask.restart) { existingWork()?.restartTimeline(ask.spans); watchWaits(); selection.longPieces.clear(); }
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
    globesWaiting: selection.ground?.waiting ?? false,
    queue: work?.status(),
    arrival: work?.arrival(),
    waits: tellWaits(),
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
