import { reportRecord } from './records';
import { profileMs } from '../../core/tape/profile';
import { PC_PER_KM, type Frame } from '../../core/physics/frames/coordinates';
import type { Galaxies, OpenGalaxy } from '../../engine/render/level/galaxies';
import { FlatFirstStars, FlatStars } from '../../engine/render/debug-picture/stars';
import { firstStars, galaxyJobs, madeGalaxy, type FirstStars, type GalaxyAsk, type GalaxyMade } from '../../engine/render/web/galaxy-work';
import type { Jobs } from '../../engine/run/jobs/queue';
import { Setbacks } from '../../engine/run/jobs/setbacks';
import type { WebTree } from '../../engine/render/web/tree';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import { isComposed } from '../../makers/cosmos/galaxy/scene/galaxy-spec';
import { addressRow, keyOf, type Sky } from '../../universe/catalogue';
import type { Address } from '../../universe/interface';
import { galaxyIn } from '../galaxy/frame';
import { addressOf } from '../galaxy/scene';
import { STELLAR_RADIUS } from '../../engine/render/debug-picture/view';

const KEPT = 16, KEPT_FIRST = 600;
const WHOLE_PX = 100;
const LEFT = 30;

interface Held extends OpenGalaxy { params: ProceduralGalaxyParams; seen: number; radiusPx: number; came?: FirstStars; made?: GalaxyMade; asked?: AbortController }

export class OpenGalaxies implements Galaxies {
  private readonly held = new Map<string, Held>();
  private readonly wanted = new Map<string, { address: Address; radiusPx: number }>();
  private picture = 0;
  private own?: string;
  private readonly setbacks = new Setbacks();
  constructor(private readonly sky: Sky, readonly root: Frame, public jobs?: Jobs, private readonly wake = () => {}, private readonly nowMs = profileMs) {}

  begin(own?: string) { this.picture++; this.wanted.clear(); this.own = own; }

  axes(key: string) {
    const held = this.held.get(key);
    if (held) return { frame: held.frame, params: held.params };
    const found = galaxyIn(this.sky, this.root, addressOf(key));
    if (!found.ok) { reportRecord(found.error); return null; }
    const { frame, params } = found.value;
    return { frame, params };
  }

  open(tree: WebTree, number: number, radiusPx: number): OpenGalaxy | undefined {
    const row = tree.addressOf(number);
    if (!row) return;
    const address = addressRow({ address: row }, 0), key = keyOf(address), one = this.held.get(key);
    if (!one) { this.wanted.set(key, { address, radiusPx }); return; }
    one.seen = this.picture;
    one.radiusPx = radiusPx;
    return one;
  }

  get waiting() { return this.wanted.size + [...this.held.values()].filter(g => this.lacks(g)).length; }
  private lacks(g: Held) { return g.seen === this.picture && !isComposed(g.params) && (!g.first || !g.stars && (g.radiusPx > WHOLE_PX || g.address === this.own)); }
  get faults() { return this.setbacks.told; }

  make(ms: number): boolean {
    const until = this.nowMs() + ms, asked = [...this.wanted].sort(([, a], [, b]) => b.radiusPx - a.radiusPx);
    let made = false;
    for (const [key, { address, radiusPx }] of asked) {
      if (made && this.nowMs() > until) return true;
      const found = galaxyIn(this.sky, this.root, address);
      if (!found.ok) { reportRecord(found.error); this.wanted.delete(key); continue; }
      const { params, frame } = found.value;
      this.held.set(key, { address: key, frame, params, radiusM: STELLAR_RADIUS * frame.unitPc * 1000 / PC_PER_KM, seen: this.picture, radiusPx });
      this.wanted.delete(key);
      made = true;
    }
    for (const g of [...this.held.values()].filter(g => this.lacks(g) && !this.setbacks.waits(g.address)).sort((a, b) => b.radiusPx - a.radiusPx)) {
      if (made && this.nowMs() > until) return true;
      const job = g.first ? 'made' : 'first';
      if (this.jobs && !(g.first ? g.made : g.came)) { this.ask(g, job, this.jobs); continue; }
      if (job === 'first') g.first = new FlatFirstStars((g.came ?? firstStars(g.params)).places);
      else g.stars = new FlatStars(g.frame, g.made ?? madeGalaxy(g.params));
      g.came = g.made = undefined;
      made = true;
    }
    for (const g of this.held.values()) if (g.asked && g.seen < this.picture - LEFT) { g.asked.abort(); g.asked = undefined; }
    this.forget(g => !!g.stars, KEPT, g => { g.stars = undefined; });
    this.forget(() => true, KEPT_FIRST, g => { this.held.delete(g.address); });
    return made;
  }

  private forget(has: (g: Held) => boolean, most: number, drop: (g: Held) => void) {
    const all = [...this.held.values()].filter(has).sort((a, b) => a.seen - b.seen);
    for (const g of all.slice(0, Math.max(0, all.length - most))) if (g.seen < this.picture && !g.asked) drop(g);
  }

  private ask(g: Held, job: 'first' | 'made', jobs: Jobs) {
    if (g.asked) return;
    const asked = g.asked = new AbortController();
    jobs.request<FirstStars | GalaxyMade>(galaxyJobs, job, { address: g.address, params: g.params } satisfies GalaxyAsk, 'going', asked.signal, () => g.radiusPx).then(made => {
      if ('places' in made) g.came = made; else g.made = made;
      g.asked = undefined; this.setbacks.over(g.address); this.wake();
    }, (why: unknown) => {
      if (asked.signal.aborted) return;
      g.asked = undefined;
      this.setbacks.add(g.address, String(why), this.wake);
      this.wake();
    });
  }
}
