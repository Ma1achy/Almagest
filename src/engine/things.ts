/** What stands in the world, apart from any graphics device: it outlives a lost one. The host (surface/host.ts) draws from it. */
import { ItemIndex } from './items';
import type { AnyKind, Cell, Item } from './kind';
import { Placer } from './place';

export type Chosen = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

export class Things {
  readonly index = new ItemIndex();
  readonly placer = new Placer(this.index);
  private on: Chosen = {};
  /** Goes up when somebody changes what there is; not when the ground is filled in flight. */
  edits = 0;
  /** The picture must be drawn again. */
  onChange?: () => void;

  /** Which kinds fill the ground by themselves, with their settings. None until asked for. */
  get chosen(): Chosen { return this.on; }
  set chosen(c: Chosen) { this.on = c; this.changed(); }
  /** Things put by hand: a scene, a test, an edit. */
  put(cell: Cell, kind: AnyKind, items: readonly Item<any, any>[]): void { this.index.put(cell, kind, items); this.changed(); }
  drop(cell: Cell, kind?: AnyKind): void { this.index.drop(cell, kind); this.changed(); }
  /** Nothing stands anywhere and nobody wants to put anything. */
  get none(): boolean { return this.index.size === 0 && Object.keys(this.on).length === 0; }
  private changed(): void { this.edits++; this.onChange?.(); }
}
