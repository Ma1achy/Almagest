import type { BareSession } from '../session/index';
import type { SavedWorldView } from '../session/world-face';
import type { PageWorld } from '../ui/page/world';
import { savesOf } from '../ui/saving/door';
import { compactMadeLast } from '../ui/saving/view';
import { FIRST, randomSeed, STARTING, Universes, type Made } from '../ui/universe/list';
import { failed, succeeded, type Result } from '../core/result';
import { heard, noteFault } from '../core/workers/spawn';
import { validMoment } from '../universe/time/clock';
import type { SaveFault } from '../names/saving/fault';
import { eyeOf, holdEye, readEye, visitEye, type Eye } from './flight/eye';
import { commonIn, NONE, type Common } from '../universe/common';
import { startOf, type Start } from '../universe/starts';
import { howOf, howText } from './settings';
import { universeOf } from '../core/random/universe';
import { realSkyOver } from '../universe/address/home';

const DRIFT_DEG_PER_S = 2;

export class BareWorld implements PageWorld {
  readonly universes = { first: FIRST, starting: STARTING, seedOf: universeOf, random: randomSeed };
  readonly shelf: Universes;
  entered: number;
  private before: number | null = null;
  leaving = false;
  private pending?: Eye;
  private visiting = false;

  constructor(private readonly session: BareSession, private readonly query: URLSearchParams, store: Universes | Pick<Storage, 'getItem' | 'setItem'> | undefined, private readonly go: (query: string) => void, eye?: Eye) {
    this.shelf = store instanceof Universes ? store : new Universes(store);
    this.entered = Number(query.get('save')) || 0;
    this.pending = eye;
    session.saveOf = () => this.madeHere()?.id ?? 0;
    session.saveName = () => this.madeHere()?.name;
  }
  changeShelf() { return this.session.keeping().then(kept => kept.shelf); }

  get universe() { return this.session.obs.universeSeed!; }
  get mode() { return this.session.camera.mode === 'fly' ? 'fly' : 'orbit'; }
  madeHere(): Made | undefined {
    return this.shelf.list.find(made => made.id === this.entered && made.seed === this.universe);
  }
  private address() { return this.session.address || this.query.get('at'); }
  name() { return this.address() ?? 'Opening'; }

  saved(): SavedWorldView {
    const { unreached } = this.session, at = unreached?.address || this.address(), eye = this.pending ?? unreached?.eye ?? eyeOf(this.session), time = String(unreached?.moment ?? this.session.clock.now);
    if (this.before !== null && !this.pending && !unreached) eye.camera.azDeg = this.before;
    const hash = new URLSearchParams({ seed: String(this.universe), ...at ? { at } : {}, time, eye: JSON.stringify(eye) });
    const id = this.madeHere()?.id;
    if (id) hash.set('save', String(id));
    this.recipe(hash, commonIn(this.session.obs), this.session.start ?? startOf(this.query.get('start')));
    return { hash: hash.toString(), universe: this.universe, moment: time, name: this.name(), when: Date.now() };
  }

  restore(view: SavedWorldView, slot?: number): boolean {
    const kept = new URLSearchParams(view.hash), seed = Number(kept.get('seed'));
    if (!seed) return false;
    const id = slot ?? (kept.has('save') ? Number(kept.get('save')) : this.entered);
    const made = this.shelf.of(id);
    if (made?.seed === seed && made.id) this.recipe(kept, commonIn(made), made.start);
    const how = howOf(kept.get('how'));
    if (!how.ok) { noteFault(how.error.why); return false; }
    const at = kept.get('at');
    this.entered = made?.seed === seed ? made.id : 0;
    if (seed !== this.universe || at && at !== this.address() ||
        howText(how.value ?? NONE) !== howText(commonIn(this.session.obs)) ||
        startOf(kept.get('start')) !== (this.session.start ?? startOf(this.query.get('start')))) {
      this.open(kept);
      return true;
    }
    this.hold(kept);
    return true;
  }
  private hold(kept: URLSearchParams) {
    const time = kept.get('time'), eye = readEye(kept.get('eye'));
    if (validMoment(time)) this.session.clock.now = BigInt(time);
    else if (time !== null) noteFault('The saved time is outside the universe clock');
    this.pending = eye;
    if (eye) holdEye(this.session, eye);
  }
  resume(query: URLSearchParams) {
    this.hold(query);
  }
  private visit() {
    const eye = this.pending;
    if (!(eye?.star || eye?.position) || this.visiting || !this.session.flat?.answer) return;
    this.visiting = true;
    heard(visitEye(this.session, eye).then(done => { if (!done.ok) noteFault(done.error.message); }).finally(() => { this.visiting = false; if (this.pending === eye) this.pending = undefined; }), 'The star could not be visited again');
  }
  private open(kept: URLSearchParams) {
    const query = new URLSearchParams(kept);
    if (this.entered) query.set('save', String(this.entered)); else query.delete('save');
    this.leaving = true;
    this.go(query.toString());
  }
  private recipe(query: URLSearchParams, how: Common, start: Start) {
    const laws = howText(how);
    if (laws) query.set('how', laws); else query.delete('how');
    if (start !== 'spiral') query.set('start', start); else query.delete('start');
  }
  begin(seed: number): Promise<void> {
    const query = new URLSearchParams({ seed: String(seed) }), made = this.shelf.of(this.entered);
    if (made?.seed === seed) this.recipe(query, commonIn(made), made.start);
    if (made?.start === 'spiral' && made.seed === seed && realSkyOver({ seed, how: commonIn(made) })) query.set('home', '1');
    this.open(query);
    return Promise.resolve();
  }
  keep(): Result<void, SaveFault> {
    if (this.session.unreached) return succeeded(undefined);
    const view = this.saved(), made = this.madeHere(), left = this.shelf.leave({ made: made?.id ?? 0, view });
    if (!left.ok) return left;
    if (!made) return succeeded(undefined);
    made.last = compactMadeLast(view);
    return this.shelf.write();
  }
  stand(id: number) { this.entered = id; }
  enter(id: number): Result<{ reloads: boolean }, SaveFault> {
    const made = this.shelf.of(id);
    if (!made) return failed({ kind: 'no such save' });
    if (made.last) {
      const kept = new URLSearchParams(made.last.hash);
      kept.set('seed', String(made.seed));
      if (!this.restore({ ...made.last, hash: kept.toString() }, made.id)) return failed({ kind: 'damaged file' });
    } else {
      this.entered = made.id;
      heard(this.begin(made.seed), 'The universe could not be opened');
    }
    return succeeded({ reloads: this.leaving });
  }

  drift(on: boolean) {
    if (on) this.before ??= this.session.camera.azDeg;
    else this.before = null;
  }
  comeBack() {
    if (this.before === null) return;
    this.session.camera.azDeg = this.before;
    this.before = null;
    this.session.markDirty();
  }
  step(seconds: number) {
    this.visit();
    if (this.before === null || this.mode !== 'orbit') return;
    this.session.camera.azDeg += DRIFT_DEG_PER_S * seconds;
    this.session.markDirty();
  }
}

export function openBareWorld(session: BareSession, query: URLSearchParams, store: Universes | Pick<Storage, 'getItem' | 'setItem'> | undefined, go: (query: string) => void, eye?: Eye) {
  const world = new BareWorld(session, query, store, go, eye);
  savesOf.set(session, world);
  return world;
}
