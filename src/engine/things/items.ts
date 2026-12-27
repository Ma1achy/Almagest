/**
 * What exists near by, and where it is from the eye. Today a flat map by cell; the one octree cannot hold things on a turning ground yet. Whoever asks
 * `near` will not see the difference when it can.
 */
import { cameraPlace, type CameraState, type FlightFrames } from '../../core/camera/state';
import { convert, type Frame, type Vec3 } from '../../core/camera/frames';
import { PC_PER_KM } from '../../core/camera/frames';
import { viewAxes } from '../../core/camera/view-axes';
import { cellKey, type AnyKind, type Cell, type Item } from '../kind';
import type { V3 } from '../../core/matter/types';
import { placeAt } from '../way';
import type { Moment } from '../../universe/time/clock';

const PC_PER_M = PC_PER_KM / 1e3;
export interface Entry { groundSeed?: number; kind: AnyKind; cell: Cell; item: Item<any, any>; /** Its name among all: cell, kind, number. */ key: string; reachM: number; /** When it was put there, on the host's clock, s; -Infinity: it was always there. */ came: number }

export class ItemIndex {
  private readonly cells = new Map<string, { cell: Cell; kinds: Map<string, Entry[]> }>();
  /** Goes up with every change. */
  version = 0;

  put(cell: Cell, kind: AnyKind, items: readonly Item<any, any>[], came = -Infinity, groundSeed?: number): void {
    const key = cellKey(cell), at = this.cells.get(key) ?? { cell, kinds: new Map() };
    const stood = new Map(at.kinds.get(kind.id)?.map((e: Entry) => [e.item.n, e.came] as const));
    const entries = [...items].sort((a, b) => a.n - b.n).map(item => ({ kind, cell, item, groundSeed, key: `${key}|${kind.id}|${item.n}`, reachM: kind.reachM(item), came: stood.get(item.n) ?? came }));
    entries.forEach((e, i) => {
      if (i && entries[i - 1]!.item.n === e.item.n) throw new Error(`Two things numbered ${e.item.n} in cell ${key} of '${kind.id}'`);
      if (!(e.reachM > 0 && e.reachM < Infinity)) throw new RangeError(`'${e.key}' has no radius that holds it: ${e.reachM}`);
    });
    at.kinds.set(kind.id, entries); this.cells.set(key, at); this.version++;
  }
  /** Takes away what one kind, or everybody, has in a cell. */
  drop(cell: Cell, kind?: AnyKind): void {
    const key = cellKey(cell), at = this.cells.get(key);
    if (!at) return;
    if (kind) at.kinds.delete(kind.id); else at.kinds.clear();
    if (!at.kinds.size) this.cells.delete(key);
    this.version++;
  }
  has(cell: Cell, kind: AnyKind): boolean { return !!this.cells.get(cellKey(cell))?.kinds.has(kind.id); }
  get size(): number { let n = 0; for (const c of this.cells.values()) for (const e of c.kinds.values()) n += e.length; return n; }
  /** In the order of their names, never of arrival. */
  *all(): Iterable<Entry> {
    for (const key of [...this.cells.keys()].sort()) { const { kinds } = this.cells.get(key)!; for (const id of [...kinds.keys()].sort()) yield* kinds.get(id)!; }
  }
}

/** Frames as they stand at this moment, by name, with the view's axes on each. */
export class FramesNow {
  private readonly frames = new Map<string, Frame>();
  private readonly made = new Map<string, { eye: Vec3; axes: V3[]; metres: number }>();
  constructor(private readonly camera: CameraState, private readonly flight: FlightFrames, readonly time: Moment = 0n) {
    for (const f of [flight.scene, ...flight.known]) for (let g: Frame | null = f; g; g = g.parent) if (!this.frames.has(g.id)) this.frames.set(g.id, g);
  }
  frame(id: string): Frame | undefined { return this.frames.get(id); }
  /** The eye in that frame, the view's axes on the frame's, metres a unit. */
  in(id: string): { eye: Vec3; axes: V3[]; metres: number } | null {
    let v = this.made.get(id);
    if (v) return v;
    const f = this.frames.get(id);
    // A lattice of cells has no single offset: things hang from galaxies, systems and worlds.
    if (!f || f.cellSize) return null;
    this.made.set(id, v = { eye: convert(cameraPlace(this.camera, this.flight), f).offset, axes: viewAxes(this.camera, this.flight, f), metres: f.unitPc / PC_PER_M });
    return v;
  }
}

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export interface Seen {
  entry: Entry;
  /** Its origin from the eye, m, and its axes, all on the view's. */
  at: V3; axes: [V3, V3, V3];
  /** Its axes on the frame it is placed in, and where it is there now. */
  own: [V3, V3, V3]; offset: V3;
  /** To the nearest it can be, m: 0 inside it. */
  distM: number;
  originM: number;
}
/** From the eye, in double precision until the very end. Null: its frame is not there now. */
export function seen(entry: Entry, now: FramesNow): Seen | null {
  const { place } = entry.item, f = now.in(place.frame);
  if (!f) return null;
  const { offset, own } = placeAt(place, now.time, f.metres), rel = offset.map((x, i) => (x - f.eye[i]!) * f.metres) as Vec3, on = (v: V3): V3 => [dot(f.axes[0]!, v), dot(f.axes[1]!, v), dot(f.axes[2]!, v)], originM = Math.hypot(...rel);
  return { entry, at: on(rel), axes: [on(own[0]), on(own[1]), on(own[2])], own, offset, distM: Math.max(0, originM - entry.reachM), originM };
}
