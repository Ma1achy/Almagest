/** What stands in the world, apart from any graphics device: it outlives a lost one. The host (surface/host.ts) draws from it. */
import { ItemIndex } from './items';
import type { AnyKind, Cell, Item } from '../kind';
import { Placer } from '../place';
import type { BodyScene } from '../worlds/scene';
import type { Draw } from '../surface/draw';
import { remember } from '../surface/level/decisions';

export type Chosen = Readonly<Record<string, Readonly<Record<string, unknown>>>>;

const landsOf = (scene: BodyScene): unknown[] => [scene.laid, ...scene.spheres.flatMap(s => [s.land, s.planet, s.air])];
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
  readonly placer = new Placer(this.index);
  private on: Chosen | null = null; private own: Chosen = {}; private from: readonly unknown[] | null = null;
  /** Goes up when somebody changes what there is; not when the ground is filled in flight. */
  edits = 0;
  /** The picture must be drawn again. */
  onChange?: () => void;

  /** Which kinds fill the ground by themselves, with their settings: those that the scene wants (`Kind.wanted`), or just those that a tool or a test names here; null: the scene's again. */
  get chosen(): Chosen { return this.on ?? this.own; }
  get override(): Chosen | null { return this.on; }
  set chosen(c: Chosen | null) { this.on = c; this.changed(); }
  /** Asks each kind whether it belongs into the scene shown now. A scene is a new record every moment, its worlds' land is not. */
  follow(kinds: readonly AnyKind[], scene: BodyScene | null): void {
    const of = scene ? landsOf(scene) : [];
    if (this.from?.length === of.length && of.every((x, i) => x === this.from![i])) return;
    this.from = of;
    const own = this.ownOf(kinds, scene, of);
    if (JSON.stringify(own) === JSON.stringify(this.own)) return;
    this.own = own; this.changed();
  }
  /** What each kind wants in a scene; the last one asked for is kept. */
  private ownOf(kinds: readonly AnyKind[], scene: BodyScene | null, of: readonly unknown[]): Chosen {
    if (this.asked?.of.length === of.length && of.every((x, i) => x === this.asked!.of[i])) return this.asked.own;
    const own: Record<string, Readonly<Record<string, unknown>>> = {};
    if (scene) for (const k of kinds) { const w = k.wanted?.(scene); if (w) own[k.id] = w; }
    this.asked = { of, own };
    return own;
  }
  private asked: { of: readonly unknown[]; own: Chosen } | null = null;
  /** Will anything stand in this scene, which need not be the one shown? */
  wantedIn(kinds: readonly AnyKind[], scene: BodyScene): boolean {
    return this.index.size > 0 || Object.keys(this.on ?? this.ownOf(kinds, scene, landsOf(scene))).length > 0;
  }
  /** Things put by hand: a scene, a test, an edit. */
  put(cell: Cell, kind: AnyKind, items: readonly Item<any, any>[]): void { this.index.put(cell, kind, items); this.changed(); }
  drop(cell: Cell, kind?: AnyKind): void { this.index.drop(cell, kind); this.changed(); }
  /** Nothing stands anywhere and nobody wants to put anything. */
  get none(): boolean { return this.index.size === 0 && Object.keys(this.chosen).length === 0; }
  private changed(): void { this.edits++; this.onChange?.(); }
}
