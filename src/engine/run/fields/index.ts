import type { Kelvin, KgPerM3, Metres, UnitInterval, VelocityMps } from '../../../core/units';
import { broken } from '../../../core/result';
import type { Vector3 } from '../../../core/physics/matter/types';
import type { MaterialRow } from '../../../core/physics/matter/types';

export interface GroundPoint { body: string; dir: Vector3; radiusM: number }
export interface FieldTypes {
  'land.height': Metres;
  'land.matter': { material: MaterialRow; wet: UnitInterval; broken: UnitInterval };
  'water.level': Metres | null;
  'water.depth': Metres;
  'water.flow': VelocityMps;
  'climate': readonly { kelvin: number; rainMm: number; wind: Vector3 }[];
  'medium': { density: KgPerM3; velocity: VelocityMps; kelvin: Kelvin };
  'cover': { share: UnitInterval; heightM: Metres; light: UnitInterval };
}
export type FieldId = keyof FieldTypes;

export interface Owner<F extends FieldId = FieldId> { id: string; field: F; reads?: readonly FieldId[]; value(p: GroundPoint, fields: Fields): FieldTypes[F] }
export interface Change<F extends FieldId = FieldId> {
  id: string;
  field: F;
  order: number;
  reads?: readonly FieldId[];
  value(p: GroundPoint, before: FieldTypes[F], fields: Fields): FieldTypes[F] }
export type OwnerOf = { [F in FieldId]: Owner<F> }[FieldId];
export type ChangeOf = { [F in FieldId]: Change<F> }[FieldId];

export class Fields {
  private readonly owners: { [F in FieldId]?: Owner<F> } = {};
  private readonly changes: { [F in FieldId]?: Change<F>[] } = {};
  private sealed = false;

  constructor(private readonly stubs: { readonly [F in FieldId]: Owner<F> }) {}

  own(o: OwnerOf): this {
    this.open(o.id);
    const other = this.owners[o.field];
    if (other) broken(`Field '${o.field}' belongs to '${other.id}': '${o.id}' cannot own it too, only change it`);
    Object.assign(this.owners, { [o.field]: o });
    return this;
  }
  change(c: ChangeOf): this {
    this.open(c.id);
    const all = this.changes[c.field] ?? [], same = all.find(x => x.order === c.order);
    if (same) broken(`Field '${c.field}': '${same.id}' and '${c.id}' both change it at ${c.order}; their order must be certain`);
    Object.assign(this.changes, { [c.field]: [...all, c].sort((a, b) => a.order - b.order) });
    return this;
  }

  seal(): this {
    const state = new Map<FieldId, 'open' | 'done'>(), way: string[] = [];
    const visit = (f: FieldId) => {
      if (state.get(f) === 'done') return;
      if (state.get(f) === 'open') broken(`Fields wait for one another in a ring: ${[...way.slice(way.findIndex(w => w.startsWith(`${f} `))), f].join(' -> ')}`);
      state.set(f, 'open');
      for (const w of [this.owners[f] ?? this.stubs[f], ...this.changes[f] ?? []]) for (const r of w.reads ?? []) { way.push(`${f} (${w.id})`); visit(r); way.pop(); }
      state.set(f, 'done');
    };
    for (const f of Object.keys(this.stubs) as FieldId[]) visit(f);
    this.sealed = true;
    return this;
  }

  at<F extends FieldId>(field: F, p: GroundPoint): FieldTypes[F] {
    if (!this.sealed) broken('Fields are read before they are sealed');
    let v = (this.owners[field] ?? this.stubs[field]).value(p, this);
    for (const c of this.changes[field] ?? []) v = c.value(p, v, this);
    return v;
  }
  who(field: FieldId): string { return [(this.owners[field] ?? this.stubs[field]).id, ...(this.changes[field] ?? []).map(c => c.id)].join(' + '); }

  private open(id: string) { if (this.sealed) broken(`'${id}' comes too late: the fields are sealed`); }
}
