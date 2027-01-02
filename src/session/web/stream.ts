import { putBounded } from '../../core/memory/cache';
import { cameraFocalPx, type CameraState } from '../../engine/render/camera/flight/state';
import { type FlightFrames } from '../../core/physics/frames/flight';
import { scale } from '../../core/math/vec';
import { convert, universeFrame, type FramePosition } from '../../core/physics/frames/coordinates';
import type { FlatSpace } from '../../engine/render/debug-picture/scene';
import { ERROR_PX as QUEUE_ERROR_PX } from '../../engine/run/level/choose';
import { PERHAPS_PX } from '../../engine/run/jobs/priority';
import { workCancelled, type Jobs } from '../../engine/run/jobs/queue';
import { solarLuminosityW } from '../../core/physics/constants';
import { irradianceWm2 } from '../../core/physics/light/stellar';
import { mpcToMetres } from '../../engine/simulate/web/entries';
import { behindSolid, DARK, pictureErrorPx, shareOfWhite, type PictureNow } from '../../engine/run/level/picture-error';
import { Setbacks } from '../../engine/run/jobs/setbacks';
import type { TileBounds } from '../../engine/simulate/web/entries';
import { WebTree } from '../../engine/render/web/tree';
import { classifyFrustum, webFrustum, type Box, type WebView } from '../../engine/render/level/web';
import { WebSea } from '../../engine/render/web/sea';
import { webFieldName, webTileJobs, type TileAnswer, type WebTile, type WebTileAsk } from '../../engine/simulate/web/work';
import type { CatalogueCauses } from '../../universe/catalogue/cosmology';
import { TODAY, type Now } from '../../universe/time/now';
import { growthAtScaleFactor } from '../../universe/time/epochs';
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
  growthAtScaleFactor?: (scaleFactor: number) => number;
  reach?: readonly number[];
  most?: number;
  hands?: number;
  perField?: number;
  perLook?: number;
  crewSamples?: boolean;
}

const KEEP = 1.25;
const STAND_IN = 8;
const MOST_WAITING = 128;
// source: OURS, one tile at the hand that holds its field and the next behind it, for other hands wait for tiles of other fields meanwhile
const PER_FIELD = 3;
// source: fields.test.ts, a tile on one of the last fields asked for costs a hundredth of a second and one on another field up to a whole one, so it goes first unless the other is wrong by as many times more pixels
const FIELDS_OPEN = 24, OPEN_WORTH = 16;
const REBASE_MPC = 2000;
const STEP_MPC = widthMpc(DEEPEST) / 4;
// source: REACH chooses the web's levels so: at the edge of each one's reach its parent's marks, off by 8 to 15 px of a picture 1,080 px high and 60 degrees wide, stand for good
const ERROR_PX = 15;
// source: OURS, what is not in the picture comes after all that is, and of it what would be widest first
const UNSEEN = 1e-6;
const NEAREST_MPC = 1;
// source: galaxy jobs go by their radius in pixels (galaxies.ts), and one as wide as this comes before any tile
const MOST_URGENT = 100;
// source: tile make lead time from webTileJobs estimateMs (40 ms) times 4 tiles per shell
const FAST_LEAD_S = 0.25;

// source: OURS, so many galaxies a tile must be expected to put into the picture to be waited for
const LEAST_EXPECTED = .1;
const FINER = Array.from({ length: DEEPEST + 1 }, (_, level) => stoodFor(level - 1).number);

export interface Look {
  epoch?: Now;
  about?: FramePosition;
  ahead?: readonly FramePosition[];
  nowS?: number;
  seen?: { camera: CameraState; frames: FlightFrames };
  now?: PictureNow;
}
interface HeldTile extends LatticeCell { galaxies: number; eta: number; bounds?: TileBounds }
interface Rated { readonly tile: Wanted; readonly field: string; readonly wide: number; readonly errorMpc: number; readonly box: Box; errorPx: number; share: number; seen: boolean; here: boolean; late: boolean }

const ratedOf = (tile: Wanted, origin: Vec3): Rated => {
  const wide = widthMpc(tile.level), half = wide / 2, [midX, midY, midZ] = tile.cell.map((c, a) => (c + .5) * wide - origin[a]!) as Vec3;
  return { tile, field: webFieldName(tile), wide, errorMpc: standsErrorMpc(tile.level - 1), box: { midX, midY, midZ, halfX: half, halfY: half, halfZ: half }, errorPx: 0, share: 1, seen: false, here: false, late: false };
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
  private readonly asked = new Map<string, { abort: AbortController; field: string }>();
  private came: { tile: Wanted; made: WebTile }[] = [];
  private coarse = new Map<string, Wanted>();
  private epoch = TODAY;
  private populationEta?: number;
  private readonly population?: WebRule['population'];
  private readonly growthAtScaleFactor: (scaleFactor: number) => number;
  private finer = FINER;
  readonly sea: WebSea;
  readonly growsUntilS: number | undefined = undefined;
  private readonly refused = new Map<string, string>();
  private readonly setbacks = new Setbacks();
  private readonly open = new Map<string, true>();
  private places: Vec3[] = [];
  private lastEye?: { at: Vec3; nowS: number };
  private speedMpcS = 0;
  private stopped = false;
  private readonly reach: readonly number[];
  private readonly most: number;
  private readonly hands: number;
  private readonly perLook: number;
  private readonly perField: number;

  constructor(private readonly tiles: WebTiles, private readonly wake: (behind: boolean) => void = () => {}, rule: WebRule = {}, seed = 1, private readonly turned = () => {}) {
    this.sea = new WebSea(seed, this.tree.unitMpc, undefined, rule.crewSamples);
    this.population = rule.population;
    this.growthAtScaleFactor = rule.growthAtScaleFactor ?? growthAtScaleFactor;
    this.reach = rule.reach ?? REACH;
    // source: 1.1 million galaxies lie within the reaches above at the catalogue's mean of 0.4 per Mpc^3 (150 Mpc: 6.07 million)
    this.most = rule.most ?? 4_000_000;
    this.hands = rule.hands ?? 32;
    this.perLook = rule.perLook ?? 40_000;
    this.perField = rule.perField ?? PER_FIELD;
  }

  get late() { let n = 0; for (const { late } of this.rated.values()) if (late) n++; return n; }
  get coming() { return this.rated.size; }
  get tilesHeld(): Iterable<LatticeCell> { return this.had.values(); }
  hasTile(tile: LatticeCell, eta: number) { return this.had.get(tileName(tile))?.eta === eta; }
  get tilesAsked() { return this.asked.size; }
  get faults() { return [...this.refused.values(), ...this.setbacks.told.map(why => `web tile ${why}`)]; }
  get currentSpeedMpcS() { return this.speedMpcS; }

  prime(tile: LatticeCell, { rows, places }: WebTile, now: Now) {
    this.epoch = now;
    this.sea.useGrowth(this.growthAtScaleFactor(now.a));
    const bounds = this.tree.addTile(tile, rows);
    this.sea.put(tile, places);
    this.hold(tileName(tile), { ...tile, galaxies: rows.count, eta: now.eta, bounds });
  }

  stand(eye: FramePosition, epoch: Now) {
    this.epoch = epoch;
    this.sea.useGrowth(this.growthAtScaleFactor(epoch.a));
    this.roam([this.mpc(eye)], SEA_REACH.slice(0, 1));
  }

  usePopulation(population: readonly Stood[] | undefined, epoch: Now) {
    this.sea.usePopulation(population, this.growthAtScaleFactor(epoch.a));
    this.finer = population ? FINER.map((usual, level) => population[level - 1]?.number ?? usual) : FINER;
  }

  cancelWork() {
    for (const { abort } of this.asked.values()) abort.abort(workCancelled);
    this.asked.clear();
    this.came = [];
    this.setbacks.clear();
  }

  private finestForSpeed(): number {
    if (!(this.speedMpcS > 0)) return DEEPEST;
    let level = DEEPEST;
    while (level > COARSEST && widthMpc(level) / this.speedMpcS < FAST_LEAD_S) level--;
    return level;
  }

  look(eye: FramePosition, { about, ahead = [], nowS, seen, epoch = TODAY, now = DARK }: Look = {}) {
    const nearest = [eye, ...about ? [about] : []], places = [...nearest, ...ahead].map(p => this.mpc(p));
    const at = places[0]!;
    if (nowS !== undefined) {
      if (this.lastEye && nowS > this.lastEye.nowS) {
        const dt = nowS - this.lastEye.nowS;
        const stepMpc = Math.hypot(at[0] - this.lastEye.at[0], at[1] - this.lastEye.at[1], at[2] - this.lastEye.at[2]);
        this.speedMpcS = stepMpc / dt;
      } else if (this.lastEye && nowS === this.lastEye.nowS) {
        this.speedMpcS = 0;
      }
      this.lastEye = { at: [...at], nowS };
    }
    const changed = epoch.eta !== this.epoch.eta;
    if (changed) {
      this.cancelWork();
      this.epoch = epoch;
      this.sea.useGrowth(this.growthAtScaleFactor(epoch.a));
    }
    if (this.population && this.populationEta !== epoch.eta) {
      this.populationEta = epoch.eta;
      this.usePopulation(this.population(epoch), epoch);
    }
    if (changed || places.length !== this.places.length || places.some((p, i) => Math.hypot(...p.map((x, a) => x - this.places[i]![a]!)) >= STEP_MPC)) this.want(places);
    this.drop();
    const origin = this.tree.originCell;
    if (Math.max(...at.map((x, a) => Math.abs(x - origin[a]!))) > REBASE_MPC) {
      this.tree.rebase(at.map(Math.round) as Vec3);
      this.sea.rebase(this.tree.originCell);
      this.seenFrom = undefined;
      this.rated = new Map([...this.rated.values()].map(({ tile }) => [tile.name, ratedOf(tile, this.tree.originCell)]));
      this.space.cell = [...this.tree.originCell];
    }
    this.rate(places.slice(0, nearest.length), seen, now);
    this.take();
    this.ask();
  }

  private rate(looked: readonly Vec3[], seen: Look['seen'], now: PictureNow) {
    const frustum = seen && webFrustum(seen.camera, seen.frames, this.space, this.tree.originCell), focalPx = seen ? cameraFocalPx(seen.camera) : 1;
    const solidAngle = seen ? seen.camera.width * seen.camera.height / focalPx ** 2 : Infinity;
    const finest = this.finestForSpeed(), from = this.ratedFrom(finest, looked, frustum, focalPx, now);
    if (from === this.seenFrom) return;
    this.seenFrom = from;
    let turned = false;
    for (const one of this.rated.values()) {
      const { tile, wide, box, late } = one;
      const bounds = this.had.get(tile.name)?.bounds;
      let away = Infinity;
      for (const at of this.places) away = Math.min(away, awayMpc(tile, at, bounds));
      one.here = false;
      for (const at of looked) one.here ||= awayMpc(tile, at, bounds) === 0;
      const tooFineForSpeed = tile.level > finest;
      const expected = this.finer[tile.level]! * wide * Math.min(wide ** 2, solidAngle * (awayMpc(tile, looked[0]!, bounds) + wide / 2) ** 2);
      one.seen = !tooFineForSpeed && (one.here || expected > LEAST_EXPECTED && (!frustum || classifyFrustum(box, frustum) > 0));
      const nearestMpc = Math.max(NEAREST_MPC, away), share = this.share(one, looked[0]!, nearestMpc, focalPx, now);
      one.errorPx = tooFineForSpeed ? 0 : pictureErrorPx(one.errorMpc * focalPx / nearestMpc, share);
      one.share = share;
      one.late = !tooFineForSpeed && (one.here && share === 1 || one.seen && one.errorPx > ERROR_PX);
      turned ||= one.late !== late && this.asked.has(tile.name);
    }
    if (turned) this.turned();
  }

  // source: OURS, an eye that stands rates no tile anew: a five hundredth of a radian is two pixels of a picture 1,000 wide, and the nearest galaxy is a megaparsec away
  private seenFrom?: string;
  private ratedFrom(finest: number, looked: readonly Vec3[], frustum: WebView | undefined, focalPx: number, now: PictureNow) {
    const turn = (way: readonly number[]) => way.map(x => Math.round(500 * x)), place = (at: readonly number[]) => at.map(x => Math.round(8 * x / STEP_MPC));
    return JSON.stringify([finest, looked.map(place), this.places.map(place), frustum && [...[frustum.right, frustum.back].map(way => turn(way)), turn([frustum.tx, frustum.ty]), place(frustum.eyeMpc)], Math.round(focalPx),
      now === DARK ? null : Math.round(8 * Math.log2(now.whiteWm2Sr || 1e-99)), now.solids.map(({ way, halfRad }) => turn([...way, halfRad]))]);
  }

  private share({ tile, wide, box }: Rated, eye: Vec3, awayMpc: number, focalPx: number, now: PictureNow) {
    if (now === DARK) return 1;
    const origin = this.tree.originCell, to = [box.midX + origin[0] - eye[0], box.midY + origin[1] - eye[1], box.midZ + origin[2] - eye[2]] as Vec3;
    const middleMpc = Math.hypot(...to), cornerMpc = Math.sqrt(3) * wide / 2;
    if (middleMpc > cornerMpc && behindSolid(scale(to, 1 / middleMpc), Math.asin(cornerMpc / middleMpc), now)) return 0;
    const { lightSun, number } = stoodFor(tile.level - 1), meanSun = number ? lightSun / number : 0;
    return shareOfWhite(irradianceWm2(meanSun * solarLuminosityW, mpcToMetres(awayMpc)) * focalPx ** 2, now);
  }

  private urgency(name: string) {
    const one = this.rated.get(name);
    if (!one?.seen) return 0;
    const px = one.late ? one.errorPx : one.errorPx * QUEUE_ERROR_PX / ERROR_PX;
    return MOST_URGENT * px / (MOST_URGENT + px);
  }
  // source: a cold jump to Mars by day (1 January 2027), 5,318 tiles lie in reach and 832 of them need a field of .3 s each; what daylight or the ground hides is asked for when it would show, whichever way the eye turns
  private hides({ here, share }: Rated) { return !here && share * MOST_URGENT < PERHAPS_PX; }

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
    this.seenFrom = undefined;
    this.rated = new Map(this.wanted.filter(t => this.lacks(t.name) && !this.blocked(t)).map(t => [t.name, this.rated.get(t.name) ?? ratedOf(t, this.tree.originCell)]));
    for (const [name, { abort }] of this.asked) if (!this.names.has(name)) { abort.abort(workCancelled); this.asked.delete(name); }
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

  private roam(places: Vec3[], reach = SEA_REACH) {
    const wanted = tilesRound(places, reach, STANDS_FROM);
    for (const tile of wanted) {
      if (this.coarse.has(tile.name)) continue;
      this.coarse.set(tile.name, tile);
      this.sea.put(tile);
    }
    const now = new Set(wanted.map(t => t.name));
    for (const [name, tile] of [...this.coarse].sort(([, a], [, b]) => b.level - a.level)) {
      if (now.has(name) || this.widths(tile) <= KEEP * SEA_REACH[tile.level - STANDS_FROM]!) continue;
      if (this.sea.holdsUp(tile)) continue;
      this.coarse.delete(name);
      this.sea.drop(tile);
    }
  }

  private remove(name: string, tile: HeldTile) {
    if (this.sea.holdsUp(tile)) return false;
    this.had.delete(name);
    const wanted = this.names.has(name) && this.wanted.find(t => t.name === name);
    if (wanted) this.seenFrom = undefined;
    if (wanted) this.rated.set(name, ratedOf(wanted, this.tree.originCell));
    this.tree.dropTile(tile);
    this.sea.drop(tile);
    return true;
  }

  private drop() {
    const standing = this.wanted.some(t => t.level <= STAND_IN && !this.had.has(t.name) && awayMpc(t, this.places[0]!) === 0);
    const out = 2 * reachMpc(COARSEST, this.reach);
    for (const [name, tile] of [...this.had].sort(([, a], [, b]) => b.level - a.level)) {
      if (this.names.has(name)) continue;
      const widths = this.widths(tile);
      if (widths <= KEEP * reachMpc(tile.level, this.reach) / widthMpc(tile.level)) continue;
      if (!standing || widths * widthMpc(tile.level) > out) this.remove(name, tile);
    }
    let count = this.tree.count;
    if (count <= this.most) return;
    for (const [name, tile] of [...this.had].sort(([, a], [, b]) => this.widths(b) - this.widths(a) || b.level - a.level)) {
      if (count <= this.most) break;
      if (tile.eta !== this.epoch.eta && this.names.has(name)) continue;
      if (tile.galaxies && this.remove(name, tile)) count -= tile.galaxies;
    }
  }

  private parentIn(tile: LatticeCell) {
    const parent = tileName(parentOf(tile));
    return !this.names.has(parent) || !this.lacks(parent);
  }

  private take() {
    let put = 0;
    for (let i = 0; i < this.came.length && put < this.perLook;) {
      const { tile: { name, level, cell }, made: { rows, places } } = this.came[i]!, tile = { level, cell };
      const held = this.had.get(name);
      if (!this.parentIn(tile) || (!held && this.tree.count >= this.most)) { i++; continue; }
      this.came.splice(i, 1);
      i = 0;
      const bounds = held && held.eta !== this.epoch.eta
        ? this.tree.replaceTile(tile, rows)
        : this.tree.addTile(tile, rows);
      this.sea.put(tile, places);
      this.hold(name, { level, cell, galaxies: rows.count, eta: this.epoch.eta, bounds });
      put += rows.count;
    }
    if (put && this.came.length) this.wake(!this.late);
  }

  private hold(name: string, tile: HeldTile) {
    this.had.set(name, tile);
    this.rated.delete(name);
  }

  private first(a: Rated, b: Rated) {
    const size = (one: Rated) => sizeOf(one) * (this.open.has(one.field) ? OPEN_WORTH : 1);
    return size(b) - size(a) || before(a, b);
  }

  private next(waiting: ReadonlySet<string>, onField: ReadonlyMap<string, number>) {
    let best: Rated | undefined;
    const finest = this.finestForSpeed();
    for (const one of this.rated.values()) {
      const { name, level } = one.tile;
      if (level > finest || this.hides(one)) continue;
      if (this.tree.count >= this.most && !this.had.has(name)) continue;
      if ((!best || this.first(one, best) < 0) && !this.asked.has(name) && !waiting.has(name) && !this.setbacks.waits(name)
        && (one.here || (onField.get(one.field) ?? 0) < this.perField)) best = one;
    }
    return best;
  }

  private ask() {
    const waiting = new Set(this.came.map(c => c.tile.name));
    const onField = new Map<string, number>();
    const count = (field: string) => onField.set(field, (onField.get(field) ?? 0) + 1);
    for (const { field } of this.asked.values()) count(field);
    for (let one = this.next(waiting, onField); one; one = this.next(waiting, onField)) {
      const { tile, tile: { name, level, cell } } = one;
      if (this.widths(tile) > 0 && (this.asked.size >= this.hands || waiting.size >= MOST_WAITING)) return;
      const abort = new AbortController();
      this.asked.set(name, { abort, field: one.field });
      count(one.field);
      putBounded(this.open, one.field, true, FIELDS_OPEN);
      this.tiles({ level, cell }, abort.signal, () => this.urgency(name), this.epoch).then(answer => {
        if (abort.signal.aborted || this.stopped) return;
        this.asked.delete(name);
        this.setbacks.over(name);
        if (answer.ok) this.came.push({ tile, made: answer.value });
        else {
          this.refused.set(name, `web tile ${name}: ${answer.error.message} (${answer.error.index})`);
          for (const [key, one] of this.rated) if (this.blocked(one.tile)) {
            this.rated.delete(key);
            this.asked.get(key)?.abort.abort(workCancelled);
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
