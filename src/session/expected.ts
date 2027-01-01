import { atPlace } from '../engine/run/fields/addressed';
import { work } from '../engine/run/jobs/index';
import { placeKey, placeParts, type PlaceKey } from '../universe/address/place-key';
import type { BareSession } from './index';
import { heard } from '../core/workers/spawn';
import type { Plug } from './plug/contract';

const expecting: Plug = { id: 'expected-places', name: 'Places expected', ticket: 'first-load', reads: ['world-land'] };
// source: OURS, more than a page of results is no expectation any more
const MOST = 16;

// source: OURS, a charter takes the better part of what an arrival waits for, so the worlds that a person is likely to choose have theirs made and kept while nothing in view wants a hand
export class ExpectedPlaces {
  private waiting: PlaceKey[] = [];
  private readonly done = new Set<PlaceKey>();
  private making?: PlaceKey;
  private inView: ReadonlySet<PlaceKey> = new Set();
  constructor(private readonly visit: Pick<BareSession, 'faces' | 'clock'>) {}

  expect(addresses: readonly string[], inView = false) {
    const worlds = addresses.flatMap(address => {
      const parts = placeParts(address);
      return parts.ok && parts.value.star && parts.value.body ? [placeKey({ galaxy: parts.value.galaxy, star: parts.value.star, body: parts.value.body })] : [];
    });
    if (inView) this.inView = new Set(worlds);
    this.waiting = [...new Set([...worlds, ...this.waiting])].filter(world => world !== this.making && !this.done.has(world)).slice(0, MOST);
    if (this.waiting.length && !this.making) heard(this.make(), 'Making expected worlds ahead');
  }

  private async make() {
    for (let world = this.waiting.shift(); world; world = this.waiting.shift()) {
      this.making = world;
      const jobs = work(), undo = this.inView.has(world) ? undefined : jobs.expect(world);
      try {
        const { take } = await this.visit.faces(), land = await atPlace(take(expecting), 'world-land', { address: world, moment: this.visit.clock.now });
        const surface = land.ok ? land.value.recipe : undefined, planet = surface?.land.planet;
        if (surface && planet && !planet.giant && !surface.land.made) await (await import('../kinds/land/planet/requests')).charterOf(jobs, planet, surface.radiusM, 'chosen');
        this.done.add(world);
      } finally {
        undo?.();
        this.making = undefined;
      }
    }
  }
}
