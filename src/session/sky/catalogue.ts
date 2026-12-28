import { FlatCatalogue } from '../../universe/catalogue/rows';
import type { Vec3 } from '../../universe/interface';
import { between, type Seen, type SkyPicture, type SkySource, type View } from '../../universe/sky';
import { movePlace, offsetMpc } from './motion';
import type { SkyEpoch } from './epoch';
import type { SkyFlow } from './flow';
import { divideSky } from './picture';
import type { Stage } from './stage';

export interface SkyViewState {
  seed: number;
  epoch: SkyEpoch;
  version: number;
  stage: Stage;
  kept: Map<string, Stage>;
  hidden: Set<string>;
  unitKpc: number;
  seenAt: (s: Seen, a: number) => Seen;
}

export class SkyCatalogue {
  private shared: (ReturnType<typeof divideSky> & { key: string; at: number }) | null = null;
  private turn = 0;
  private flat?: FlatCatalogue;
  private seen: { version: number; of: number; stages: string; list: Seen[]; own: number; held: number[] } | null = null;

  constructor(private readonly flow: SkyFlow) {}

  get coming() { return !!this.shared?.coming; }

  clearShared() { this.shared = null; }

  tickShared(): boolean {
    if (!this.shared?.coming) return false;
    if (this.flow.nowMs() >= this.shared.fadeUntilMs) this.shared = null;
    return true;
  }

  own(state: SkyViewState): Seen[] {
    const from = state.epoch.store.from, a = state.epoch.now.a;
    return [...new Set([...state.kept.values(), state.stage])].map(s => ({
      ...state.seenAt(s.seen, a),
      at: between(from, s.place),
    }));
  }

  galaxies(state: SkyViewState): Seen[] {
    const store = state.epoch.store, of = state.version;
    const stages = [...state.kept.keys(), state.stage.key].join();
    const old = this.seen;
    if (old && old.of === of && old.stages === stages && old.version === store.version) return old.list;
    const own = this.own(state), keys = new Set(own.map(s => s.key)), list = [...own], held: number[] = [];
    store.list.forEach((s, i) => { if (!keys.has(s.key)) { list.push(s); held.push(i); } });
    this.seen = { version: store.version, of, stages, list, own: own.length, held };
    return list;
  }

  share(state: SkyViewState, eye: Vec3, focal: number, points: boolean) {
    const list = this.galaxies(state), own = this.seen!.own;
    const of = [state.seed, state.epoch.now.eta, state.version, this.seen!.version, ...eye, focal, state.epoch.survey.shownTo, points].join('/');
    const old = this.shared, now = this.flow.nowMs();
    if (old && old.key.startsWith(of + '#') && (!old.coming || now - old.at < 8)) return old;
    const split = divideSky(list, state.epoch.store, own, this.seen!.held, state.hidden, eye, focal, state.epoch.survey.shownTo, points);
    return this.shared = { key: `${of}#${split.coming ? this.turn++ : 'settled'}`, at: now, ...split };
  }

  drawn(state: SkyViewState, view: View): Seen[] {
    const w = this.share(state, view.eye, view.focal, true), rows = new Set(w.rows);
    return this.galaxies(state).filter((s, i) => w.weights[i]! > 0 || rows.has(s) || state.hidden.has(s.key));
  }

  sky(state: SkyViewState, eye: Parameters<SkySource['sky']>[0], waves: readonly number[], base: number, points?: { reach2: number }): SkyPicture {
    const a = state.stage.axes, k = eye.unitKpc / state.epoch.now.a / 1000;
    const at = movePlace(state.stage.place, offsetMpc(a, eye.position, eye.unitKpc / state.epoch.now.a));
    const store = state.epoch.store;
    const v: View = { ...eye, axes: a, eye: store ? between(store.from, at) : [0, 0, 0] };
    const list = this.galaxies(state), split = this.share(state, v.eye, eye.focal, !!points);
    const key = [state.seed, state.epoch.now.eta, this.seen!.version, state.version, state.stage.key, k, points?.reach2, ...waves].join('/');
    const frame = points && { key, middle: between(store.from, state.stage.place), unitMpc: k, reach2: points.reach2 };
    const { survey, picture } = state.epoch;
    return picture.draw(v, list, split, state.hidden, waves, base, survey.unfound.light(waves), survey.reference, survey.limits.bytes, frame);
  }

  flatRows(state: SkyViewState): FlatCatalogue {
    const scale = 1000 / state.unitKpc, store = state.epoch.store;
    const frame = [state.seed, state.epoch.now.eta, state.version, state.stage.key, scale].join('/');
    if (this.flat?.frame !== frame || this.flat.version !== store.version) {
      this.flat = new FlatCatalogue(
        state.epoch.scheduleMarkers, store.version, frame, store.snapshot(),
        this.own(state), state.hidden, between(state.stage.place, store.from),
        state.stage.axes, scale, state.epoch.survey.limits.bytes,
      );
    }
    return this.flat;
  }
}
