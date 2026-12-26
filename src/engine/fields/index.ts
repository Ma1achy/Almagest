/**
 * Shared fields: what more than one kind must agree on, such as where the ground is. One owner gives a field; others may change it, in a fixed order of
 * numbers (docs/modules.md 2.3); everybody reads the outcome by `at`. A kind never asks another kind.
 */
import type { V3 } from '../../core/matter-types';
import type { MaterialRow } from '../../core/matter-types';

/** A place on a world: its unit vector from the middle, on the axes that turn with the ground. */
export interface GroundPoint { body: string; dir: V3; /** Of the body, m: turns metres on the ground into steps of `dir`. */ radiusM: number }
export interface FieldTypes {
  /** m over the zero of the body. */
  'land.height': number;
  /** What the ground is, how wet, and how much broken rock lies on it, 0 to 1. */
  'land.matter': { material: MaterialRow; wet: number; broken: number; stoneCover?: number };
  /** m over the zero of the body; null: no water here. */
  'water.level': number | null;
  /** m of water over the ground here; 0: none. `land.height` over fresh water is the water's own surface, over the sea its floor. */
  'water.depth': number;
  /** m/s, on the ground's axes. */
  'water.flow': V3;
  /** Twelve months, the first at the northern spring. */
  'climate': readonly { kelvin: number; rainMm: number; wind: V3 }[];
  /** What one moves through: kg m-3, m/s on the ground's axes, K. */
  'medium': { density: number; velocity: V3; kelvin: number };
  /**
   * What stands over the ground: share of it under crowns, how high they are, m, and the share of the sky's light that comes down between them, 1 in the open. A mean
   * about the place, some 20 m wide, not one crown's shade. The owner is `tree`; low plants read it for their light, trees for how close their neighbours stand.
   */
  'cover': { share: number; heightM: number; light: number };
}
export type FieldId = keyof FieldTypes;

export interface Owner<F extends FieldId = FieldId> { id: string; field: F; reads?: readonly FieldId[]; value(p: GroundPoint, fields: Fields): FieldTypes[F] }
/** `order`: rivers 20, ice 30, settlements 40, tracks 60 for the height; the rest in docs/modules.md 2.3. */
export interface Change<F extends FieldId = FieldId> { id: string; field: F; order: number; reads?: readonly FieldId[]; value(p: GroundPoint, before: FieldTypes[F], fields: Fields): FieldTypes[F] }
export type OwnerOf = { [F in FieldId]: Owner<F> }[FieldId];
export type ChangeOf = { [F in FieldId]: Change<F> }[FieldId];

export class Fields {
  private readonly owners = new Map<FieldId, Owner>();
  private readonly changes = new Map<FieldId, Change[]>();
  private sealed = false;

  /** `stubs` answer for a field that nobody owns. */
  constructor(private readonly stubs: { readonly [F in FieldId]: Owner<F> }) {}

  own(o: OwnerOf): this {
    this.open(o.id);
    const other = this.owners.get(o.field);
    if (other) throw new Error(`Field '${o.field}' belongs to '${other.id}': '${o.id}' cannot own it too, only change it`);
    this.owners.set(o.field, o as Owner);
    return this;
  }
  change(c: ChangeOf): this {
    this.open(c.id);
    const all = this.changes.get(c.field) ?? [], same = all.find(x => x.order === c.order);
    if (same) throw new Error(`Field '${c.field}': '${same.id}' and '${c.id}' both change it at ${c.order}; their order must be certain`);
    this.changes.set(c.field, [...all, c as Change].sort((a, b) => a.order - b.order));
    return this;
  }

  /** No more owners after this. Stops with the names when fields wait for one another in a ring. */
  seal(): this {
    const state = new Map<FieldId, 'open' | 'done'>(), way: string[] = [];
    const visit = (f: FieldId) => {
      if (state.get(f) === 'done') return;
      if (state.get(f) === 'open') throw new Error(`Fields wait for one another in a ring: ${[...way.slice(way.findIndex(w => w.startsWith(`${f} `))), f].join(' -> ')}`);
      state.set(f, 'open');
      for (const w of [this.owners.get(f) ?? this.stubs[f], ...this.changes.get(f) ?? []]) for (const r of w.reads ?? []) { way.push(`${f} (${w.id})`); visit(r); way.pop(); }
      state.set(f, 'done');
    };
    for (const f of Object.keys(this.stubs) as FieldId[]) visit(f);
    this.sealed = true;
    return this;
  }

  at<F extends FieldId>(field: F, p: GroundPoint): FieldTypes[F] {
    if (!this.sealed) throw new Error('Fields are read before they are sealed');
    let v = ((this.owners.get(field) ?? this.stubs[field]) as unknown as Owner<F>).value(p, this);
    for (const c of (this.changes.get(field) ?? []) as unknown as Change<F>[]) v = c.value(p, v, this);
    return v;
  }
  /** Who answers for a field now; for the debug panel. */
  who(field: FieldId): string { return [(this.owners.get(field) ?? this.stubs[field]).id, ...(this.changes.get(field) ?? []).map(c => c.id)].join(' + '); }

  private open(id: string) { if (this.sealed) throw new Error(`'${id}' comes too late: the fields are sealed`); }
}
