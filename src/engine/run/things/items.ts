import type { Seconds } from '../../../core/units';
import { broken } from '../../../core/result';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { cellKey, type AnyKind, type Cell } from './kind';
import type { Item } from '../../../makers/shared/records/things';
import type { Vector3 } from '../../../core/physics/matter/types';
import { placeAt } from '../../../makers/built/ways/way';
import type { Moment } from '../../../universe/time/clock';

export interface ItemFrames {
  readonly time: Moment;
  in(id: string): { eye: Vec3; axes: Vector3[]; metres: number } | null;
}

export interface Entry { groundSeed?: number; kind: AnyKind; cell: Cell; item: Item<any, any>;   key: string; reachM: number; came: Seconds }

export class ItemIndex {
  private readonly cells = new Map<string, { cell: Cell; kinds: Map<string, Entry[]> }>();
  version = 0;

  put(cell: Cell, kind: AnyKind, items: readonly Item<object, object>[], came = -Infinity, groundSeed?: number): void {
    const key = cellKey(cell), at = this.cells.get(key) ?? { cell, kinds: new Map() };
    const stood = new Map(at.kinds.get(kind.id)?.map((e: Entry) => [e.item.n, e.came] as const));
    const entries = [...items].sort((a, b) => a.n - b.n).map(item => ({
      kind,
      cell,
      item,
      groundSeed,
      key: `${key}|${kind.id}|${item.n}`,
      reachM: kind.reachM(item),
      came: stood.get(item.n) ?? came }));
    entries.forEach((e, i) => {
      if (i && entries[i - 1]!.item.n === e.item.n) broken(`Two things numbered ${e.item.n} in cell ${key} of '${kind.id}'`);
      if (!(e.reachM > 0 && e.reachM < Infinity)) broken(`'${e.key}' has no radius that holds it: ${e.reachM}`, RangeError);
    });
    at.kinds.set(kind.id, entries); this.cells.set(key, at); this.version++;
  }
  drop(cell: Cell, kind?: AnyKind): void {
    const key = cellKey(cell), at = this.cells.get(key);
    if (!at) return;
    if (kind) at.kinds.delete(kind.id); else at.kinds.clear();
    if (!at.kinds.size) this.cells.delete(key);
    this.version++;
  }
  has(cell: Cell, kind: AnyKind): boolean { return !!this.cells.get(cellKey(cell))?.kinds.has(kind.id); }
  get size(): number { let n = 0; for (const c of this.cells.values()) for (const e of c.kinds.values()) n += e.length; return n; }
  *all(): Iterable<Entry> {
    for (const key of [...this.cells.keys()].sort()) { const { kinds } = this.cells.get(key)!; for (const id of [...kinds.keys()].sort()) yield* kinds.get(id)!; }
  }
}

const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export interface Seen {
  entry: Entry;
  at: Vector3; axes: [Vector3, Vector3, Vector3];
  own: [Vector3, Vector3, Vector3]; offset: Vector3;
  distM: number;
  originM: number;
}
export function seen(entry: Entry, now: ItemFrames): Seen | null {
  const { place } = entry.item, f = now.in(place.frame);
  if (!f) return null;
  const { offset, own } = placeAt(place, now.time, f.metres),
    rel = offset.map((x, i) => (x - f.eye[i]!) * f.metres) as Vec3,
    on = (v: Vector3): Vector3 => [dot(f.axes[0]!, v), dot(f.axes[1]!, v), dot(f.axes[2]!, v)],
    originM = Math.hypot(...rel);
  return { entry, at: on(rel), axes: [on(own[0]), on(own[1]), on(own[2])], own, offset, distM: Math.max(0, originM - entry.reachM), originM };
}
