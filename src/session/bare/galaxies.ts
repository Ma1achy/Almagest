import { PC_PER_KM, type Frame } from '../../core/frames';
import type { Galaxies, OpenGalaxy } from '../../engine/level-galaxies';
import { FlatFirstStars, FlatStars } from '../../engine/flat-stars';
import { firstStars, galaxyJobs, madeGalaxy, type FirstStars, type GalaxyAsk, type GalaxyMade } from '../../engine/galaxy-work';
import type { Jobs } from '../../engine/jobs';
import type { WebTree } from '../../engine/web-tree';
import type { ProceduralGalaxyParams } from '../../makers/galaxy/types';
import { isComposed } from '../../makers/galaxy/scene/galaxy-spec';
import { addressRow, keyOf, type Sky } from '../../universe/catalogue';
import type { Address } from '../../universe/interface';
import { galaxyIn } from '../galaxy-frame';

/** Radius that holds nearly all of a galaxy's stars, in lengths of its own frame. source: makers/galaxy camera-starfield, whose discs end at 4.4 */
const STARS_R = 4.4;
/** Galaxies that are kept whole, and with their first stars, 48 kB each: the longest unseen goes first, and none that is in the picture. */
const KEPT = 16, KEPT_FIRST = 600;
/** Wider than this on the picture, px, a galaxy is made whole: some way before its first stars are all there. */
const WHOLE_PX = 100;
/** Pictures without it until a galaxy is no longer asked for. */
const LEFT = 30;

interface Held extends OpenGalaxy { params: ProceduralGalaxyParams; seen: number; radiusPx: number; came?: FirstStars; made?: GalaxyMade; asked?: AbortController; error?: string }

/** Makes the galaxies of a universe as the picture asks for them, the largest on it first. */
export class OpenGalaxies implements Galaxies {
  private readonly held = new Map<string, Held>();
  private readonly keys = new WeakMap<WebTree, (string | undefined)[]>();
  private readonly wanted = new Map<string, { address: Address; radiusPx: number }>();
  private picture = 0;
  /** `jobs`: who works galaxies out; without them they are made here. `wake`: one has come. */
  constructor(private readonly sky: Sky, readonly root: Frame, private readonly jobs?: Jobs, private readonly wake = () => {}) {}

  begin() { this.picture++; this.wanted.clear(); }

  open(tree: WebTree, number: number, radiusPx: number): OpenGalaxy | undefined {
    let keys = this.keys.get(tree);
    if (!keys) this.keys.set(tree, keys = []);
    const row = tree.addressOf(number);
    if (!row) return;
    const key = keys[number] ??= keyOf(addressRow({ address: row }, 0)), one = this.held.get(key);
    if (!one) { this.wanted.set(key, { address: addressRow({ address: row }, 0), radiusPx }); return; }
    one.seen = this.picture;
    one.radiusPx = radiusPx;
    return one;
  }

  /** Those of the last picture that wait: for their record, or for their stars. */
  get waiting() { return this.wanted.size + [...this.held.values()].filter(g => this.lacks(g)).length; }
  private lacks(g: Held) { return g.seen === this.picture && !g.error && !isComposed(g.params) && (!g.first || !g.stars && g.radiusPx > WHOLE_PX); }
  /** Why galaxies stay their marks. */
  get faults() { return [...this.held.values()].flatMap(g => g.error ? [g.address + ' — ' + g.error] : []); }

  /** Works for so many ms, and at least on one thing. False: nothing here waits, though makers may be at work. */
  make(ms: number): boolean {
    const until = performance.now() + ms, asked = [...this.wanted].sort(([, a], [, b]) => b.radiusPx - a.radiusPx);
    let made = false;
    for (const [key, { address, radiusPx }] of asked) {
      if (made && performance.now() > until) return true;
      const { params, frame } = galaxyIn(this.sky, this.root, address);
      this.held.set(key, { address: key, frame, params, radiusM: STARS_R * frame.unitPc * 1000 / PC_PER_KM, seen: this.picture, radiusPx });
      this.wanted.delete(key);
      made = true;
    }
    for (const g of [...this.held.values()].filter(g => this.lacks(g)).sort((a, b) => b.radiusPx - a.radiusPx)) {
      if (made && performance.now() > until) return true;
      const job = g.first ? 'made' : 'first';
      if (this.jobs && !(g.first ? g.made : g.came)) { this.ask(g, job, this.jobs); continue; }
      if (job === 'first') g.first = new FlatFirstStars((g.came ?? firstStars(g.params)).places);
      else g.stars = new FlatStars(g.frame, g.made ?? madeGalaxy(g.params));
      g.came = g.made = undefined;
      made = true;
    }
    // What the eye has turned from is not worth a maker's seconds.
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
      g.asked = undefined; this.wake();
    }, (why: unknown) => {
      if (asked.signal.aborted) return;
      g.error = String(why); g.asked = undefined; this.wake();
    });
  }
}
