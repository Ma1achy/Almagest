/**
 * The web without end. It is told where the eye is; tiles of the catalogue round it are made by others and put into the one
 * tree, and those left far behind are taken out. `tree`, `space` and `sent` are what a picture draws it with (universe.ts Web).
 */
import { convert, universeFrame, type FramePosition } from '../../core/frames';
import type { FlatSpace } from '../../engine/flat-scene';
import type { Jobs } from '../../engine/jobs';
import { Setbacks } from '../../engine/setbacks';
import { WebTree } from '../../engine/web-tree';
import { GROW_S } from '../../engine/growth';
import { WebSea } from '../../engine/web-sea';
import { webTileJobs, type WebTile, type WebTileAsk } from '../../engine/web-work';
import { COARSEST } from '../../universe/field';
import { DEEPEST } from '../../universe/hosts';
import type { LatticeCell, Vec3 } from '../../universe/interface';
import { parentOf, STANDS_FROM } from '../../universe/stands';
import { awayMpc, REACH, reachMpc, SEA_REACH, tileName, tilesRound, widthMpc, type Wanted } from './web-reach';

/** Makes the galaxies of a tile. `urgency`: the higher of two waiting ones is made first. */
export type WebTiles = (tile: LatticeCell, signal: AbortSignal, urgency: () => number) => Promise<WebTile>;

/** Tiles made by the workers of the one queue. */
export const workedTiles = (jobs: Jobs, seed: number): WebTiles => ({ level, cell }, signal, urgency) =>
  jobs.request<WebTile>(webTileJobs, 'tile', { seed, level, cell } satisfies WebTileAsk, 'going', signal, urgency);

export interface WebRule {
  reach?: readonly number[];
  /** Most galaxies held. */ most?: number;
  /** Tiles asked for at once. */ hands?: number;
  /** Galaxies put into the tree at one look, after the first tile of it. */ perLook?: number;
}

/** Held this far beyond its reach, so that a tile on the edge does not come and go. */
const KEEP = 1.25;
/** Levels up to this stand in for what is finer until that is made. */
const STAND_IN = 8;
/** Places are counted anew once the eye is this far from where they are counted from: there a float still tells 0.2 kpc. */
const REBASE_MPC = 2000;
const STEP_MPC = widthMpc(DEEPEST) / 4;

export class EndlessWeb {
  readonly tree = new WebTree();
  readonly space: FlatSpace = { frame: universeFrame(), cell: [0, 0, 0] };
  readonly sent = new Set<number>();
  private wanted: Wanted[] = [];
  private ranks = new Map<string, number>();
  private readonly had = new Map<string, LatticeCell & { galaxies: number }>();
  private readonly asked = new Map<string, AbortController>();
  private came: { tile: Wanted; made: WebTile }[] = [];
  private readonly leaving = new Map<string, LatticeCell & { galaxies?: number; untilS: number }>();
  private coarse = new Map<string, Wanted>();
  private nowS?: number;
  readonly sea: WebSea;
  growsUntilS?: number;
  private readonly setbacks = new Setbacks();
  private places: Vec3[] = [];
  private next = 0;
  private stopped = false;
  private readonly reach: readonly number[];
  private readonly most: number;
  private readonly hands: number;
  private readonly perLook: number;

  /** `wake`: a tile has come, look again. */
  constructor(private readonly tiles: WebTiles, private readonly wake = () => {}, rule: WebRule = {}, seed = 1) {
    this.sea = new WebSea(seed, this.tree.unitMpc);
    this.reach = rule.reach ?? REACH;
    // source: 1.1 million galaxies lie within the reaches above at the catalogue's mean of 0.4 per Mpc^3 (150 Mpc: 6.07 million)
    this.most = rule.most ?? 4_000_000;
    this.hands = rule.hands ?? 32;
    this.perLook = rule.perLook ?? 40_000;
  }

  /** Tiles within reach that are not in yet. */
  get late() { return this.wanted.reduce((n, t) => n + (this.had.has(t.name) ? 0 : 1), 0); }
  get tilesHeld(): Iterable<LatticeCell> { return this.had.values(); }
  get tilesAsked() { return this.asked.size; }
  /** Tiles that go on failing, with the reason. */
  get faults() { return this.setbacks.told.map(why => `web tile ${why}`); }

  /** `eye`: where the eye is. `ahead`: where it will be shortly, so that tiles are made before it is there. */
  look(eye: FramePosition, ahead?: FramePosition, nowS?: number) {
    this.nowS = nowS;
    if (nowS !== undefined) this.tree.settle(nowS);
    const places = [eye, ...ahead ? [ahead] : []].map(p => this.mpc(p));
    if (places.length !== this.places.length || places.some((p, i) => Math.hypot(...p.map((x, a) => x - this.places[i]![a]!)) >= STEP_MPC)) this.want(places);
    this.drop();
    for (const [name, tile] of [...this.leaving].sort(([, a], [, b]) => b.level - a.level))
      if (nowS === undefined || nowS >= tile.untilS) this.finishLeaving(name, tile);
    const at = places[0]!, origin = this.tree.originCell;
    if (Math.max(...at.map((x, a) => Math.abs(x - origin[a]!))) > REBASE_MPC) {
      this.tree.rebase(at.map(Math.round) as Vec3);
      this.sea.rebase(this.tree.originCell);
      this.space.cell = [...this.tree.originCell];
    }
    this.take();
    this.ask();
  }

  private mpc(place: FramePosition): Vec3 {
    const root = universeFrame(), at = convert(place, root);
    return at.cell.map((cell, i) => cell + at.offset[i]! / root.cellSize) as Vec3;
  }

  private want(places: Vec3[]) {
    this.places = places;
    this.wanted = tilesRound(places, this.reach);
    this.roam(places);
    this.ranks = new Map(this.wanted.map(t => [t.name, t.rank]));
    this.next = 0;
    for (const [name, abort] of this.asked) if (!this.ranks.has(name)) { abort.abort(); this.asked.delete(name); }
    this.came = this.came.filter(c => this.ranks.has(c.tile.name));
  }

  /** How far a tile is from the eye and from where it goes, in widths of its own. */
  private widths(tile: LatticeCell) { return Math.min(...this.places.map(at => awayMpc(tile, at))) / widthMpc(tile.level); }

  private roam(places: Vec3[]) {
    const wanted = tilesRound(places, SEA_REACH, STANDS_FROM), first = !this.coarse.size;
    for (const tile of wanted) {
      if (this.coarse.has(tile.name)) continue;
      this.coarse.set(tile.name, tile);
      if (this.stay(tile.name)) continue;
      this.sea.put(tile, undefined, first ? undefined : this.nowS);
      if (!first && this.nowS !== undefined) this.growsUntilS = this.nowS + GROW_S;
    }
    const now = new Set(wanted.map(t => t.name));
    for (const [name, tile] of [...this.coarse].sort(([, a], [, b]) => b.level - a.level)) {
      if (now.has(name) || this.widths(tile) <= KEEP * SEA_REACH[tile.level - STANDS_FROM]!) continue;
      this.coarse.delete(name);
      this.leave(name, tile);
    }
  }

  private leave(name: string, tile: LatticeCell & { galaxies?: number }) {
    const { nowS } = this, leaving = { ...tile, untilS: nowS === undefined ? -Infinity : nowS + GROW_S };
    this.leaving.set(name, leaving);
    if (nowS !== undefined) this.turn(tile, -nowS);
  }

  private turn(tile: LatticeCell, bornS: number) {
    this.tree.growTile(tile, this.sea.growsFrom(tile), bornS);
    this.sea.grow(tile, bornS);
    this.growsUntilS = Math.abs(bornS) + GROW_S;
  }

  private stay(name: string) {
    const tile = this.leaving.get(name);
    if (!tile || this.nowS === undefined) return;
    this.leaving.delete(name);
    this.turn(tile, this.nowS);
    return tile;
  }

  private finishLeaving(name: string, tile: LatticeCell) {
    if (this.sea.holdsUp(tile)) return;
    this.leaving.delete(name);
    this.tree.dropTile(tile);
    this.sea.drop(tile);
  }

  private remove(name: string, tile: LatticeCell & { galaxies: number }) {
    this.had.delete(name);
    this.leave(name, tile);
  }

  private drop() {
    // What is left behind stays while the coarse web round the eye is still on its way, so that there is never nothing to see.
    const standing = this.wanted.some(t => t.level <= STAND_IN && t.rank < 1 && !this.had.has(t.name));
    const out = 2 * reachMpc(COARSEST, this.reach);
    for (const [name, tile] of this.had) {
      if (this.ranks.has(name)) continue;
      const widths = this.widths(tile);
      if (widths <= KEEP * reachMpc(tile.level, this.reach) / widthMpc(tile.level)) continue;
      if (!standing || widths * widthMpc(tile.level) > out) this.remove(name, tile);
    }
    let count = this.tree.count;
    for (const { galaxies = 0 } of this.leaving.values()) count -= galaxies;
    if (count <= this.most) return;
    for (const [name, tile] of [...this.had].sort(([, a], [, b]) => this.widths(b) - this.widths(a) || b.level - a.level)) {
      if (count <= this.most) break;
      if (tile.galaxies) { this.remove(name, tile); count -= tile.galaxies; }
    }
  }

  private parentIn(tile: LatticeCell) {
    const parent = tileName(parentOf(tile));
    return !this.ranks.has(parent) || this.had.has(parent);
  }

  private take() {
    let put = 0;
    for (let i = 0; i < this.came.length && put < this.perLook && this.tree.count < this.most;) {
      const { tile: { name, level, cell }, made: { rows, places } } = this.came[i]!, tile = { level, cell }, { nowS } = this;
      if (!this.parentIn(tile)) { i++; continue; }
      this.came.splice(i, 1);
      i = 0;
      this.tree.addTile(tile, rows, nowS === undefined ? undefined : { from: this.sea.growsFrom(tile), bornS: nowS });
      this.sea.put(tile, places, nowS);
      if (nowS !== undefined) this.growsUntilS = nowS + GROW_S;
      this.had.set(name, { level, cell, galaxies: rows.count });
      put += rows.count;
    }
    if (put && this.came.length && this.tree.count < this.most) this.wake();
  }

  private ask() {
    const waiting = new Set(this.came.map(c => c.tile.name));
    let first = true;
    for (let i = this.next; i < this.wanted.length; i++) {
      const tile = this.wanted[i]!, { name, level, cell, rank } = tile;
      // The tiles the eye is in are asked for even when every hand is taken.
      if (this.tree.count >= this.most || rank >= 1 && (this.asked.size >= this.hands || waiting.size >= 4 * this.hands)) return;
      const settled = this.had.has(name);
      if (settled && first) this.next = i + 1;
      else first = false;
      const back = settled ? undefined : this.stay(name);
      if (back) { this.had.set(name, { level, cell, galaxies: back.galaxies ?? 0 }); continue; }
      if (settled || this.asked.has(name) || waiting.has(name) || this.setbacks.waits(name)) continue;
      const abort = new AbortController();
      this.asked.set(name, abort);
      this.tiles({ level, cell }, abort.signal, () => 100 / (1 + (this.ranks.get(name) ?? rank))).then(made => {
        if (abort.signal.aborted || this.stopped) return;
        this.asked.delete(name);
        this.setbacks.over(name);
        this.came.push({ tile, made });
        this.wake();
      }, (why: unknown) => {
        if (abort.signal.aborted || this.stopped) return;
        this.asked.delete(name);
        setTimeout(() => { if (!this.stopped) this.wake(); }, this.setbacks.add(name, String(why)));
      });
    }
  }

  destroy() {
    this.stopped = true;
    for (const abort of this.asked.values()) abort.abort();
    this.asked.clear();
    this.came = [];
  }
}
