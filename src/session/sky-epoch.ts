import { NEAR_MPC } from '../universe/companions';
import type { FirstSky } from '../universe/first-sky';
import { Found } from '../universe/found';
import type { Cone, Place } from '../universe/interface';
import type { Now } from '../universe/now';
import type { Pool } from '../universe/pool';
import { between, type Seen } from '../universe/sky';
import type { SkySettings } from '../universe/sky-budget';
import { Picture } from './sky-picture';
import { SkySearch } from './sky-search';

export class SkyEpoch {
  readonly survey: SkySearch;
  readonly picture = new Picture();
  store!: Found;
  private closed = false;
  private nearby = false;

  constructor(readonly now: Now, private readonly pool: Pool, settings: SkySettings,
    private readonly change: (s: Seen) => Seen, private readonly dirty: () => void,
    private readonly fail: (why: string) => void, private readonly requested: () => Now) {
    this.survey = new SkySearch(pool, settings, now, change, dirty, fail, () => this.current);
  }
  private get current() { return !this.closed && this.now === this.requested(); }
  private failed = (error: unknown) => {
    if (!this.current) return;
    this.fail(error instanceof Error ? error.message : String(error));
    this.dirty();
  };
  close() { this.closed = true; this.survey.close(); }
  begin(place: Place, shipped?: Promise<FirstSky> | null) {
    this.store = new Found(place);
    this.companions(place);
    shipped?.then(sky => {
      if (this.current) this.survey.give(this.store, sky);
    }).catch(this.failed);
  }
  companions(place: Place) {
    const cone: Cone = { etaNow: this.now.eta, s: 1, origin: place, apex: place, axis: [0, 0, 1], cosHalf: -1,
      chi: [0, NEAR_MPC / this.now.a], cut: { magnitude: Infinity } };
    this.pool.look(cone).then(entries => {
      if (!this.current) return;
      this.store.add(entries, between(this.store.from, place), this.change, 'companions');
      this.nearby = true;
      this.dirty();
    }).catch(this.failed);
  }
  ready(enabled: boolean) {
    return this.survey.ready || this.nearby && (!enabled || this.survey.limited);
  }
}
