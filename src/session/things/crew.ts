import { work } from '../../engine/run/jobs/index';
import type { OpenWorld, WorldHost } from '../../engine/render/level/open-world';
import { censusWorld } from './census-world';
import { FlatThings } from './index';

export function pageThings(host: WorldHost): OpenWorld {
  const things = new FlatThings(work(), host.wake);
  const census = censusWorld(host);
  return {
    roots: [...things.roots, ...census.roots],
    begin(request) { things.begin(request); census.begin?.(request); },
    levels: ask => ({ ...things.levels(ask), ...census.levels(ask) }),
    about: address => census.about?.(address) ?? things.about(address),
    get count() { return things.count; },
    get room() { return things.room; },
    get leftOut() { return things.solids.numbers.dropped; },
    get faults() { return [...things.faults, ...census.faults ?? []]; },
    held: things,
  };
}
