import { failed, succeeded, type Result } from '../../core/result';
import { profileMs } from '../../core/tape/profile';
import { PC_PER_KM, type Frame } from '../../core/physics/frames/coordinates';
import type { Galaxies, OpenGalaxy } from '../../engine/render/level/galaxies';
import { FlatFirstStars, FlatStars } from '../../engine/render/debug-picture/stars';
import { firstStars, galaxyJobs, madeGalaxy, type FirstStars, type GalaxyAsk, type GalaxyMade } from '../../engine/render/web/galaxy-work';
import type { Jobs } from '../../engine/run/jobs/queue';
import { Setbacks } from '../../engine/run/jobs/setbacks';
import type { WebTree } from '../../engine/render/web/tree';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import { addressRow, keyOf, webTileOf, type Sky } from '../../universe/catalogue';
import type { Address, LatticeCell, Place, RecordFault } from '../../universe/interface';
import { TODAY, type Now } from '../../universe/time/now';
import { galaxyIn } from '../galaxy/frame';
import { addressOf } from '../galaxy/scene';
import { STELLAR_RADIUS } from '../../engine/render/debug-picture/view';

const KEPT = 16, KEPT_FIRST = 600;
const WHOLE_PX = 100;
const LEFT = 30;

interface Held extends OpenGalaxy { params: ProceduralGalaxyParams; epoch: number; arrivalEtaMpc: number; observation: string; tile?: LatticeCell; seen: number; radiusPx: number; came?: FirstStars; made?: GalaxyMade; asked?: AbortController }

export class OpenGalaxies implements Galaxies {
  private readonly held = new Map<string, Held>();
  private readonly before = new Map<string, Held>();
  private readonly wanted = new Map<string, { address: Address; radiusPx: number }>();
  private picture = 0;
  private own?: string;
  private readonly missing = new Map<string, RecordFault>();
  private readonly setbacks = new Setbacks();
  private observer?: Place;
  private observation = '';
  constructor(private readonly sky: Sky, readonly root: Frame, public jobs?: Jobs, private readonly wake = () => {}, private readonly nowMs = profileMs, private now: Now = TODAY) {}

  get epoch() { return this.now.eta; }

  useEpoch(now: Now, observer?: Place) {
    const key = observer ? JSON.stringify([observer.cell, observer.offset]) : '';
    if (key !== this.observation) {
      this.observer = observer;
      this.observation = key;
      this.missing.clear();
    }
    if (this.epoch === now.eta) return;
    this.cancelWork();
    this.now = now;
    for (const key of this.held.keys()) {
      const shown = this.shown(key);
      if (shown?.first || shown?.stars) this.before.set(key, shown);
    }
    this.held.clear();
    this.missing.clear();
  }

  cancelWork() {
    for (const galaxy of this.held.values()) {
      galaxy.asked?.abort();
      galaxy.asked = undefined;
    }
    this.wanted.clear();
    this.setbacks.clear();
  }

  begin(own?: string) {
    this.picture++;
    this.wanted.clear();
    this.own = own;
    for (const [key, { seen }] of this.before) if (seen < this.picture - LEFT) this.before.delete(key);
  }

  private load(address: Address): Result<Held, RecordFault> {
    const key = keyOf(address), held = this.held.get(key);
    if (held?.observation === this.observation) return succeeded(held);
    const fault = this.missing.get(key);
    if (fault) return failed(fault);
    const found = galaxyIn(this.sky, this.root, address, this.now, this.observer);
    if (!found.ok) { this.rememberFault(key, found.error); return found; }
    const { frame, params, record } = found.value;
    if (held?.epoch === record.eta) { held.observation = this.observation; return succeeded(held); }
    if (held) {
      held.asked?.abort();
      const shown = this.shown(key);
      if (shown?.first || shown?.stars) this.before.set(key, shown);
    }
    return succeeded(this.hold(frame, params, 0, webTileOf(record.address, record.galaxy.halo), record.eta));
  }

  axesAt(address: Address) {
    const found = this.load(address);
    if (!found.ok) return found;
    const { frame, params } = found.value;
    return succeeded({ frame, params, epoch: found.value.epoch });
  }

  axes(key: string) {
    const galaxy = this.shown(key);
    if (galaxy) return { frame: galaxy.frame, params: galaxy.params };
    const axes = this.axesAt(addressOf(key));
    return axes.ok ? axes.value : null;
  }

  prepare(key: string, radiusPx?: number) {
    const axes = this.axesAt(addressOf(key));
    if (axes.ok && radiusPx !== undefined) {
      const galaxy = this.held.get(key)!;
      galaxy.seen = this.picture + 1;
      galaxy.radiusPx = radiusPx;
      const shown = this.shown(key)!;
      if (shown === galaxy) this.before.delete(key);
      else shown.seen = this.picture + 1;
    }
    return axes;
  }

  shown(key: string) {
    const one = this.held.get(key), old = this.before.get(key);
    return old && (!one || !one.stars && (old.stars || !one.first)) ? old : one;
  }

  open(tree: WebTree, number: number, radiusPx: number): OpenGalaxy | undefined {
    const row = tree.addressOf(number);
    if (!row) return;
    const address = addressRow({ address: row }, 0), key = keyOf(address), one = this.held.get(key);
    const shown = this.shown(key);
    if (shown) shown.seen = this.picture;
    if (one) { one.seen = this.picture; one.radiusPx = radiusPx; }
    if (one?.observation !== this.observation && !this.missing.has(key)) this.wanted.set(key, { address, radiusPx });
    if (shown === one) this.before.delete(key);
    return shown;
  }

  get waiting() { return this.wanted.size + [...this.held.values()].filter(g => this.lacks(g)).length; }
  private lacks(g: Held) { return g.seen === this.picture && (!g.first || !g.stars && (g.radiusPx > WHOLE_PX || g.address === this.own)); }
  get faults() { return [...this.setbacks.told, ...[...this.missing].filter(([key, fault]) => key !== this.own && fault.kind !== 'merged').map(([, fault]) => fault.message)]; }
  private rememberFault(key: string, error: RecordFault) {
    this.before.delete(key);
    this.held.get(key)?.asked?.abort();
    this.held.delete(key);
    this.missing.set(key, error);
  }

  hold(frame: Frame, params: ProceduralGalaxyParams, radiusPx = 0, tile?: LatticeCell, etaMpc = this.epoch) {
    const address = frame.id, radiusM = STELLAR_RADIUS * frame.unitPc * 1000 / PC_PER_KM;
    const galaxy: Held = { address, frame, params, radiusM, seen: this.picture, radiusPx, tile, epoch: etaMpc, arrivalEtaMpc: this.epoch, observation: this.observation };
    this.held.set(address, galaxy);
    return galaxy;
  }

  make(ms: number): boolean {
    const until = this.nowMs() + ms, asked = [...this.wanted].sort(([, a], [, b]) => b.radiusPx - a.radiusPx);
    let made = false;
    for (const [key, { address, radiusPx }] of asked) {
      if (made && this.nowMs() > until) return true;
      const found = this.load(address);
      if (found.ok) found.value.radiusPx = radiusPx;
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
    const reason = this.before.get(g.address)?.seen === this.picture ? 'screen' : 'going';
    jobs.request<FirstStars | GalaxyMade>(galaxyJobs, job, { address: g.address, params: g.params, epoch: this.sky.key + '@' + g.epoch } satisfies GalaxyAsk, reason, asked.signal, () => g.radiusPx).then(made => {
      if (asked.signal.aborted) return;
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
