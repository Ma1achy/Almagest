import type { AddressRows } from '../address/rows';
import type { Stored } from '../sky/batch';
import type { Vec3 } from '../interface';
import type { Seen } from '../sky/index';
import { LIST_BYTES } from '../sky/budget';

export interface FlatChange {
  keys: string[];
  positions: Float64Array<ArrayBuffer>;
  removed: string[];
  reset: boolean;
}

export class FlatCatalogue {
  private positions?: Float64Array;
  readonly capacity: number;
  constructor(readonly schedule: (work: Generator) => void, readonly version: number, readonly frame: string, private readonly rows: AddressRows<Stored>,
    private readonly own: readonly Seen[], private readonly hidden: ReadonlySet<string>,
    private readonly from: Vec3, private readonly axes: readonly Vec3[], private readonly scale: number, budgetBytes = 0) {
    this.capacity = Math.max(rows.size, Math.floor(budgetBytes / LIST_BYTES)) + own.length;
  }

  private write(out: Float64Array, i: number, at: Vec3) {
    const x = this.from[0] + at[0], y = this.from[1] + at[1], z = this.from[2] + at[2];
    for (const axis of this.axes) out[i++] = this.scale * (axis[0] * x + axis[1] * y + axis[2] * z);
  }

  *changes(previous?: FlatCatalogue): Generator<FlatChange | undefined> {
    const reset = this.frame !== previous?.frame;
    const own = new Set(this.own.map(s => s.key));
    const batch = (reset: boolean): FlatChange => ({ keys: [], removed: [], positions: new Float64Array(3 * 128), reset });
    let edit = batch(reset), checked = 0;
    const put = (s: Pick<Seen, 'key' | 'at'>) => {
      this.write(edit.positions, 3 * edit.keys.length, s.at);
      edit.keys.push(s.key);
    };
    if (reset) for (const s of this.own) {
      if (!this.hidden.has(s.key) && s.fade) put(s);
      if (edit.keys.length === 128) { yield edit; edit = batch(false); }
    }
    for (const { before, after } of this.rows.changes(reset ? undefined : previous?.rows)) {
      const key = (after ?? before)!.key;
      if (!own.has(key) && !this.hidden.has(key)) {
        if (!after?.fade) { if (before?.fade) edit.removed.push(key); }
        else if (!before || before.at.some((x, i) => after.at[i] !== x)) put(after);
      }
      if (edit.keys.length === 128 || edit.removed.length === 128) { yield edit; edit = batch(false); checked = 0; }
      else if (++checked === 128) { yield; checked = 0; }
    }
    if (edit.reset || edit.keys.length || edit.removed.length) yield edit;
  }

  read() {
    if (!this.positions) {
      const positions = new Float64Array(3 * (this.rows.size + this.own.length));
      let i = 0;
      for (const edit of this.changes()) if (edit) {
        const n = edit.keys.length * 3;
        positions.set(edit.positions.subarray(0, n), i);
        i += n;
      }
      this.positions = positions.subarray(0, i);
    }
    return this.positions;
  }
}
