import { DARK, pictureErrorPx, shareOfWhite, unseenBeside, type PictureNow } from '../../engine/run/level/picture-error';
import { attemptAsync, failed, succeeded, type Result } from '../../core/result';
import { heard } from '../../core/workers/spawn';
import { wishName, type GalaxyWish } from './search';
import { firstGalaxy, type StartFault } from './start';
import { profileMs } from '../../core/tape/profile';
import { PC_PER_KM, type Frame } from '../../core/physics/frames/coordinates';
import type { Galaxies, OpenGalaxy } from '../../engine/render/level/galaxies';
import { WHOLE_PX } from '../../engine/render/level/galaxies';
import { DISC_WM2SR } from '../../engine/render/level/picture-now';
import { FlatFirstStars, FlatStars } from '../../engine/render/debug-picture/points/stars';
import { previewStars, galaxyAsk, galaxyJobs, madeGalaxy, type FirstStars, type GalaxyAsk, type GalaxyMade } from '../../engine/render/web/galaxy-work';
import { jobKey, type Jobs, type Reason } from '../../engine/run/jobs/queue';
import { Setbacks } from '../../engine/run/jobs/setbacks';
import type { GalaxyAxes } from '../../engine/render/frame/choice';
import type { WebTree } from '../../engine/render/web/tree';
import type { ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import { addressRow, keyOf, placeOf, webTileOf, type Sky } from '../../universe/catalogue';
import type { Address, LatticeCell, Place, RecordFault } from '../../universe/interface';
import { NONE, type Common } from '../../universe/common';
import { TODAY, type Now } from '../../universe/time/now';
import { galaxyIn } from '../galaxy/frame';
import type { GalaxyAnswer } from '../workers/catalogue-plan';
import { addressOf } from '../galaxy/address';
import { STELLAR_RADIUS } from '../../engine/render/debug-picture/view';

const KEPT_RECORDS = 600;
// source: as many galaxies as the workers of a laptop make while a flight crosses the last hundred pixels
const MOST_AHEAD = 4;
// source: level/forecast.ts, one and a half times the work of a maker
const LEAD = 1.5;
const RETAIN_MS = galaxyJobs.jobs.made.estimateMs;

export interface QueuedGalaxies {
  readonly key: string;
  read(address: Address, now: Now, observer: Place | undefined, reason: 'screen' | 'frame'): Promise<GalaxyAnswer>;
  seek(wish: GalaxyWish): Promise<Result<Address, StartFault>>;
}

interface Held extends OpenGalaxy { params: ProceduralGalaxyParams; epoch: number; arrivalEtaMpc: number; observation: string; tile?: LatticeCell; seen: number; seenMs: number; radiusPx: number; came?: FirstStars; made?: GalaxyMade; atMs?: number; growth?: number; asked: Partial<Record<GalaxyJob, { abort: AbortController; ahead: boolean }>>; pinned?: boolean }
type GalaxyJob = 'first' | 'made';
const JOBS = ['first', 'made'] as const;
const drop = (g: Held) => { g.stars?.near.destroy(); for (const job of JOBS) { g.asked[job]?.abort.abort(); g.asked[job] = undefined; } };
const busy = (g: Held) => JOBS.some(job => g.asked[job]);

const keyIn = (job: GalaxyJob, ask: GalaxyAsk) => jobKey(galaxyJobs, job, ask);

export class OpenGalaxies implements Galaxies {
  private readonly held = new Map<string, Held>();
  private readonly before = new Map<string, Held>();
  private readonly wanted = new Map<string, { address: Address; radiusPx: number }>();
  private picture = 0;
  shows: PictureNow = DARK;
  stood?: (address: string, etaMpc: number) => void;
  outshone?: (pxPerM: number) => boolean;
  private own?: string;
  private readonly missing = new Map<string, RecordFault>();
  private readonly found = new Map<string, Result<Address, StartFault>>();
  private readonly seeking = new Map<string, Promise<Result<Address, StartFault>>>();
  private readonly setbacks = new Setbacks();
  private observer?: Place;
  private observation = '';
  private readonly reading = new Map<string, Promise<Result<Held, RecordFault>>>();
  constructor(private readonly sky: Sky | QueuedGalaxies, readonly root: Frame, public jobs?: Jobs, private readonly wake = () => {}, private readonly nowMs = profileMs, private now: Now = TODAY, private readonly how: Common = NONE) {}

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
      if (!shown?.first && !shown?.stars) continue;
      // source: OURS, a still picture asks for nothing, however long it stands, and what is in it is seen until the next one
      if (shown.seen === this.picture) shown.seenMs = this.nowMs();
      this.before.set(key, shown);
    }
    this.held.clear();
    this.missing.clear();
  }

  cancelWork() {
    for (const galaxy of this.held.values()) {
      drop(galaxy);
    }
    this.wanted.clear();
    this.setbacks.clear();
  }

  begin(own?: string) {
    this.picture++;
    this.wanted.clear();
    this.own = own;
    const sinceMs = this.nowMs() - RETAIN_MS;
    for (const [key, { seenMs }] of this.before) if (seenMs < sinceMs) this.before.delete(key);
  }

  private load(address: Address): Result<Held, RecordFault> {
    const key = keyOf(address), held = this.held.get(key);
    if (held?.observation === this.observation) return succeeded(held);
    const fault = this.missing.get(key);
    if (fault) return failed(fault);
    if ('read' in this.sky) {
      heard(this.queue(address), 'The galaxy at ' + key);
      return held ? succeeded(held) : failed({ kind: 'record', address, why: 'pending', message: 'Waiting for the galaxy record' });
    }
    return this.takeRecord(key, galaxyIn(this.sky, this.root, address, this.now, this.observer, this.how), this.observation);
  }

  private takeRecord(key: string, found: GalaxyAnswer, observation: string): Result<Held, RecordFault> {
    const held = this.held.get(key);
    if (!found.ok) { this.rememberFault(key, found.error); return found; }
    const { frame, params, record } = found.value;
    if (held?.epoch === record.eta) { held.observation = observation; held.arrivalEtaMpc = this.now.eta; return succeeded(held); }
    if (held) {
      drop(held);
      const shown = this.shown(key);
      if (shown?.first || shown?.stars) this.before.set(key, shown);
    }
    return succeeded(this.hold(frame, params, 0, webTileOf(record.address, record.galaxy.halo), record.eta));
  }

  private queue(address: Address, reason: 'screen' | 'frame' = 'screen') {
    const catalogue = this.sky;
    if (!('read' in catalogue)) return Promise.resolve(this.load(address));
    const key = keyOf(address), now = this.now, observation = this.observation, observer = this.observer;
    const job = `${key}|${now.eta}|${observation}`;
    const waiting = this.reading.get(job);
    if (waiting) return waiting;
    const read = attemptAsync(() => catalogue.read(address, now, observer, reason), cause =>
      ({ kind: 'record', address, why: String(cause), message: 'Could not read the galaxy record. ' + String(cause) } as const)
    ).then((answer): Result<Held, RecordFault> => {
      this.reading.delete(job);
      const found = answer.ok ? answer.value : answer;
      if (now.eta !== this.now.eta || observation !== this.observation) {
        return failed({ kind: 'record', address, why: 'epoch moved', message: 'The eye moved before the galaxy record arrived' } as const);
      }
      const result = this.takeRecord(key, found, observation), wanted = this.wanted.get(key);
      if (result.ok && wanted) {
        result.value.seen = this.picture;
        result.value.seenMs = this.nowMs();
        result.value.radiusPx = wanted.radiusPx;
      }
      this.wake();
      return result;
    });
    this.reading.set(job, read);
    return read;
  }

  async readAxes(address: Address) {
    const held = this.held.get(keyOf(address));
    const found = held?.observation === this.observation ? succeeded(held) : await this.queue(address, 'frame');
    if (!found.ok) return found;
    const { frame, params, epoch } = found.value;
    return succeeded({ frame, params, epoch });
  }

  prepareFrame(key: string, radiusPx?: number): Result<GalaxyAxes & { epoch: number }, RecordFault> | undefined {
    if (!('read' in this.sky)) return this.prepare(key, radiusPx);
    const held = this.held.get(key) ?? this.before.get(key);
    const fault = this.missing.get(key);
    if (fault) return failed(fault);
    if (!held || held.observation !== this.observation || held.arrivalEtaMpc !== this.epoch) heard(this.queue(addressOf(key)), 'The galaxy at ' + key);
    if (!held) return;
    if (radiusPx !== undefined) {
      held.seen = this.picture + 1;
      held.seenMs = this.nowMs();
      held.radiusPx = radiusPx;
    }
    const { frame, params, epoch } = held;
    return succeeded({ frame, params, epoch });
  }

  axesAt(address: Address) {
    const found = this.load(address);
    if (!found.ok) return found;
    const { frame, params } = found.value;
    return succeeded({ frame, params, epoch: found.value.epoch });
  }

  async nearest(wish: GalaxyWish): Promise<Result<GalaxyAxes, StartFault | RecordFault>> {
    const name = wishName(wish);
    const found = this.found.get(name) ?? await (this.seeking.get(name) ?? this.seek(name, wish));
    if (!found.ok) return found;
    const fault = this.missing.get(keyOf(found.value));
    return fault ? failed(fault) : this.readAxes(found.value);
  }

  private seek(name: string, wish: GalaxyWish): Promise<Result<Address, StartFault>> {
    const { sky } = this;
    const pending = attemptAsync(() => 'seek' in sky ? sky.seek(wish)
      : firstGalaxy(wish.start, TODAY, choice => sky.pick(choice, placeOf(wish.fromMpc)), () => false),
      (why): StartFault => ({ kind: 'catalogue', message: 'Could not look for a ' + name, cause: why })).then(answer => {
      this.seeking.delete(name);
      const found = answer.ok ? answer.value : answer;
      this.found.set(name, found);
      this.wake();
      return found;
    });
    this.seeking.set(name, pending);
    return pending;
  }
  placeOfWish(wish: GalaxyWish): string | undefined {
    const name = wishName(wish), found = this.found.get(name);
    if (!found && !this.seeking.has(name)) heard(this.seek(name, wish), 'The home of a design');
    return found?.ok ? keyOf(found.value) : undefined;
  }

  get sought() { return [...this.seeking.keys()]; }

  axes(key: string) {
    const galaxy = this.shown(key);
    if (galaxy) return { frame: galaxy.frame, params: galaxy.params };
    return this.readAxes(addressOf(key)).then(axes => axes.ok ? axes.value : null);
  }

  prepare(key: string, radiusPx?: number) {
    const axes = this.axesAt(addressOf(key));
    if (axes.ok && radiusPx !== undefined) {
      const galaxy = this.held.get(key)!;
      galaxy.seen = this.picture + 1;
      galaxy.seenMs = this.nowMs();
      galaxy.radiusPx = radiusPx;
      const shown = this.shown(key)!;
      if (shown === galaxy) this.before.delete(key);
      else { shown.seen = galaxy.seen; shown.seenMs = galaxy.seenMs; }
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
    const shown = this.shown(key), atMs = this.nowMs();
    if (shown) { shown.seen = this.picture; shown.seenMs = atMs; }
    if (one) {
      if (one.atMs !== undefined && atMs > one.atMs) one.growth = Math.log(radiusPx / one.radiusPx) / (atMs - one.atMs);
      one.atMs = atMs;
      one.seen = this.picture;
      one.seenMs = atMs;
      one.radiusPx = radiusPx;
      if (one.stars && !one.pinned) { this.jobs?.memory?.pin(keyIn('made', this.askOf(one)), true); one.pinned = true; }
    }
    if (one?.observation !== this.observation && !this.missing.has(key)) this.wanted.set(key, { address, radiusPx });
    if (shown === one) this.before.delete(key);
    return shown;
  }

  get standing() {
    const all = { ready: 0, coarse: 0, missing: this.wanted.size };
    for (const g of this.held.values()) if (g.seen === this.picture) all[!this.lacks(g) ? 'ready' : g.first ? 'coarse' : 'missing']++;
    return all;
  }
  get waiting() { return this.reading.size + this.wanted.size + [...this.held.values()].filter(g => this.lacks(g)).length; }
  // source: OURS, a world in sunlight fills the picture, and no star shows beside it: the stars of every galaxy, also of one's own, are owed until one can
  get starsHidden(): boolean { return unseenBeside(shareOfWhite(DISC_WM2SR, this.shows)); }
  private hidden(g: Held) { return g.address !== this.own && !!this.outshone?.(g.radiusPx / g.radiusM); }
  private lacks(g: Held) { return !this.hidden(g) && g.seen === this.picture && (!g.first || !this.starsHidden && !g.stars && (g.radiusPx > WHOLE_PX || g.address === this.own)); }
  private soon(g: Held) {
    return g.seen === this.picture && !!g.growth && Math.log(WHOLE_PX / g.radiusPx) < g.growth * LEAD * galaxyJobs.jobs.made.estimateMs;
  }
  private wants(g: Held, job: GalaxyJob) {
    if (this.hidden(g)) return false;
    return job === 'first' ? !g.first && !g.came : !this.starsHidden && !g.stars && !g.made && (g.radiusPx > WHOLE_PX || g.address === this.own);
  }
  get faults() { return [...this.setbacks.told, ...[...this.missing].filter(([key, fault]) => key !== this.own && fault.kind !== 'merged').map(([, fault]) => fault.message)]; }
  private rememberFault(key: string, error: RecordFault) {
    this.before.delete(key);
    const held = this.held.get(key);
    if (held) drop(held);
    this.held.delete(key);
    this.missing.set(key, error);
  }

  hold(frame: Frame, params: ProceduralGalaxyParams, radiusPx = 0, tile?: LatticeCell, etaMpc = this.epoch, arrivalEtaMpc = this.epoch) {
    const address = frame.id, radiusM = STELLAR_RADIUS * frame.unitPc * 1000 / PC_PER_KM;
    const galaxy: Held = { address, frame, params, radiusM, seen: this.picture, seenMs: this.nowMs(), radiusPx, tile, epoch: etaMpc, arrivalEtaMpc, observation: this.observation, asked: {} };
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
      if (this.jobs) {
        for (const each of JOBS) if (this.wants(g, each)) this.ask(g, each, this.jobs);
        if (!(g.first ? g.made : g.came)) continue;
      }
      if (job === 'first') g.first = new FlatFirstStars((g.came ?? previewStars(g.params)).places);
      else {
        g.stars = new FlatStars(g.frame, g.made ?? madeGalaxy(g.params), this.wake);
        this.jobs?.memory?.pin(keyIn('made', this.askOf(g)), true);
        g.pinned = true;
        if (g.address === this.own) this.stood?.(g.address, g.epoch);
      }
      const taken = g.came ?? g.made;
      if (taken) this.jobs?.measures.used(taken);
      if (job === 'first') g.came = undefined;
      else g.made = undefined;
      made = true;
    }
    this.askAhead();
    const sinceMs = this.nowMs() - RETAIN_MS;
    for (const g of this.held.values()) if (g.seen < this.picture && g.seenMs < sinceMs) this.leave(g);
    this.forget();
    return made;
  }

  private askAhead() {
    const { jobs } = this;
    if (!jobs) return;
    const near = [...this.held.values()].filter(g => !this.hidden(g) && !g.stars && !g.made && !this.setbacks.waits(g.address) && (g.address === this.own || g.seen === this.picture && g.first));
    for (const g of near.sort((a, b) => Number(b.address === this.own) - Number(a.address === this.own) || b.radiusPx - a.radiusPx).slice(0, MOST_AHEAD)) {
      const reason = this.soon(g) ? 'going' : 'nearby';
      if (!g.first && !g.came) this.ask(g, 'first', jobs, reason);
      if (!this.starsHidden) this.ask(g, 'made', jobs, reason);
    }
  }

  private leave(g: Held) {
    if (g.address !== this.own) drop(g);
    const memory = this.jobs?.memory;
    if (g.pinned) { memory?.pin(keyIn('made', this.askOf(g)), false); g.pinned = false; }
    if (g.stars && !memory?.has(keyIn('made', this.askOf(g)))) g.stars = undefined;
    if (g.first && !g.stars && !memory?.has(keyIn('first', this.askOf(g)))) g.first = undefined;
  }

  private forget() {
    if (this.held.size <= KEPT_RECORDS) return;
    const all = [...this.held.values()].filter(g => g.seen < this.picture && !busy(g)).sort((a, b) => a.seenMs - b.seenMs);
    for (const g of all.slice(0, this.held.size - KEPT_RECORDS)) { this.leave(g); this.held.delete(g.address); }
  }

  private askOf(g: Held): GalaxyAsk { return galaxyAsk(this.sky.key, g.address, g.params, g.epoch); }

  private ask(g: Held, job: GalaxyJob, jobs: Jobs, reason: Reason = this.before.get(g.address)?.seen === this.picture ? 'going' : 'screen') {
    const ahead = reason === 'nearby', before = g.asked[job];
    if (before && (ahead || !before.ahead)) return;
    const abort = new AbortController();
    g.asked[job] = { abort, ahead };
    const made = jobs.request<FirstStars | GalaxyMade>(galaxyJobs, job, this.askOf(g), reason, abort.signal, () => {
      const radiusPx = g.address === this.own ? Math.max(g.radiusPx, WHOLE_PX) : g.radiusPx;
      return pictureErrorPx(this.lacks(g) ? radiusPx : Math.min(1, radiusPx), shareOfWhite(DISC_WM2SR, this.shows));
    });
    before?.abort.abort();
    made.then(made => {
      if (abort.signal.aborted) return;
      if ('places' in made) g.came = made; else g.made = made;
      g.asked[job] = undefined; this.setbacks.over(g.address); this.wake();
    }, (why: unknown) => {
      if (abort.signal.aborted) return;
      g.asked[job] = undefined;
      this.setbacks.add(g.address, String(why), this.wake);
      this.wake();
    });
  }
}
