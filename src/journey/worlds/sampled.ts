import type { State } from '../../core/physics/orbits/conic';
import { add, sub, scale, type Vector3 } from '../../core/math/vec';
import { steps, type Moment } from '../../universe/time/clock';

export interface Dated { readonly at: (moment: Moment) => Vector3; readonly turnS: number }

// source: Newton's interpolation through eight places; at 256 places a turn even the long path of Pluto comes back within ten metres
const NODES = 8, PLACES_A_TURN = 256, BEFORE = NODES / 2 - 1;

export class SampledRail {
  private readonly nodes = new Map<number, Vector3>();
  private readonly curves = new Map<number, readonly Vector3[]>();
  private readonly stepS: number;
  constructor(private readonly dated: Dated, private readonly start: Moment) { this.stepS = dated.turnS / PLACES_A_TURN; }

  private node(i: number): Vector3 {
    let at = this.nodes.get(i);
    if (!at) this.nodes.set(i, at = this.dated.at(this.start + steps(i * this.stepS)));
    return at;
  }

  private curve(first: number): readonly Vector3[] {
    let curve = this.curves.get(first);
    if (!curve) {
      const row = Array.from({ length: NODES }, (_, k) => this.node(first + k));
      for (let k = 1; k < NODES; k++) for (let i = NODES - 1; i >= k; i--) row[i] = scale(sub(row[i]!, row[i - 1]!), 1 / k);
      this.curves.set(first, curve = row);
    }
    return curve;
  }

  at(sinceS: number): State {
    const along = sinceS / this.stepS, first = Math.floor(along) - BEFORE, x = along - first, curve = this.curve(first);
    let r = curve[NODES - 1]!, v: Vector3 = [0, 0, 0];
    for (let k = NODES - 2; k >= 0; k--) {
      v = add(r, v, x - k);
      r = add(curve[k]!, r, x - k);
    }
    return { r, v: scale(v, 1 / this.stepS) };
  }
}
