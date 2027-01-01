import { broken } from '../../../core/result';
import { ItemIndex } from './items';
import type { AnyKind, Cell } from './kind';
import type { Item } from '../../../makers/shared/records/things';
import { Placer } from './place';
import type { WorldSites } from '../worlds/sites';
import type { Draw } from '../surface/draw';
import { remember } from '../surface/decisions';

export type Chosen = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

const landsOf = (scene: WorldSites): unknown[] => [scene.laid, ...scene.spheres.flatMap(s => [s.land, s.planet, s.air])];
function hasRecords(items: readonly Item<unknown, unknown>[]): items is readonly Item<object, object>[] {
  const record = (value: unknown) => typeof value === 'object' && value !== null;
  return items.every(item => record(item.data) && (!item.pieces || item.pieces.every(record)));
}

export class Things {
  private visible: readonly Draw[] = [];
  shown(draws: readonly Draw[]) {
    this.visible = draws;
    if (draws.length) remember(draws);
  }
  get decisions() {
    return this.visible.map(d => ({ key: d.seen.entry.key, mesh: d.mesh, region: d.region,
      first: d.first, count: d.count, ...d.decision! }));
  }
  readonly index = new ItemIndex();
  readonly placer = new Placer(this.index, () => this.onPlaced?.());
  onPlaced?: () => void;
  private on: Chosen | null = null; private own: Chosen = {}; private from: readonly unknown[] | null = null;
  edits = 0;
  onChange?: () => void;

  get chosen(): Chosen { return this.on ?? this.own; }
  get override(): Chosen | null { return this.on; }
  set chosen(c: Chosen | null) { this.on = c; this.changed(); }
  follow(kinds: readonly AnyKind[], scene: WorldSites | null): void {
    const of = scene ? landsOf(scene) : [];
    if (this.from?.length === of.length && of.every((x, i) => x === this.from![i])) return;
    this.from = of;
    const own = this.ownOf(kinds, scene, of);
    if (JSON.stringify(own) === JSON.stringify(this.own)) return;
    this.own = own; this.changed();
  }
  private ownOf(kinds: readonly AnyKind[], scene: WorldSites | null, of: readonly unknown[]): Chosen {
    if (this.asked?.of.length === of.length && of.every((x, i) => x === this.asked!.of[i])) return this.asked.own;
    const own: Record<string, Readonly<Record<string, unknown>>> = {};
    if (scene) for (const k of kinds) { const w = k.wanted?.(scene); if (w) own[k.id] = w; }
    this.asked = { of, own };
    return own;
  }
  private asked: { of: readonly unknown[]; own: Chosen } | null = null;
  wantedIn(kinds: readonly AnyKind[], scene: WorldSites): boolean {
    return this.index.size > 0 || Object.keys(this.on ?? this.ownOf(kinds, scene, landsOf(scene))).length > 0;
  }
  put(cell: Cell, kind: AnyKind, items: readonly Item<unknown, unknown>[]): void {
    if (!hasRecords(items)) broken(`Give '${kind.id}' a record for each item and piece`);
    this.index.put(cell, kind, items);
    this.changed();
  }
  drop(cell: Cell, kind?: AnyKind): void { this.index.drop(cell, kind); this.changed(); }
  get none(): boolean { return this.index.size === 0 && Object.keys(this.chosen).length === 0; }
  private changed(): void { this.edits++; this.onChange?.(); }
}
