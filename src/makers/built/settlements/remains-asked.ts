import { failed, succeeded } from '../../../core/result';
import type { Answer, Take } from '../../../universe/address/faces';
import type { Moment } from '../../../universe/time/clock';
import { formerTownAt } from './ruin';
import { elapsedYearsBetween } from './units';

interface RemainsAsk {
  readonly args: readonly string[];
  readonly address: string | null;
  readonly flags: Readonly<Record<string, string>>;
  readonly moment: Moment;
  readonly take: Take;
}

export async function remainsAsked({ args, address, flags, moment, take }: RemainsAsk): Promise<Answer<unknown>> {
  const worldAddress = flags.address ?? address, siteAddress = args[1];
  const count = flags.many === undefined ? 8 : Number(flags.many);
  if (!worldAddress || !siteAddress || !Number.isSafeInteger(count) || count < 0) {
    return failed({ kind: 'outside-law', law: 'settlement remains', says: 'Give a world, a ruined site and a whole nonnegative building count.' });
  }
  const face = await take('peoples');
  if (!face.ok) return face;
  const place = await face.value.of({ address: worldAddress, moment });
  if (!place.ok) return place;
  const world = await place.value.world?.();
  if (!world) return failed({ kind: 'part-not-in-yet', what: 'dated settlement plans' });
  if (!world.ok) return world;
  const former = formerTownAt(world.value, siteAddress);
  if (!former) return failed({ kind: 'nothing-there', address: siteAddress, what: 'a ruined settlement at this date' });
  const { town, ruin, abandoned } = former;
  const plots = town.plots.slice(0, count);
  const buildings = [];
  if (plots.length) {
    const maker = await take('buildings');
    if (!maker.ok) return maker;
    for (const plot of plots) {
      const reading = await maker.value.of({ address: plot.building.id, moment });
      if (!reading.ok) {
        buildings.push({ address: plot.building.id, reason: reading.error });
        continue;
      }
      const { design, wallStuff, wet, repairShare, losses, fallenStones, regrowth, interiorFault } = reading.value;
      buildings.push({ address: plot.building.id, design, wallStuff, wet, repairShare, losses, fallenStones, regrowth, interiorFault });
    }
  }
  return succeeded({
    address: siteAddress, abandoned: String(abandoned), yearsAbandoned: elapsedYearsBetween(moment, abandoned),
    why: ruin.why, formerPlots: town.plots.length, buildings,
    strata: { kind: 'part-not-in-yet', what: 'dated layers and reused materials beneath the site' },
  });
}
