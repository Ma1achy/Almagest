import { NEAR_MPC } from '../../universe/catalogue/companions';
import type { FirstSky } from '../../universe/sky/opening';
import { Found } from '../../universe/catalogue/light/found';
import type { Cone, Place } from '../../universe/interface';
import type { Now } from '../../universe/time/now';
import type { Pool } from '../../universe/web/pool';
import { between, type Seen } from '../../universe/sky/index';
import type { SkySettings } from '../../universe/sky/budget';
import type { SkyFlow } from './flow';
import { Picture } from './picture';
import { SkySearch } from './search';

export class SkyEpoch {
  readonly survey: SkySearch;
  readonly picture = new Picture();
  store!: Found;
  private closed = false;
  private nearby = false;

  constructor(readonly now: Now, private readonly pool: Pool, settings: SkySettings, flow: SkyFlow,
    change: ((s: Seen) => Seen) | undefined, private readonly dirty: () => void,
    private readonly fail: (why: string) => void, private readonly requested: () => Now,
    private readonly kept: <T extends object>(key: unknown, make: () => Promise<T>) => Promise<T> = (_, make) => make(),
    mean?: (magnitude: number) => Promise<Float32Array>) {
    this.survey = new SkySearch(pool, settings, now, change, dirty, fail, () => this.current, flow, mean);
  }
  private get current() { return !this.closed && this.now === this.requested(); }
  private failed = (error: unknown) => {
    if (!this.current) return;
    this.fail(error instanceof Error ? error.message : String(error));
    this.dirty();
  };
  scheduleMarkers = (work: Generator) => {
    if (!this.closed) this.survey.flow.enqueue(work, this);
  };
  close() {
    this.closed = true;
    this.survey.close();
    this.survey.flow.discard(this);
  }
  begin(place: Place, shipped?: Promise<FirstSky | undefined> | null) {
    this.store = new Found(place, this.survey.flow.nowMs);
    this.companions(place);
    shipped?.then(sky => {
      if (this.current && sky) this.survey.give(this.store, sky);
    }).catch(this.failed);
  }
  companions(place: Place) {
    const cone: Cone = { etaNow: this.now.eta, s: 1, origin: place, apex: place, axis: [0, 0, 1], cosHalf: -1,
      chi: [0, NEAR_MPC / this.now.a], cut: { magnitude: Infinity } };
    this.kept(['companions', this.now.eta, cone], () => this.pool.look(cone)).then(entries => {
      if (!this.current) return;
      this.survey.neighbours(this.store, entries, between(this.store.from, place), () => { this.nearby = true; });
    }).catch(this.failed);
  }
  ready(enabled: boolean) {
    return this.survey.ready || this.nearby && (!enabled || this.survey.limited);
  }
}
