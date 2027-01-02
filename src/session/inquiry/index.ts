import type { BareAnswer, BareRequest, Inquiry } from '../../engine/render/frame/choice';
import { existingWork } from '../../engine/run/jobs/index';
import { answerAside } from './aside';
import { markPixels, type MarkInquiry } from './mark-pixels';
import { picked, pixelCandidates } from './pick';
import { galaxyAt, widestGalaxy } from './galaxy';
import { catalogueAddress } from '../../universe/catalogue/address';
import { startOf } from '../../universe/starts';
import { asksHere, asksJobs, asksTogether, type Asks } from '../../engine/run/fields/asks';
import type { BareSelection } from '../selection';

export function askedAlone(selection: BareSelection, ask: Inquiry): ((result: BareAnswer) => Promise<unknown>) | undefined {
  if (ask.of === 'late' || ask.of === 'survey' || ask.of === 'held') return async ({ reading }: BareAnswer) => answerAside(selection, ask, reading);
  if (ask.of === 'asks') return asked;
  if (ask.of === 'galaxy-address') return async () => {
    const address = catalogueAddress(ask.address);
    return address.ok ? await selection.around.axesAt(address.value) : address;
  };
  if (ask.of === 'nebula') {
    const universe = selection.worlds?.universe;
    return async () => (await import('./nebula')).nebulaAt(universe, ask);
  }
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
