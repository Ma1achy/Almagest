/**
 * The web without end. It is told where the eye is; tiles of the catalogue round it are made by others and put into the one
 * tree, and those left far behind are taken out. `tree`, `space` and `sent` are what a picture draws it with (levels.ts Universe).
 */
import { convert, universeFrame, type FramePosition } from '../../core/frames';
import type { FlatSpace } from '../../engine/flat-scene';
import type { Jobs } from '../../engine/jobs';
import { Setbacks } from '../../engine/setbacks';
import { WebTree } from '../../engine/web-tree';
import { webTileJobs, type WebTileAsk } from '../../engine/web-work';
import { COARSEST } from '../../universe/field';
import type { FarEntries, LatticeCell, Vec3 } from '../../universe/interface';
import { awayMpc, REACH, reachMpc, tilesRound, widthMpc, type Wanted } from './web-reach';

/** Makes the galaxies of a tile. `urgency`: the higher of two waiting ones is made first. */
export type WebTiles = (tile: LatticeCell, signal: AbortSignal, urgency: () => number) => Promise<FarEntries>;

/** Tiles made by the workers of the one queue. */
export const workedTiles = (jobs: Jobs, seed: number): WebTiles => ({ level, cell }, signal, urgency) =>
  jobs.request<FarEntries>(webTileJobs, 'tile', { seed, level, cell } satisfies WebTileAsk, 'going', signal, urgency);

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
/** The wanted tiles are worked out again after a move of this. */
const STEP_MPC = 1;

export class EndlessWeb {
  readonly tree = new WebTree();
  readonly space: FlatSpace = { frame: universeFrame(), cell: [0, 0, 0] };
  readonly sent = new Set<number>();
  private wanted: Wanted[] = [];
  private ranks = new Map<string, number>();
  private readonly had = new Map<string, LatticeCell & { galaxies: number }>();
  private readonly asked = new Map<string, AbortController>();
  private came: { tile: Wanted; rows: FarEntries }[] = [];
  private readonly setbacks = new Setbacks();
  private places: Vec3[] = [];
  private next = 0;
  private stopped = false;
  private readonly reach: readonly number[];
  private readonly most: number;
  private readonly hands: number;
  private readonly perLook: number;

  /** `wake`: a tile has come, look again. */
  constructor(private readonly tiles: WebTiles, private readonly wake = () => {}, rule: WebRule = {}) {
    this.reach = rule.reach ?? REACH;
    // source: 1.1 million galaxies lie within the reaches above at the catalogue's mean of 0.4 per Mpc^3 (150 Mpc: 6.07 million)
    this.most = rule.most ?? 4_000_000;
    this.hands = rule.hands ?? 8;
    this.perLook = rule.perLook ?? 40_000;
  }

  /** Tiles within reach that are not in yet. */
  get late() { return this.wanted.reduce((n, t) => n + (this.had.has(t.name) ? 0 : 1), 0); }
  get tilesHeld(): Iterable<LatticeCell> { return this.had.values(); }
  get tilesAsked() { return this.asked.size; }
  /** Tiles that go on failing, with the reason. */
  get faults() { return this.setbacks.told.map(why => `web tile ${why}`); }

  /** `eye`: where the eye is. `ahead`: where it will be shortly, so that tiles are made before it is there. */
  look(eye: FramePosition, ahead?: FramePosition) {
    const places = [eye, ...ahead ? [ahead] : []].map(p => this.mpc(p));
    if (places.length !== this.places.length || places.some((p, i) => Math.hypot(...p.map((x, a) => x - this.places[i]![a]!)) >= STEP_MPC)) this.want(places);
    this.drop();
    const at = places[0]!, origin = this.tree.originCell;
    if (Math.max(...at.map((x, a) => Math.abs(x - origin[a]!))) > REBASE_MPC) {
      this.tree.rebase(at.map(Math.round) as Vec3);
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
    this.ranks = new Map(this.wanted.map(t => [t.name, t.rank]));
    this.next = 0;
    for (const [name, abort] of this.asked) if (!this.ranks.has(name)) { abort.abort(); this.asked.delete(name); }
    this.came = this.came.filter(c => this.ranks.has(c.tile.name));
  }

  /** How far a tile is from the eye and from where it goes, in widths of its own. */
  private widths(tile: LatticeCell) { return Math.min(...this.places.map(at => awayMpc(tile, at))) / widthMpc(tile.level); }

  private remove(name: string, tile: LatticeCell) {
    this.tree.dropTile(tile);
    this.had.delete(name);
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
    if (this.tree.count <= this.most) return;
    for (const [name, tile] of [...this.had].sort(([, a], [, b]) => this.widths(b) - this.widths(a) || b.level - a.level)) {
      if (this.tree.count <= this.most) break;
      if (tile.galaxies) this.remove(name, tile);
    }
  }

  private take() {
    let put = 0;
    while (this.came.length && put < this.perLook && this.tree.count < this.most) {
      const { tile: { name, level, cell }, rows } = this.came.shift()!;
      this.tree.addTile({ level, cell }, rows);
      this.had.set(name, { level, cell, galaxies: rows.count });
      put += rows.count;
    }
    if (this.came.length && this.tree.count < this.most) this.wake();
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
      if (settled || this.asked.has(name) || waiting.has(name) || this.setbacks.waits(name)) continue;
      const abort = new AbortController();
      this.asked.set(name, abort);
      this.tiles({ level, cell }, abort.signal, () => 100 / (1 + (this.ranks.get(name) ?? rank))).then(rows => {
        if (abort.signal.aborted || this.stopped) return;
        this.asked.delete(name);
        this.setbacks.over(name);
        this.came.push({ tile, rows });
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
