import type { Digicam } from './digicam';
import type { PageEngine as Engine } from './page-engine';
import type { MapPick } from './map-targets';

interface State { hover: MapPick | null; touch: MapPick | null; row: number }
const states = new WeakMap<Digicam, State>();
export function state(m: Digicam) {
  let s = states.get(m);
  if (!s) states.set(m, s = { hover: null, touch: null, row: 0 });
  return s;
}

export function selected(m: Digicam) {
  return m.hand === 'touch' && state(m).touch === m.mapPick ? null : m.mapPick;
}

export function reset(m: Digicam) {
  states.delete(m);
}

export function bottomSheet(m: Digicam, w: number, h: number) {
  return h > w && m.awake && m.engine?.mapped && !m.page && !m.measure && !m.journey?.list && !!selected(m);
}

export class MapSelection {
  private value: {pick: MapPick; scene: string; record?: Engine['record']} | null = null;

  private scene(e: Engine | null) {
    return [e?.session.activeScenario.id, e?.session.params.seed, e?.system?.frame.id].join('/');
  }

  get(e: Engine | null) {
    const mark = this.value;
    if (!mark || mark.scene !== this.scene(e)) return null;
    const p = mark.pick;
    if (e && p.id && mark.record !== e.record) {
      if (!e.sphere(p.id)) return null;
      mark.record = e.record;
      Object.assign(p, e.describeBody(p.id), {name: e.sphereName(p.id)});
    }
    return p;
  }

  set(m: Digicam, pick: MapPick | null) {
    reset(m);
    this.value = pick && {pick, record: m.engine?.record, scene: this.scene(m.engine)};
  }
}
