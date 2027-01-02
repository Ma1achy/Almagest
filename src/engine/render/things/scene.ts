import type { MaterialRow } from '../../../core/physics/matter/types';
import type { Vector3 } from '../../../core/math/vec';
import type { PlacedMist } from './mist/rows';
import type { GivesWay, Side } from '../../run/level/gives-way';
import type { Made } from '../../../makers/shared/records/things';

export interface SolidProgram { readonly id: string; readonly source: string; readonly givesWay?: GivesWay }
export type Awaiting = ReadonlyMap<string, readonly Side[]>;
export interface SolidMesh { readonly key: string; readonly index: Uint32Array<ArrayBuffer>; readonly words: Uint32Array<ArrayBuffer> }
export interface SolidItem {
  readonly key: string;
  readonly frame: string;
  readonly at: Readonly<Vector3>;
  readonly radiusM: number;
  readonly words: Uint32Array<ArrayBuffer>;
  readonly placed: Float32Array<ArrayBuffer>;
  readonly mist?: PlacedMist;
}
export interface SolidLevel {
  readonly level: number;
  readonly errorM: number;
  readonly needs: readonly string[];
  readonly mesh?: string;
  readonly corners: number;
  readonly stands?: true;
}
export interface SolidForm {
  readonly program: number;
  readonly slot: number;
  readonly settled?: true;
  readonly levels: readonly SolidLevel[];
}
export interface SolidView { readonly errorPx: number; readonly leastPx: number }
export interface SolidEdit {
  readonly programs: readonly SolidProgram[];
  readonly materials: readonly MaterialRow[];
  readonly forms: readonly (readonly [at: number, form: SolidForm])[];
  readonly meshes: readonly SolidMesh[];
  readonly items: readonly SolidItem[];
  readonly gone: { readonly meshes: readonly string[]; readonly items: readonly string[] };
  readonly view: SolidView;
  readonly awaiting?: Awaiting;
}

// source: OURS, seven eighths of the corners that store.gpu.ts holds; made-moon at 960 by 600 would take 101 MB at 1.5 pixels of error and stands at 2.4
const MESH_BYTES = 112 << 20;
// source: OURS, the rest is for the forms that stand until finer ones are there
export const ROOM_BYTES = MESH_BYTES * 7 / 8;

export class SolidScene {
  readonly programs: SolidProgram[] = [];
  readonly materials: MaterialRow[] = [];
  readonly forms: SolidForm[] = [];
  readonly meshes = new Map<string, SolidMesh>();
  readonly items = new Map<string, SolidItem>();
  view: SolidView = { errorPx: 1, leastPx: 1 };
  awaiting: Awaiting = new Map();
  version = 0;

  apply(edit: SolidEdit): void {
    const { programs, materials, forms, meshes, items, gone, view, awaiting } = edit;
    if (awaiting) this.awaiting = awaiting;
    this.programs.push(...programs);
    this.materials.push(...materials);
    for (const [at, form] of forms) this.forms[at] = form;
    for (const mesh of meshes) this.meshes.set(mesh.key, mesh);
    for (const key of gone.meshes) this.meshes.delete(key);
    for (const key of gone.items) this.items.delete(key);
    for (const item of items) this.items.set(item.key, item);
    this.view = view;
    this.version++;
  }
}

const nothingYet = () => ({ programs: [] as SolidProgram[], materials: [] as MaterialRow[], forms: new Map<number, SolidForm>(),
  meshes: new Map<string, SolidMesh>(), items: new Map<string, SolidItem>(), goneMeshes: new Set<string>(), goneItems: new Set<string>() });

export class SolidSender {
  private readonly rows = new Map<string, number>();
  private readonly programs = new Map<string, number>();
  private readonly forms = new Map<string, { at: number; form: SolidForm }>();
  private readonly held = new Map<string, { bytes: number; last: number }>();
  private readonly sent = new Map<string, SolidItem>();
  private next = nothingYet();
  private bytes = 0;
  private frame = 0;
  private view?: SolidView;
  private changed = false;

  material(key: string, row: () => MaterialRow): number {
    let at = this.rows.get(key);
    if (at === undefined) { this.rows.set(key, at = this.rows.size); this.next.materials.push(row()); }
    return at;
  }
  await(awaiting: Awaiting): void {
    if (awaiting === this.awaited) return;
    this.awaited = this.awaitsNow = awaiting;
    this.changed = true;
  }
  private awaited?: Awaiting;
  private awaitsNow?: Awaiting;
  program(id: string, source: () => string, givesWay?: GivesWay): number {
    let at = this.programs.get(id);
    if (at === undefined) { this.programs.set(id, at = this.programs.size); this.next.programs.push({ id, source: source(), ...givesWay && { givesWay } }); }
    return at;
  }
  form(key: string, form: SolidForm): number {
    const known = this.forms.get(key), at = known?.at ?? this.forms.size;
    if (known && JSON.stringify(known.form) === JSON.stringify(form)) return at;
    this.forms.set(key, { at, form });
    this.next.forms.set(at, form);
    return at;
  }

  hasMesh(key: string): boolean { return this.held.has(key); }
  mesh(key: string, { index, words }: Pick<Made, 'index' | 'words'>): void {
    if (this.held.has(key)) return;
    const bytes = index.byteLength + words.byteLength;
    this.held.set(key, { bytes, last: this.frame });
    this.bytes += bytes;
    this.next.goneMeshes.delete(key);
    this.next.meshes.set(key, { key, index, words });
  }
  use(key: string): void { const mesh = this.held.get(key); if (mesh) mesh.last = this.frame; }

  show(items: ReadonlyMap<string, SolidItem>, view: SolidView): void {
    for (const key of this.sent.keys()) if (!items.has(key)) { this.sent.delete(key); this.next.items.delete(key); this.next.goneItems.add(key); }
    for (const [key, item] of items) if (this.sent.get(key) !== item) { this.sent.set(key, item); this.next.goneItems.delete(key); this.next.items.set(key, item); }
    if (view.errorPx !== this.view?.errorPx || view.leastPx !== this.view.leastPx) { this.view = view; this.changed = true; }
    this.letGo();
    this.frame++;
  }

  private letGo(): void {
    if (this.bytes <= MESH_BYTES) return;
    const unused = [...this.held].filter(([, mesh]) => mesh.last < this.frame).sort(([, a], [, b]) => a.last - b.last);
    for (const [key, { bytes }] of unused) {
      if (this.bytes <= MESH_BYTES) return;
      this.held.delete(key);
      this.bytes -= bytes;
      if (!this.next.meshes.delete(key)) this.next.goneMeshes.add(key);
    }
  }
  frames(): ReadonlySet<string> { return new Set(Array.from(this.sent.values(), item => item.frame)); }

  take(): SolidEdit | undefined {
    const { programs, materials, forms, meshes, items, goneMeshes, goneItems } = this.next;
    if (!this.view || !(this.changed || programs.length || materials.length || forms.size || meshes.size || items.size || goneMeshes.size || goneItems.size)) return;
    const { awaitsNow } = this;
    this.next = nothingYet();
    this.changed = false;
    this.awaitsNow = undefined;
    return { ...awaitsNow && { awaiting: awaitsNow }, programs, materials, forms: [...forms], meshes: [...meshes.values()], items: [...items.values()],
      gone: { meshes: [...goneMeshes], items: [...goneItems] }, view: this.view };
  }
}
