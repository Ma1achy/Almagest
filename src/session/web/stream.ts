import { cameraFocalPx, type CameraState } from '../../engine/render/camera/flight/state';
import { type FlightFrames } from '../../core/physics/frames/flight';
import { convert, universeFrame, type FramePosition } from '../../core/physics/frames/coordinates';
import type { FlatSpace } from '../../engine/render/debug-picture/scene';
import type { Jobs } from '../../engine/run/jobs/queue';
import { Setbacks } from '../../engine/run/jobs/setbacks';
import type { TileBounds } from '../../engine/simulate/web/entries';
import { WebTree } from '../../engine/render/web/tree';
import { GROW_S } from '../../engine/run/level/growth';
import { classifyFrustum, webFrustum, type Box } from '../../engine/render/level/web';
import { WebSea } from '../../engine/render/web/sea';
import { webTileJobs, type TileAnswer, type WebTile, type WebTileAsk } from '../../engine/simulate/web/work';
import type { CatalogueCauses } from '../../universe/catalogue/cosmology';
import { TODAY, type Now } from '../../universe/time/now';
import { COARSEST } from '../../universe/address/field';
import { DEEPEST } from '../../universe/catalogue/hosts';
import type { LatticeCell, Vec3 } from '../../universe/interface';
import { parentOf, STANDS_FROM, standsErrorMpc, stoodFor, type Stood } from '../../universe/web/stands';
import { awayMpc, REACH, reachMpc, SEA_REACH, tileName, tilesRound, widthMpc, type Wanted } from '../web/reach';

export type WebTiles = (tile: LatticeCell, signal: AbortSignal, urgency: () => number, now: Now) => Promise<TileAnswer>;

export const workedTiles = (jobs: Jobs, seed: number, causes?: CatalogueCauses): WebTiles => ({ level, cell }, signal, urgency, now) =>
  jobs.request<TileAnswer>(webTileJobs, 'tile', { seed, level, cell, now, causes } satisfies WebTileAsk, 'going', signal, urgency);

export interface WebRule {
  population?: (epoch: Now) => readonly Stood[] | undefined;
  reach?: readonly number[];
    most?: number;
    hands?: number;
    perLook?: number;
}

const KEEP = 1.25;
const STAND_IN = 8;
const MOST_WAITING = 128;
const REBASE_MPC = 2000;
const STEP_MPC = widthMpc(DEEPEST) / 4;
// source: REACH chooses the web's levels so: at the edge of each one's reach its parent's marks, off by 8 to 15 px of a picture 1,080 px high and 60 degrees wide, stand for good
const ERROR_PX = 15;
// source: OURS, what is not in the picture comes after all that is, and of it what would be widest first
const UNSEEN = 1e-6;
const NEAREST_MPC = 1;
// source: galaxy jobs go by their radius in pixels (galaxies.ts), and one as wide as this comes before any tile
const MOST_URGENT = 100;

// source: OURS, so many galaxies a tile must be expected to put into the picture to be waited for
const LEAST_EXPECTED = .1;
const FINER = Array.from({ length: DEEPEST + 1 }, (_, level) => stoodFor(level - 1).number);

export interface Look {
  epoch?: Now;
  about?: FramePosition;
  ahead?: readonly FramePosition[];
  nowS?: number;
  seen?: { camera: CameraState; frames: FlightFrames };
}
interface HeldTile extends LatticeCell { galaxies: number; eta: number; bounds?: TileBounds }
interface Rated { readonly tile: Wanted; readonly wide: number; readonly errorMpc: number; readonly box: Box; errorPx: number; seen: boolean; here: boolean; late: boolean }

const ratedOf = (tile: Wanted, origin: Vec3): Rated => {
  const wide = widthMpc(tile.level), half = wide / 2, [midX, midY, midZ] = tile.cell.map((c, a) => (c + .5) * wide - origin[a]!) as Vec3;
  return { tile, wide, errorMpc: standsErrorMpc(tile.level - 1), box: { midX, midY, midZ, halfX: half, halfY: half, halfZ: half }, errorPx: 0, seen: false, here: false, late: false };
};
const sizeOf = ({ errorPx, seen }: Rated) => errorPx * (seen ? 1 : UNSEEN);
const before = (a: Rated, b: Rated) => sizeOf(b) - sizeOf(a) || a.tile.level - b.tile.level || (a.tile.name < b.tile.name ? -1 : 1);

export class EndlessWeb {
  readonly tree = new WebTree();
  readonly space: FlatSpace = { frame: universeFrame(), cell: [0, 0, 0] };
  readonly sent = new Set<number>();
  private wanted: Wanted[] = [];
  private names = new Set<string>();
  private rated = new Map<string, Rated>();
  private readonly had = new Map<string, HeldTile>();
  private readonly asked = new Map<string, AbortController>();
  private came: { tile: Wanted; made: WebTile }[] = [];
  private readonly leaving = new Map<string, LatticeCell & Partial<HeldTile> & { untilS: number }>();
  private coarse = new Map<string, Wanted>();
  private nowS?: number;
  private epoch = TODAY;
  private populationEta?: number;
  private readonly population?: WebRule['population'];
  private finer = FINER;
  readonly sea: WebSea;
  growsUntilS?: number;
  private readonly refused = new Map<string, string>();
  private readonly setbacks = new Setbacks();
  private places: Vec3[] = [];
  private stopped = false;
  private readonly reach: readonly number[];
  private readonly most: number;
  private readonly hands: number;
  private readonly perLook: number;

  constructor(private readonly tiles: WebTiles, private readonly wake: (behind: boolean) => void = () => {}, rule: WebRule = {}, seed = 1, private readonly turned = () => {}) {
    this.sea = new WebSea(seed, this.tree.unitMpc);
    this.population = rule.population;
    this.reach = rule.reach ?? REACH;
    // source: 1.1 million galaxies lie within the reaches above at the catalogue's mean of 0.4 per Mpc^3 (150 Mpc: 6.07 million)
    this.most = rule.most ?? 4_000_000;
    this.hands = rule.hands ?? 32;
    this.perLook = rule.perLook ?? 40_000;
  }

  get late() { let n = 0; for (const { late } of this.rated.values()) if (late) n++; return n; }
  get coming() { return this.rated.size; }
  get tilesHeld(): Iterable<LatticeCell> { return this.had.values(); }
  hasTile(tile: LatticeCell, eta: number) { return this.had.get(tileName(tile))?.eta === eta; }
  get tilesAsked() { return this.asked.size; }
  get faults() { return [...this.refused.values(), ...this.setbacks.told.map(why => `web tile ${why}`)]; }

  prime(tile: LatticeCell, { rows, places }: WebTile, now: Now) {
    this.epoch = now;
    const bounds = this.tree.addTile(tile, rows);
    this.sea.put(tile, places);
    this.hold(tileName(tile), { ...tile, galaxies: rows.count, eta: now.eta, bounds });
  }

  cancelWork() {
    for (const abort of this.asked.values()) abort.abort();
    this.asked.clear();
    this.came = [];
    this.setbacks.clear();
  }

  look(eye: FramePosition, { about, ahead = [], nowS, seen, epoch = TODAY }: Look = {}) {
    this.nowS = nowS;
    if (nowS !== undefined) this.tree.settle(nowS);
    const nearest = [eye, ...about ? [about] : []], places = [...nearest, ...ahead].map(p => this.mpc(p));
    const changed = epoch.eta !== this.epoch.eta;
    if (changed) {
      this.cancelWork();
      this.epoch = epoch;
    }
    if (this.population && this.populationEta !== epoch.eta) {
      this.populationEta = epoch.eta;
      const population = this.population(epoch);
      this.sea.usePopulation(population);
      this.finer = population ? FINER.map((usual, level) => population[level - 1]?.number ?? usual) : FINER;
    }
    if (changed || places.length !== this.places.length || places.some((p, i) => Math.hypot(...p.map((x, a) => x - this.places[i]![a]!)) >= STEP_MPC)) this.want(places);
    this.drop();
    for (const [name, tile] of [...this.leaving].sort(([, a], [, b]) => b.level - a.level))
      if (nowS === undefined || nowS >= tile.untilS) this.finishLeaving(name, tile);
    const at = places[0]!, origin = this.tree.originCell;
    if (Math.max(...at.map((x, a) => Math.abs(x - origin[a]!))) > REBASE_MPC) {
      this.tree.rebase(at.map(Math.round) as Vec3);
      this.sea.rebase(this.tree.originCell);
      this.rated = new Map([...this.rated.values()].map(({ tile }) => [tile.name, ratedOf(tile, this.tree.originCell)]));
      this.space.cell = [...this.tree.originCell];
    }
    this.rate(places.slice(0, nearest.length), seen);
    this.take();
    this.ask();
  }

  private rate(looked: readonly Vec3[], seen: Look['seen']) {
    const frustum = seen && webFrustum(seen.camera, seen.frames, this.space, this.tree.originCell), focalPx = seen ? cameraFocalPx(seen.camera) : 1;
    const solidAngle = seen ? seen.camera.width * seen.camera.height / focalPx ** 2 : Infinity;
    let turned = false;
    for (const one of this.rated.values()) {
      const { tile, wide, box, late } = one;
      const bounds = this.had.get(tile.name)?.bounds;
      let away = Infinity;
      for (const at of this.places) away = Math.min(away, awayMpc(tile, at, bounds));
      one.here = false;
      for (const at of looked) one.here ||= awayMpc(tile, at, bounds) === 0;
      const expected = this.finer[tile.level]! * wide * Math.min(wide ** 2, solidAngle * (awayMpc(tile, looked[0]!, bounds) + wide / 2) ** 2);
      one.seen = one.here || expected > LEAST_EXPECTED && (!frustum || classifyFrustum(box, frustum) > 0);
      one.errorPx = one.errorMpc * focalPx / Math.max(NEAREST_MPC, away);
      one.late = one.here || one.seen && one.errorPx > ERROR_PX;
      turned ||= one.late !== late && this.asked.has(tile.name);
    }
    if (turned) this.turned();
  }

  private urgency(name: string) {
    const one = this.rated.get(name);
    return one ? MOST_URGENT * sizeOf(one) / (MOST_URGENT + sizeOf(one)) : 0;
  }

  private mpc(place: FramePosition): Vec3 {
    const root = universeFrame(), at = convert(place, root);
    return at.cell.map((cell, i) => cell + at.offset[i]! / root.cellSize) as Vec3;
  }

  private want(places: Vec3[]) {
    this.places = places;
    this.wanted = tilesRound(places, this.reach);
    this.roam(places);
    this.names = new Set(this.wanted.map(t => t.name));
    for (const [name, tile] of this.had) {
      if (!tile.bounds || this.names.has(name) || !places.some(at => awayMpc(tile, at, tile.bounds) <= reachMpc(tile.level, this.reach))) continue;
      this.names.add(name);
      this.wanted.push({ level: tile.level, cell: tile.cell, name });
    }
    for (const name of this.refused.keys()) if (!this.names.has(name)) this.refused.delete(name);
    this.rated = new Map(this.wanted.filter(t => this.lacks(t.name) && !this.blocked(t)).map(t => [t.name, this.rated.get(t.name) ?? ratedOf(t, this.tree.originCell)]));
    for (const [name, abort] of this.asked) if (!this.names.has(name)) { abort.abort(); this.asked.delete(name); }
    this.came = this.came.filter(c => this.names.has(c.tile.name));
  }

  private blocked(tile: LatticeCell) {
    if (!this.refused.size) return false;
    for (let at = tile; at.level >= COARSEST; at = parentOf(at)) if (this.refused.has(tileName(at))) return true;
    return false;
  }

  private lacks(name: string) {
    const held = this.had.get(name);
    return !held || held.eta !== this.epoch.eta;
  }

  private widths(tile: LatticeCell & { bounds?: TileBounds }) { return Math.min(...this.places.map(at => awayMpc(tile, at, tile.bounds))) / widthMpc(tile.level); }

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

  private leave(name: string, tile: LatticeCell & Partial<HeldTile>) {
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

  private remove(name: string, tile: HeldTile) {
    this.had.delete(name);
    const wanted = this.names.has(name) && this.wanted.find(t => t.name === name);
    if (wanted) this.rated.set(name, ratedOf(wanted, this.tree.originCell));
    this.leave(name, tile);
  }

  private drop() {
    const standing = this.wanted.some(t => t.level <= STAND_IN && !this.had.has(t.name) && awayMpc(t, this.places[0]!) === 0);
    const out = 2 * reachMpc(COARSEST, this.reach);
    for (const [name, tile] of this.had) {
      if (this.names.has(name)) continue;
      const widths = this.widths(tile);
      if (widths <= KEEP * reachMpc(tile.level, this.reach) / widthMpc(tile.level)) continue;
      if (!standing || widths * widthMpc(tile.level) > out) this.remove(name, tile);
    }
    let count = this.tree.count;
    for (const { galaxies = 0 } of this.leaving.values()) count -= galaxies;
    if (count <= this.most) return;
    for (const [name, tile] of [...this.had].sort(([, a], [, b]) => this.widths(b) - this.widths(a) || b.level - a.level)) {
      if (count <= this.most) break;
      if (tile.eta !== this.epoch.eta && this.names.has(name)) continue;
      if (tile.galaxies) { this.remove(name, tile); count -= tile.galaxies; }
    }
  }

  private parentIn(tile: LatticeCell) {
    const parent = tileName(parentOf(tile));
    return !this.names.has(parent) || !this.lacks(parent);
  }

  private take() {
    let put = 0;
    for (let i = 0; i < this.came.length && put < this.perLook;) {
      const { tile: { name, level, cell }, made: { rows, places } } = this.came[i]!, tile = { level, cell }, { nowS } = this;
      const held = this.had.get(name);
      if (!this.parentIn(tile) || (!held && this.tree.count >= this.most)) { i++; continue; }
      this.came.splice(i, 1);
      i = 0;
      const growth = nowS === undefined ? undefined : { from: this.sea.growsFrom(tile), bornS: nowS };
      const bounds = held && held.eta !== this.epoch.eta
        ? this.tree.replaceTile(tile, rows, growth)
        : this.tree.addTile(tile, rows, growth);
      this.sea.put(tile, places, nowS);
      if (nowS !== undefined) this.growsUntilS = nowS + GROW_S;
      this.hold(name, { level, cell, galaxies: rows.count, eta: this.epoch.eta, bounds });
      put += rows.count;
    }
    if (put && this.came.length) this.wake(!this.late);
  }

  private hold(name: string, tile: HeldTile) {
    this.had.set(name, tile);
    this.rated.delete(name);
  }

  private next(waiting: ReadonlySet<string>) {
    let best: Rated | undefined;
    for (const one of this.rated.values()) {
      const { name } = one.tile;
      if (this.tree.count >= this.most && !this.had.has(name) && !this.leaving.has(name)) continue;
      if ((!best || before(one, best) < 0) && !this.asked.has(name) && !waiting.has(name) && !this.setbacks.waits(name)) best = one;
    }
    return best;
  }

  private ask() {
    const waiting = new Set(this.came.map(c => c.tile.name));
    for (let one = this.next(waiting); one; one = this.next(waiting)) {
      const { tile, tile: { name, level, cell } } = one;
      if (this.widths(tile) > 0 && (this.asked.size >= this.hands || waiting.size >= MOST_WAITING)) return;
      const back = this.stay(name);
      if (back?.eta !== undefined) {
        const held = { level, cell, galaxies: back.galaxies!, eta: back.eta, bounds: back.bounds };
        if (held.eta === this.epoch.eta) { this.hold(name, held); continue; }
        this.had.set(name, held);
      }
      const abort = new AbortController();
      this.asked.set(name, abort);
      this.tiles({ level, cell }, abort.signal, () => this.urgency(name), this.epoch).then(answer => {
        if (abort.signal.aborted || this.stopped) return;
        this.asked.delete(name);
        this.setbacks.over(name);
        if (answer.ok) this.came.push({ tile, made: answer.value });
        else {
          this.refused.set(name, `web tile ${name}: ${answer.error.message} (${answer.error.index})`);
          for (const [key, one] of this.rated) if (this.blocked(one.tile)) {
            this.rated.delete(key);
            this.asked.get(key)?.abort();
            this.asked.delete(key);
          }
          this.came = this.came.filter(c => this.rated.has(c.tile.name));
        }
        this.wake(!one.late);
      }, (why: unknown) => {
        if (abort.signal.aborted || this.stopped) return;
        this.asked.delete(name);
        this.setbacks.add(name, String(why), () => this.tell(name));
      });
    }
  }

  private tell(name: string) {
    this.wake(!this.rated.get(name)?.late);
  }

  destroy() {
    this.stopped = true;
    this.cancelWork();
  }
}
