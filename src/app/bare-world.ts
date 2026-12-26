import { addressOf } from '../session/galaxy-scene';
import type { BareSession } from '../session/bare/session';
import type { SavedWorldView } from '../session/world-face';
import type { PageWorld } from '../ui/page-world';
import { FIRST, fromFile, randomSeed, STARTING, toFile, Universes, type Made } from '../ui/universes';
import { NONE } from '../universe/common';
import { attempt } from '../core/result';
import { universeOf } from '../names/universe';

const DRIFT_DEG_PER_S = 2;
type Turn = Pick<BareSession['camera'], 'azDeg' | 'inclDeg' | 'zoom'>;

export class BareWorld implements PageWorld {
  readonly universes = { first: FIRST, starting: STARTING, seedOf: universeOf, random: randomSeed, toFile, fromFile };
  readonly history = { forget() {}, undo() {} };
  readonly common = NONE;
  readonly shelf: Universes;
  entered: number;
  private before: number | null = null;

  constructor(private readonly session: BareSession, private readonly query: URLSearchParams, store: Pick<Storage, 'getItem' | 'setItem'> | undefined, private readonly go: (query: string) => void) {
    this.shelf = new Universes(store);
    this.entered = Number(query.get('save')) || 0;
  }

  get universe() { return this.session.obs.universeSeed!; }
  get mode() { return this.session.camera.mode === 'fly' ? 'fly' : 'orbit'; }
  madeHere(): Made | undefined {
    const here = this.shelf.list.filter(made => made.seed === this.universe);
    return here.find(made => made.id === this.entered) ?? here[0];
  }
  private address(): string | null {
    const eye = this.session.flat?.answer?.reading.eye.address;
    if (eye && attempt(() => addressOf(eye), () => ({ kind: 'not a galaxy' })).ok) return eye;
    return this.query.get('at');
  }
  name() { return this.session.flat?.answer?.reading.eye.address ?? 'Opening'; }

  saved(): SavedWorldView {
    const { azDeg, inclDeg, zoom } = this.session.camera, at = this.address();
    const hash = new URLSearchParams({ seed: String(this.universe), ...at ? { at } : {}, turn: JSON.stringify({ azDeg: this.before ?? azDeg, inclDeg, zoom } satisfies Turn) });
    return { hash: hash.toString(), universe: this.universe, moment: String(this.session.clock.now), name: this.name(), when: Date.now() };
  }

  restore(view: SavedWorldView): boolean {
    const kept = new URLSearchParams(view.hash), seed = Number(kept.get('seed'));
    if (!seed) return false;
    const at = kept.get('at');
    if (seed !== this.universe || at && at !== this.address()) {
      this.open(seed, at, kept.get('turn'));
      return true;
    }
    this.turn(kept.get('turn'));
    return true;
  }
  turn(text: string | null) {
    if (!text) return;
    const { azDeg, inclDeg, zoom } = JSON.parse(text) as Turn;
    Object.assign(this.session.camera, { azDeg, inclDeg, zoom });
    this.session.markDirty();
  }
  private open(seed: number, at: string | null = null, turn: string | null = null) {
    const query = new URLSearchParams({ seed: String(seed), ...at ? { at } : {}, ...turn ? { turn } : {}, ...this.entered ? { save: String(this.entered) } : {} });
    this.go(query.toString());
  }
  begin(seed: number): Promise<void> {
    this.open(seed);
    return Promise.resolve();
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
    if (this.before === null || this.mode !== 'orbit') return;
    this.session.camera.azDeg += DRIFT_DEG_PER_S * seconds;
    this.session.markDirty();
  }
}
