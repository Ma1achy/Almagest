import { addressOf } from '../session/galaxy-scene';
import type { BareSession } from '../session/bare/session';
import type { SavedWorldView } from '../session/world-face';
import type { PageWorld } from '../ui/page-world';
import { savesOf } from '../ui/saves-door';
import { FIRST, fromFile, randomSeed, STARTING, toFile, Universes, type Made } from '../ui/universes';
import { NONE } from '../universe/common';
import { attempt, failed, succeeded, type Result } from '../core/result';
import { heard } from '../core/spawn';
import { validMoment } from '../universe/clock';
import type { SaveFault } from '../names/save-fault';
import { eyeOf, holdEye, readEye, visitEye, type Eye } from './bare-eye';
import { universeOf } from '../names/universe';

const DRIFT_DEG_PER_S = 2;

export class BareWorld implements PageWorld {
  readonly universes = { first: FIRST, starting: STARTING, seedOf: universeOf, random: randomSeed, toFile, fromFile };
  readonly history = { forget() {}, undo() {} };
  readonly common = NONE;
  readonly shelf: Universes;
  entered: number;
  private before: number | null = null;
  leaving = false;
  private pending?: Eye;
  private visiting = false;

  constructor(private readonly session: BareSession, private readonly query: URLSearchParams, store: Pick<Storage, 'getItem' | 'setItem'> | undefined, private readonly go: (query: string) => void) {
    this.shelf = new Universes(store);
    this.entered = Number(query.get('save')) || 0;
    session.saveOf = () => this.madeHere()?.id ?? 0;
  }
  changeShelf() { return this.session.keeping().then(kept => kept.shelf); }

  get universe() { return this.session.obs.universeSeed!; }
  get mode() { return this.session.camera.mode === 'fly' ? 'fly' : 'orbit'; }
  madeHere(): Made | undefined {
    return this.shelf.list.find(made => made.id === this.entered && made.seed === this.universe);
  }
  private address(): string | null {
    const eye = this.session.flat?.answer?.reading.eye.address;
    if (eye && attempt(() => addressOf(eye), () => ({ kind: 'not a galaxy' })).ok) return eye;
    return this.query.get('at');
  }
  name() { return this.session.flat?.answer?.reading.eye.address ?? 'Opening'; }

  saved(): SavedWorldView {
    const at = this.address(), eye = this.pending ?? eyeOf(this.session), time = String(this.session.clock.now);
    if (this.before !== null && !this.pending) eye.camera.azDeg = this.before;
    const hash = new URLSearchParams({ seed: String(this.universe), ...at ? { at } : {}, time, eye: JSON.stringify(eye) });
    return { hash: hash.toString(), universe: this.universe, moment: time, name: this.name(), when: Date.now() };
  }

  restore(view: SavedWorldView): boolean {
    const kept = new URLSearchParams(view.hash), seed = Number(kept.get('seed'));
    if (!seed) return false;
    const at = kept.get('at');
    if (seed !== this.universe || at && at !== this.address()) {
      this.open(kept);
      return true;
    }
    this.hold(kept);
    return true;
  }
  private hold(kept: URLSearchParams) {
    const time = kept.get('time'), eye = readEye(kept.get('eye'));
    if (validMoment(time)) this.session.clock.now = BigInt(time) as typeof this.session.clock.now;
    this.pending = eye?.star ? eye : undefined;
    if (eye) holdEye(this.session, eye);
  }
  resume(query: URLSearchParams) {
    const last = this.madeHere()?.last;
    if (last) this.restore(last); else this.hold(query);
  }
  private visit() {
    const eye = this.pending;
    if (!eye || this.visiting || !this.session.flat?.answer) return;
    this.visiting = true;
    heard(visitEye(this.session, eye).finally(() => { this.visiting = false; if (this.pending === eye) this.pending = undefined; }), 'The star could not be visited again');
  }
  private open(kept: URLSearchParams) {
    const query = new URLSearchParams(kept);
    if (this.entered) query.set('save', String(this.entered));
    this.leaving = true;
    this.go(query.toString());
  }
  begin(seed: number): Promise<void> {
    this.open(new URLSearchParams({ seed: String(seed) }));
    return Promise.resolve();
  }
  keep(): Result<void, SaveFault> {
    const view = this.saved(), made = this.madeHere(), left = this.shelf.leave({ made: made?.id ?? 0, view });
    if (!left.ok) return left;
    if (!made) return succeeded(undefined);
    made.last = view;
    return this.shelf.write();
  }
  enter(id: number): Result<{ reloads: boolean }, SaveFault> {
    const made = this.shelf.of(id);
    if (!made) return failed({ kind: 'no such save' });
    this.entered = made.id;
    if (made.last) this.restore(made.last); else heard(this.begin(made.seed), 'The universe could not be opened');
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

export function openBareWorld(session: BareSession, query: URLSearchParams, store: Pick<Storage, 'getItem' | 'setItem'> | undefined, go: (query: string) => void) {
  const world = new BareWorld(session, query, store, go);
  savesOf.set(session, world);
  return world;
}
