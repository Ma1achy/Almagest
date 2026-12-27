import { CELLS, STORE, direction, nodeAt } from '../../core/math/cube';
import type { Vec3 } from '../../core/camera/frames';
import { TEXEL_PX, fitted, patchOf, texelKm, type GroundView } from '../../kinds/planet/land/ground/ask';
import { UNMADE_KM, boundsKm, choose, type Read } from '../../kinds/planet/land/ground/choose';
import type { Page } from '../../kinds/planet/land/page/pack';
import { endsOf, unevenOf, type Land } from '../../kinds/planet/land/ground/relief';
import type { PageMaker } from '../../kinds/planet/land/page/maker';
import type { Patch } from '../../kinds/planet/land/ground/patch';
import { ENTRIES, PageTable, type PageName } from '../../kinds/planet/land/page/table';
import { SIDE, Underlay, cubeEdges, wall } from '../../kinds/planet/land/ground/under';
import { groundColour } from '../../engine/debug-picture/cells';
import type { FlatScene } from '../../engine/debug-picture/scene';
import { grid } from '../../engine/debug-picture/sphere';
import { Setbacks } from '../../engine/jobs/setbacks';
import type { Extent } from '../../engine/world-level';

// source: requested 2,000 ground patches, plus space for their parents
const ROOM = 3072;
/** With what the eye is about to see: as many as the table takes. */
const KEPT = ENTRIES / 4;
export { SIDE };
// source: tools/perf/filling.test.ts, pages of 1.7 ms from six makers in the 45 ms that a slow frame takes, and half as many again
const MOST_ASKED = 256;
export function patchMesh(radiusM: number, { face, level, i, j }: PageName, page: Pick<Page, 'height' | 'midM'> | Patch) {
  const positions: Vec3[] = [];
  for (let y = 0; y <= CELLS; y += CELLS / SIDE) for (let x = 0; x <= CELLS; x += CELLS / SIDE) {
    const d = direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y));
    const h = 'heightM' in page ? page.heightM[positions.length]! : page.midM + page.height[2 * ((y + 1) * STORE + x + 1)]!;
    const r = radiusM + h;
    positions.push([d[0] * r, d[1] * r, d[2] * r]);
  }
  return positions;
}

export interface GroundDelivery { land: Land; radiusM: number; name: PageName; page: Page | Patch }
/** Patches that are shown together, or less when none is missing any more. */
const TOGETHER = 64;

export type { Patch };

export interface PatchView {
  add(frame: number, points: Vec3[], level: number, page: Patch, squares: Float64Array): void;
}

/** Pixels that each small square of a patch covers in the picture; none where it lies beside it, behind the eye or beyond the horizon. */
export function squaresPx(points: readonly Vec3[], { eye, axes, focalPx, widthPx, heightPx }: GroundView, uneven = false) {
  const [right, down, back] = axes, side = SIDE + 1, out = new Float64Array(SIDE * SIDE), xy = new Float64Array(2 * points.length).fill(NaN);
  points.forEach((p, i) => {
    const d = p.map((x, k) => x / 1000 - eye[k]!), z = -(d[0]! * back[0] + d[1]! * back[1] + d[2]! * back[2]);
    // The ground's up there points away from the eye: it is seen from below.
    if (z <= 0 || !uneven && p[0] * d[0]! + p[1] * d[1]! + p[2] * d[2]! >= 0) return;
    xy[2 * i] = focalPx * (d[0]! * right[0] + d[1]! * right[1] + d[2]! * right[2]) / z;
    xy[2 * i + 1] = focalPx * (d[0]! * down[0] + d[1]! * down[1] + d[2]! * down[2]) / z;
  });
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const a = y * side + x, ring = [a, a + 1, a + side + 1, a + side];
    let twice = 0, u = 0, v = 0;
    for (let i = 0; i < 4; i++) {
      const p = 2 * ring[i]!, q = 2 * ring[(i + 1) % 4]!;
      twice += xy[p]! * xy[q + 1]! - xy[p + 1]! * xy[q]!; u += xy[p]! / 4; v += xy[p + 1]! / 4;
    }
    if (Math.abs(u) <= widthPx / 2 && Math.abs(v) <= heightPx / 2) out[y * SIDE + x] = Math.min(Math.abs(twice) / 2, widthPx * heightPx);
  }
  return out;
}

function seen(squares: Float64Array, covered: number) {
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) if (covered >> (2 * Math.floor(2 * y / SIDE) + Math.floor(2 * x / SIDE)) & 1) squares[y * SIDE + x] = 0;
  return squares;
}

export class FlatGround {
  private readonly table = new PageTable(KEPT);
  private readonly uneven: boolean;
  private readonly footM: number;
  private readonly heights: { low: Float32Array; high: Float32Array; uneven: boolean; unmadeKm?: number };
  private readonly points: Vec3[][] = [];
  private readonly fields: (Patch | undefined)[] = [];
  private readonly under = new Underlay(KEPT);
  private readonly unmade: Vec3[][] = [];
  private picture = 0;
  /** By name. */
  private readonly pending = new Map<string, Asked>();
  private asks = 0;
  private wanted = 0;
  private readonly answers: { name: PageName; page: Page | Patch; ahead: boolean }[] = [];
  private ahead: readonly GroundView[] = [];
  /** Which of the views ahead is being made, and the picture that last looked. */
  private turn = 0;
  private looked = 0;
  /** Made, and not told of yet. */
  private fresh: GroundDelivery[] = [];
  /** By name. The patch above stands for each until it is there. */
  private readonly setbacks = new Setbacks();
  late = 0;
  count = 0;
  beneath = 0;
  constructor(readonly land: Land, readonly radiusM: number, private readonly wake: (pages?: GroundDelivery[]) => void,
    private readonly maker: PageMaker<Page | Patch>, readonly depthBar?: number) {
    this.uneven = unevenOf(land, radiusM);
    const lowestM = endsOf(land, radiusM).bottom, texelsM = texelKm(radiusM / 1000)(0) * 1000;
    // source: twice the width of a face's texel, below the ball that stands for a face and the sag of its chords
    this.footM = this.uneven ? Math.max(0.01 * radiusM, radiusM + lowestM) : radiusM - 2 * texelsM;
    this.heights = { low: new Float32Array(KEPT), high: new Float32Array(KEPT), uneven: this.uneven, ...this.uneven && { unmadeKm: lowestM / 1000 } };
  }

  /** Everything of one view at once. */
  draw(out: FlatScene, frame: number, view: GroundView, patches?: PatchView) {
    for (const patch of this.select(view)) this.flat(out, frame, patch, patch.errorM * view.focalPx / patch.distanceM, view, patches);
  }

  /** The patches that this view shows, and after them those it lacks, the nearest first. */
  select(view: GroundView): GroundPatch[] {
    const { radiusM, table, answers } = this;
    for (const { name, page, ahead } of answers) {
      const slot = table.take(name, this.picture, true);
      if (slot < 0) {
        // What this picture shows comes before what a later one may.
        if (ahead) continue;
        this.setback(nameKey(name), 'no room to keep it');
        continue;
      }
      const bounds = boundsKm(page);
      this.heights.low[slot] = bounds.low; this.heights.high[slot] = bounds.high;
      if ('heightM' in page) this.fields[slot] = page;
      this.points[slot] = patchMesh(radiusM, name, page);
      this.under.set(slot, name.face, name.i, name.j, this.points[slot]!, name.level ? this.points[table.above(slot)] : undefined);
    }
    answers.length = 0;
    this.picture++;
    const pages = this.read(view);
    this.wanted = pages.length;
    this.count = this.beneath = this.late = this.asks = 0;
    for (const { slot } of pages) {
      if (slot < 0) this.late++;
      else table.want(slot, this.picture);
    }
    const radiusKm = radiusM / 1000, widthKm = texelKm(radiusKm), shown: GroundPatch[] = [], lacking: GroundPatch[] = [];
    this.lower(pages, widthKm);
    for (const { name, slot } of pages) {
      const { face, level, i, j } = name, { mid, reach } = patchOf(radiusKm, face, level, i, j);
      const overKm = this.uneven && slot >= 0 ? (this.heights.low[slot]! + this.heights.high[slot]!) / 2 : 0;
      const awayKm = Math.hypot(...mid.map((x, k) => x * (radiusKm + overKm) - view.eye[k]!)), distanceKm = slot < 0 ? Math.max(awayKm - reach, .001) : awayKm;
      (slot < 0 ? lacking : shown).push({ name, slot, distanceM: distanceKm * 1000, radiusM: reach * 1000, errorM: widthKm(level) * 1000 });
    }
    return [...shown, ...lacking.sort((a, b) => a.distanceM - b.distanceM)];
  }

  private lower(pages: readonly Read[], widthKm: (level: number) => number) {
    const { under, table } = this;
    under.begin(pages.flatMap(({ slot }) => slot < 0 ? [] : [slot]));
    for (let k = pages.length - 1; k >= 0; k--) {
      const { name, slot } = pages[k]!;
      if (slot >= 0) under.draw(slot, table.above(slot), name.i, name.j, widthKm(name.level) * 1000);
    }
  }

  /** The pages that a view reads: what is made, and what can be made next. Under a page that is not there yet nothing is known, and nothing of it counts. */
  private read(view: GroundView) {
    const { table } = this, finest = this.land.planet?.giant ? 4 : undefined;
    const next = ({ slot, name }: Read) => slot >= 0 || !name.level || table.find({ ...name, level: name.level - 1, i: name.i >> 1, j: name.j >> 1 }) >= 0;
    const ask = (texelPx: number) => choose(table, this.heights, 0, this.radiusM / 1000, [view], texelPx, Infinity, finest).filter(next);
    let texelPx = TEXEL_PX, pages = ask(texelPx);
    // All of the picture a little coarser, not the ground at one's feet alone.
    while (pages.length > ROOM) pages = ask(texelPx = fitted(texelPx, pages.length, ROOM));
    return pages;
  }

  /** Draws a patch that is there and asks for one that is not. */
  flat(out: FlatScene, frame: number, { name, slot }: GroundPatch, errorPx: number, view: GroundView, patches?: PatchView) {
    if (slot >= 0) {
      const points = this.under.mesh(slot, this.points[slot]!), covered = this.under.covered[slot]!;
      if (patches) patches.add(frame, points, name.level, this.fields[slot]!, seen(squaresPx(points, view, this.uneven), covered));
      else grid(out, frame, points, SIDE, groundColour(name.level));
      this.wallEdges(out, frame, name, points);
      if (covered === 15) this.beneath++;
      else this.count++;
      return;
    }
    // source: kinds/planet/land/ground/choose.ts UNMADE_KM, deeper than any ground; of a small ball, the width of a face's texel
    if (!name.level) {
      const lowM = this.uneven ? this.footM - this.radiusM : -Math.min(-UNMADE_KM * 1000, texelKm(this.radiusM / 1000)(0) * 1000);
      const points = this.unmade[name.face] ??= patchMesh(this.radiusM, name, { heightM: new Float64Array((SIDE + 1) ** 2).fill(lowM) } as Patch);
      grid(out, frame, points, SIDE, groundColour(0));
      this.wallEdges(out, frame, name, points);
    }
    // The nearest of this picture; what is farther waits or is taken back.
    if (this.asks++ < MOST_ASKED) this.ask(name, errorPx, false);
  }

  private wallEdges(out: FlatScene, frame: number, { level, i, j }: PageName, points: Vec3[]) {
    if (this.wanted <= 6 && (!this.late || this.late === this.wanted)) return;
    for (const edge of cubeEdges(level, i, j)) wall(out, frame, edge.map(k => points[k]!), this.footM, groundColour(level));
  }

  private ask(name: PageName, errorPx: number, ahead: boolean) {
    const { pending, land, radiusM, answers, picture } = this;
    const key = nameKey(name);
    if (this.setbacks.waits(key)) return;
    const had = pending.get(key);
    if (had) {
      if (ahead && !had.ahead) return;
      Object.assign(had, { picture, errorPx, ahead });
      return;
    }
    const asked: Asked = { picture, errorPx, ahead };
    pending.set(key, asked);
    asked.drop = this.maker.ask({ land, radiusM, ...name, ...(this.depthBar !== undefined ? { depthBar: this.depthBar } : {}) }, page => {
      pending.delete(key);
      this.setbacks.over(key);
      answers.push({ name, page, ahead: asked.ahead });
      this.fresh.push({ land, radiusM, name, page });
      if ('heightM' in page && this.fresh.length < TOGETHER && (asked.ahead || [...pending.values()].some(p => !p.ahead))) return;
      this.wake(this.fresh);
      this.fresh = [];
    }, why => {
      pending.delete(key);
      this.setback(key, why);
    }, 'screen', () => asked.errorPx);
  }
  private setback(key: string, why: string) { setTimeout(() => this.wake(), this.setbacks.add(key, why)); }

  /** What goes on failing. */
  get faults() { return this.setbacks.told.map(text => 'ground ' + text); }

  /** Takes back what this picture no longer asks for, and has made what the eye is about to see. */
  end(views: readonly GroundView[] = []) {
    this.foresee(views);
    for (const [key, { picture, ahead, drop }] of this.pending) if (picture < (ahead ? this.looked : this.picture)) { this.pending.delete(key); drop?.(); }
  }

  /** One view a picture, and the next once that one is whole. */
  private foresee(views: readonly GroundView[]) {
    const { table, picture, pending } = this;
    if (views !== this.ahead) { this.ahead = views; this.turn = 0; }
    const view = views[this.turn];
    if (!view || pending.size > MOST_ASKED / 4) return;
    this.looked = picture;
    let room = KEPT - this.wanted, asks = 0;
    for (const { name, slot } of this.read(view)) {
      if (slot >= 0 && table.wanted[slot] === picture) continue;
      if (!room--) break;
      if (slot >= 0) { table.want(slot, picture); continue; }
      // Less than a pixel: behind all that this picture lacks.
      if (asks++ < MOST_ASKED) this.ask(name, 1 / (2 + this.turn + asks / MOST_ASKED), true);
    }
    if (!asks) this.turn++;
  }
  close() { this.maker.stop(); }
}

const nameKey = ({ face, level, i, j }: PageName) => [face, level, i, j].join('/');

/** Asked for and not here yet. `picture`: the last one that lacked it. */
interface Asked { picture: number; errorPx: number; ahead: boolean; drop?: (() => void) | void }

export interface GroundPatch extends Extent { name: PageName; /** Where it is kept; below 0: not made yet. */ slot: number }
