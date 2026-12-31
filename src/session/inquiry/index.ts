import type { BareAnswer, BareRequest, Inquiry } from '../../engine/render/frame/choice';
import { existingWork } from '../../engine/run/jobs/index';
import { markPixels, type MarkInquiry } from './mark-pixels';
import { picked, pixelCandidates } from './pick';
import { galaxyAt, widestGalaxy } from './galaxy';
import { catalogueAddress } from '../galaxy/scene';
import { startOf } from '../galaxy/start';
import { nebulaAt } from './nebula';
import { asksHere, asksJobs, asksTogether, type Asks } from '../plug/asks';
import type { BareSelection } from '../selection';

export function inquiry(selection: BareSelection, request: BareRequest, ask: Inquiry) {
  if (ask.of === 'late') {
    if (ask.restart) existingWork()?.restartTimeline();
    return async (result: BareAnswer) => waiting(selection, result);
  }
  if (ask.of === 'asks') return asked;
  if (ask.of === 'galaxy-address') return async () => {
    const address = catalogueAddress(ask.address);
    return address.ok ? await selection.around.axesAt(address.value) : address;
  };
  if (ask.of === 'nebula') return () => nebulaAt(selection.worlds?.universe, ask);
  if (ask.of === 'galaxy-near') return () => selection.around.nearest({ start: startOf(ask.start), fromMpc: [...ask.fromMpc] });
  const out = selection.out;
  out.owners = new Map();
  out.beside = [];
  return async (result: BareAnswer) => {
    const told = ask.of === 'pixel' ? pixelCandidates(selection.out, result.reading, request, ask.at) :
      ask.of === 'galaxy' ? ask.at ? galaxyAt(selection, request, result.reading, ask.at) : widestGalaxy(selection, request, result.reading) :
      'marks' in ask ? markPixels(selection, request, result.reading, (ask as MarkInquiry).marks) :
      await picked(selection, request, result.reading, ask);
    out.owners = undefined;
    out.beside = undefined;
    return told;
  };
}

async function asked(): Promise<Asks[]> {
  const crew = await existingWork()?.each(asksJobs, 'list') as { asks: Asks[] }[] | undefined;
  return asksTogether([asksHere(), ...crew?.map(({ asks }) => asks) ?? []]);
}

function waiting(selection: BareSelection, { reading }: BareAnswer) {
  const work = existingWork();
  const groups = new Map<string, number>();
  for (const name of reading.late) {
    const group = name.replace(/(\/\d+)+$/, '').replace(/ \d+$/, '');
    groups.set(group, (groups.get(group) ?? 0) + 1);
  }
  return {
    late: [...groups].map(([what, count]) => ({ what, count })),
    jobs: [
      ...selection.ground?.opening ?? [],
      ...[...work?.wishes() ?? []].map(({ data, key, ...wish }) => ({ ...wish, about: key.slice(0, 120) })),
    ],
    failing: work?.retries ?? [],
    overBudget: reading.over,
    leftOut: reading.leftOut ?? 0,
    globesWaiting: selection.ground?.waiting ?? false,
    queue: work?.status(),
    arrival: work?.arrival(),
    standing: standing(selection),
    landings: selection.ground?.landings,
    grounds: selection.ground?.standingFrom,
    faults: reading.faults,
  };
}
function standing({ ground, around }: BareSelection) {
  return {
    ground: { ready: ground?.patches ?? 0, coarse: (ground?.late ?? 0) - (ground?.unmade ?? 0), missing: (ground?.unmade ?? 0) + (ground?.waiting ?? 0), withoutDetail: ground?.sheets ?? 0 },
    galaxies: around.standing,
  };
}
export type Waiting = ReturnType<typeof waiting>;
