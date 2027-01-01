import { cragSite } from '../../kinds/land/planet/land/page/crag';
import { siteGridOnly } from '../../makers/land/planet-sites/site-place';
import { FACES, root } from '../../kinds/land/planet/land/page/first';
import { atOnce } from '../../makers/cosmos/galaxy/slices';
import { Going } from '../../core/workers/going';
import { heard } from '../../core/workers/spawn';
import { forecastPages, Landing, landingTiles, WAIT_HIGH_M } from './landing';
import { GroundTerms } from './terms';
import { StageMoves } from './stages';
import { groundWishes, type GroundHere } from './wishes';
import { withGroundStar } from '../ages/ground';
import { addressedMaker, type GroundSource } from '../../kinds/land/planet/land/page/addressed';
import { ParentPages } from '../../kinds/land/planet/land/page/parents';
import { madeBytes } from '../../engine/run/memory/buffers';
import { existingWork } from '../../engine/run/jobs/index';
import { COVERED_AT, edgedPages, movedRows, nodeFields, soilRows } from '../../engine/render/matter/surface/soil';
import { BOUNDS_WORDS, isPainted, type Sheet } from '../../engine/render/ground/relief';
import { AgreedGround } from '../../kinds/land/planet/land/ground/agreed';
import { refineGrid } from '../../engine/run/level/refine';
import { cornersOf, groundSamples, middleOf, patchMesh } from '../../kinds/land/planet/land/page/samples';
import type { GroundSamples } from '../../engine/render/matter/gives';
import { spin, unit } from '../../core/math/vec';
import { CELLS, STORE, direction, faceOf, nodeAt } from '../../core/math/geometry/cube';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { STILL_TEXEL_PX, TEXEL_PX } from '../../engine/run/level/texels';
import { detailShare, fitted, patchOf, texelKm, type GroundView } from '../../kinds/land/planet/land/ground/ask';
import { UNMADE_KM, boundsKm, choose, lowestKm, unseenUnderWater, waterOverKm, type Heights, type Read } from '../../kinds/land/planet/land/ground/choose';
import type { Page } from '../../makers/land/planet-sites/land/pack';
import { endsOf, unevenOf, type Land } from '../../makers/land/planet-sites/land/ground/relief';
import { standingWaterM } from '../../makers/land/planet-sites/standing-water';
import type { PageMaker } from '../../kinds/land/planet/land/page/maker';
import type { Patch } from '../../kinds/land/planet/land/ground/patch';
import { ENTRIES, PageTable, type PageName } from '../../kinds/land/planet/land/page/table';
import { SIDE, Underlay, openEdges, walls } from '../../kinds/land/planet/land/ground/under';
import { groundColour } from '../../engine/render/debug-picture/cells';
import type { FlatScene } from '../../engine/render/debug-picture/scene';
import { grid } from '../../engine/render/debug-picture/surface/sphere';
import { Setbacks } from '../../engine/run/jobs/setbacks';
import type { Extent } from '../../engine/render/level/world';

// source: requested 2,000 ground patches, plus space for their parents
const ROOM = 3072;
const KEPT = ENTRIES / 4;
// source: OURS, ground that no eye looks at yet stands eight times as coarse, as much as a flight may blur it (level/forecast.ts)
const COARSER = 8;
// source: OURS, the ring round the eye stands until it has gone a fifth of its height
const ROUND_MOVES = 0.2, LOWEST_KM = 0.01;
// source: kinds/land/planet/requests.ts, a page before any is told, and over how many the mean runs
const PAGE_MS = 12, PAGES_TOLD = 16;
interface ViewAhead extends GroundView { chosen?: boolean; coarse?: true; inS?: number }
// source: OURS, coarse ground stands as far as the eye comes in three times the longest way of work
const FARTHER = 3;
const farther = (from: GroundView, view: ViewAhead): ViewAhead => {
  const at = unit(view.eye.map((x, k) => from.eye[k]! + FARTHER * (x - from.eye[k]!)) as Vec3), away = Math.hypot(...view.eye);
  return { ...view, inS: view.inS && FARTHER * view.inS, eye: [at[0] * away, at[1] * away, at[2] * away] };
};
const roundViews = (view: GroundView): GroundView[] => {
  const up = unit(view.eye), turns = Array.from({ length: 8 }, (_, k) => k * Math.PI / 4);
  return turns.slice(1).map(angleRad => ({ ...view, axes: [spin(view.axes[0], up, angleRad), spin(view.axes[1], up, angleRad), spin(view.axes[2], up, angleRad)] }));
};
// source: a step of a sixteenth moves no corner by more than a tenth of a texel of the picture
const SHARES = 16;
export { SIDE };
// source: tools/perf/filling.test.ts, pages of 1.7 ms from six makers in the 45 ms that a slow frame takes, and half as many again
const MOST_ASKED = 256;
export function pageRequest(land: Land, radiusM: number, name: PageName, depthBar?: number) {
  return { land, radiusM, ...name, ...depthBar !== undefined && { depthBar } };
}

export interface GroundDelivery { land: Land; radiusM: number; name: PageName; page: Page | Patch }
const TOGETHER = 64;
// source: OURS, a piece of the worker that makes the pictures ends within 8 ms, and the last page begun may take two of them
const SHARE_MS = 6;
// source: OURS, a page parted in time takes the place of one wrong by 2 pixels; ground wrong by more is on its way in, and each finer page of it shows at once
const ARRIVING_PX = 4;
// source: a world is first drawn from its charter, then with its climate, a slow place coarse, each place without the forms of its districts, and all last as they were solved
const STAGES = ['form', 'climate', 'coarse', 'plain', undefined] as const;
// source: OURS, seconds in which what grows and lies on a world comes in over ground that stood bare before it, and the share of a picture that may still be bare when it begins
const FORMS_PX = .9, GROWS_S = .8, LAST_BARE = .02;

export type { Patch };

export interface PatchView {
  add(frame: number, points: Vec3[], level: number, page: Patch, squares: Float64Array): void;
}

export function squaresPx(points: readonly Vec3[], { eye, axes, focalPx, widthPx, heightPx }: GroundView, uneven = false) {
  const [right, down, back] = axes, side = SIDE + 1, out = new Float64Array(SIDE * SIDE), xy = new Float64Array(2 * points.length).fill(NaN);
  points.forEach((p, i) => {
    const d = p.map((x, k) => x / 1000 - eye[k]!), z = -(d[0]! * back[0] + d[1]! * back[1] + d[2]! * back[2]);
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
  private readonly relief: boolean;
  private readonly footM: number;
  private readonly heights: Heights;
  private readonly seaKm?: number;
  private readonly texels = new Uint8Array(KEPT);
  private readonly agreed?: AgreedGround;
  private readonly bare = new Uint8Array(KEPT);
  private readonly blending = new Map<number, GroundSamples & { pointsM: Vec3[] }>();
  private readonly shares = new Float32Array(KEPT);
  private readonly shownIn = new Uint32Array(KEPT);
  private readonly isChosen = (slot: number) => this.shownIn[slot] === this.picture;
  private isShown(slot: number) { return (this.front?.shownIn ?? this.shownIn)[slot] === (this.front?.picture ?? this.picture); }
  private readonly fresh = new Set<number>();
  private readonly points: Vec3[][] = [];
  private readonly parents = new ParentPages();
  private readonly samples: (GroundSamples & { pointsM: Vec3[] } | undefined)[] = [];
  private readonly bases: (GroundSamples & { pointsM: Vec3[] } | undefined)[] = [];
  private readonly costs = new Float64Array(KEPT);
  private readonly sizes = new Uint32Array(KEPT);
  private readonly guesses = new Map<number, object>();
  private readonly made: (object | undefined)[] = [];
  costMs = 0;
  bytes: number;
  private readonly fields: (Patch | undefined)[] = [];
  private readonly under = new Underlay(KEPT);
  private readonly unmade: Vec3[][] = [];
  readonly landing = new Landing();
  readonly terms = new GroundTerms();
  readonly stages = new StageMoves();
  private picture = 0;
  private readonly pending = new Map<string, Asked>();
  private asks = 0;
  private arrivals = 0;
  private lastView?: GroundView;
  private pageMs = PAGE_MS;
  private ring?: { eye: Vec3; names: readonly PageName[]; whole: boolean; arrivals: number };
  private contentFrom?: string;
  private arriving = true;
  private seenFrom = '';
  private rests = false;
  private wanted = 0;
  private readonly answers: { name: PageName; page: Page | Patch; ahead: boolean; ms: number; bare?: boolean }[] = [];
  private held: ReadonlySet<string> = new Set();
  private delivered: GroundDelivery[] = [];
  private readonly setbacks = new Setbacks();
  private readonly stuck: string[] = [];
  swaps = 0;
  swapShare = 0;
  private lateNow = 0;
  get late() { return this.front?.late ?? this.lateNow; }
  sheets = 0;
  count = 0;
  beneath = 0;
  constructor(readonly land: Land, readonly radiusM: number, private readonly wake: (pages?: GroundDelivery[]) => void,
    private readonly maker: PageMaker<Page | Patch>, readonly depthBar?: number, source?: GroundSource) {
    if (source) this.maker = addressedMaker(source, withGroundStar(source, maker), () => this.wake());
    this.relief = land.made ? siteGridOnly(land) && !cragSite(land.made) : !land.planet?.giant;
    if (this.relief) this.agreed = new AgreedGround(this.table, radiusM);
    this.uneven = unevenOf(land, radiusM);
    const lowestM = endsOf(land, radiusM).bottom, texelsM = texelKm(radiusM / 1000)(0) * 1000;
    // source: twice the width of a face's texel, below the ball that stands for a face and the sag of its chords
    this.footM = this.uneven ? Math.max(0.01 * radiusM, radiusM + lowestM) : radiusM - 2 * texelsM;
    const waterM = standingWaterM(land);
    this.seaKm = waterM === undefined ? undefined : waterM / 1000;
    this.heights = { waterKm: this.seaKm, low: new Float32Array(KEPT), high: new Float32Array(KEPT), uneven: this.uneven, guessKm: (slot, below) => this.guessKm(slot, below), ...this.uneven && { unmadeKm: lowestM / 1000 } };
    this.bytes = madeBytes([this.table, this.heights, this.under, this.costs, this.sizes, this.shownIn]);
  }

  seen(underSea: boolean) {
    const waterKm = underSea ? undefined : this.seaKm;
    if (this.heights.waterKm === waterKm) return;
    this.heights.waterKm = waterKm;
    this.contentFrom = undefined;
  }

  draw(out: FlatScene, frame: number, view: GroundView, patches?: PatchView) {
    for (const patch of this.select(view)) this.flat(out, frame, patch, view, patches);
  }

  private mesh(slot: number, samples: GroundSamples & { pointsM: Vec3[] }) {
    const { table } = this, parent = table.above(slot);
    const points = this.points[slot] = samples.pointsM;
    // source: three double coordinates per vertex plus the packed soil rows
    const gridBytes = points.length * 3 * Float64Array.BYTES_PER_ELEMENT + (samples.rows?.byteLength ?? 0) + (samples.relief?.byteLength ?? 0);
    const fine = this.blending.get(slot);
    const bytes = gridBytes + (fine && fine !== samples ? gridBytes + samples.shares.byteLength : 0);
    this.bytes += bytes - this.sizes[slot]!;
    this.sizes[slot] = bytes;
    this.samples[slot] = parent < 0 ? samples : { ...samples, above: table.nameOf(parent) };
  }

  prepare(radiusPx: number, view: GroundView | undefined, nowS: number, soon = false) {
    const ready = this.terms.prepare(this.maker, this.land, this.radiusM, radiusPx, this.setbacks, pages => {
      for (const { name, page } of pages ?? []) this.answers.push({ name, page, ms: 0, ahead: false });
      this.wake(pages);
    }, view ? 'screen' : soon ? 'pressed' : 'chosen');
    if (!ready && view) this.landing.follow(this.table, this.radiusM, view, nowS);
    return ready;
  }

  private needsTerms(slot: number) {
    const stage = this.fields[slot]?.stage;
    if (stage === 'coarse') return this.terms.solving === 'solved';
    if (stage === 'plain') return !!this.maker.districted;
    return !!stage && (stage === 'form' ? this.terms.told !== 'form' : !this.terms.told);
  }

  private stood?: { readonly shown: GroundPatch[]; readonly from: string; readonly arrivals: number };
  private stateOf(blended: boolean) { return [this.rests, this.terms.solving, this.terms.told, !!this.maker.districted, this.heights.waterKm, blended, this.setbacks.retries.length].join(); }

  // source: OURS, from the same place over the same pages the last choice stands
  private stands(view: GroundView, blended: boolean) {
    const { stood } = this;
    return (this.rests || !!this.lateNow || !this.whole) && this.seenFrom === JSON.stringify(view) && stood && stood.arrivals === this.arrivals && !this.answers.length && !this.moves && stood.from === this.stateOf(blended) ? stood.shown : undefined;
  }

  select(view: GroundView, blended = false, nowS = 0): GroundPatch[] {
    if (this.going.open) { this.going.go(Infinity); this.front = undefined; }
    const stood = this.stands(view, blended);
    if (stood) { this.count = this.beneath = 0; return stood; }
    return this.shown = atOnce(this.steps(view, blended, nowS));
  }

  // source: OURS, a choice that takes longer than its share of a picture goes on in the next one, and until it is whole the last one is drawn as it was
  private eyeNow?: Vec3;
  selectWithin(view: GroundView, nowS: number, ms = SHARE_MS): GroundPatch[] {
    this.eyeNow = view.eye;
    if (!this.agreed) return this.select(view, true, nowS);
    if (!this.going.open) {
      const stood = this.stands(view, true);
      if (stood) { this.count = this.beneath = 0; return stood; }
      this.front = { samples: [...this.samples], points: [...this.points], covered: this.under.covered.slice(), shownIn: this.shownIn.slice(), picture: this.picture, late: this.late, whole: this.whole };
      this.going.begin(this.steps(view, true, nowS));
    } else this.comeIn(nowS);
    const made = this.going.go(ms);
    if (made) { this.front = undefined; return this.shown = made.value; }
    this.count = this.beneath = 0;
    return this.shown;
  }
  private readonly going: Going<GroundPatch[]> = new Going(() => this.wake());
  private shown: GroundPatch[] = [];
  private front?: { readonly samples: readonly (GroundSamples & { pointsM: Vec3[] } | undefined)[]; readonly points: readonly Vec3[][]; readonly covered: ArrayLike<number>; readonly shownIn: Uint32Array; readonly picture: number; readonly late: number; readonly whole: boolean };

  private *steps(view: GroundView, blended: boolean, nowS: number): Generator<void, GroundPatch[]> {
    const { radiusM, table, answers, under } = this;
    const from = JSON.stringify(view), same = this.seenFrom === from;
    this.seenFrom = from;
    this.rests &&= same;
    this.stood = undefined;
    const state = this.stateOf(blended);
    const waiting: typeof answers = [];
    for (const answer of answers.sort((a, b) => a.name.level - b.name.level || a.name.face - b.name.face || (a.name.i >> 1) - (b.name.i >> 1) || (a.name.j >> 1) - (b.name.j >> 1))) {
      const { name, page, ahead, ms, bare } = answer;
      yield;
      if (this.clothed && 'heightM' in page && page.stage === 'form') continue;
      if (name.level && table.find(aboveOf(name)) < 0) {
        waiting.push(answer);
        continue;
      }
      const previous = table.find(name);
      const slot = table.take(name, this.picture, true);
      if (slot < 0) {
        if (ahead) continue;
        this.setback(nameKey(name), 'no room to keep it');
        continue;
      }
      this.costMs += ms - this.costs[slot]!;
      this.costs[slot] = ms;
      this.made[slot] = page;
      if (ahead) this.guesses.set(slot, page);
      else this.guesses.delete(slot);
      const bounds = boundsKm(page);
      this.heights.low[slot] = bounds.low; this.heights.high[slot] = bounds.high;
      const pointsM = patchMesh(radiusM, name, page);
      const own = groundSamples(this.land, radiusM, name, page, pointsM);
      this.texels[slot] = Number(!!own.relief);
      const fine = { ...own, pointsM };
      if (this.agreed) this.agreed.put(slot, name.level, previous < 0, this.store(name, page, fine), nowS);
      const shown = previous >= 0 ? this.blending.get(slot) ?? this.samples[slot] : undefined;
      const fading = !this.agreed && this.terms.begin(slot, shown, fine, view, nowS);
      this.arrivals++;
      this.bare[slot] = Number(!!bare);
      if (previous >= 0 && 'heightM' in page) this.stages.note(nameKey(name), this.fields[slot], page);
      this.fields[slot] = 'heightM' in page ? page : undefined;
      this.blending.delete(slot);
      this.shares[slot] = 1;
      if (previous < 0) this.fresh.add(slot);
      this.mesh(slot, fading && shown ? shown : fine);
      if (this.agreed) this.bases[slot] = fine;
    }
    answers.length = 0;
    answers.push(...waiting);
    // source: OURS, a page that is made and waits for the one above it is asked for no second time
    this.held = new Set(answers.map(({ name }) => nameKey(name)));
    this.terms.advance(nowS, (slot, grid) => {
      this.blending.delete(slot);
      this.shares[slot] = 1;
      this.mesh(slot, grid);
    });
    this.picture++;
    this.lastView = view;
    if (this.land.planet && !this.land.planet.giant || siteGridOnly(this.land)) {
      this.landing.follow(table, radiusM, view, nowS, (name, ahead) => {
        if (this.whole) this.ask(name, view.focalPx, ahead, true);
      }, slot => this.needsTerms(slot), this.picture, slot => !this.fields[slot]?.stage && !this.terms.changing(slot));
    }
    yield;
    const { pages, texelPx } = this.read(view);
    this.wanted = pages.length;
    this.count = this.beneath = this.lateNow = this.sheets = this.asks = 0;
    const { waterKm } = this.heights, overKm = waterKm === undefined ? undefined : waterOverKm([view], radiusM / 1000, waterKm);
    const here = this.here(view), dry = new Set<string>();
    // source: OURS, a page can only stand under those above it, so one that is guessed to lie deep under water is wanted all the same where a page below it is guessed to show
    const sunk = (read: Read) => overKm !== undefined && read.name.level > 0 && unseenUnderWater(here.highKm(read), overKm);
    if (overKm !== undefined) for (let n = pages.length - 1; n >= 0; n--) {
      const { name, slot } = pages[n]!;
      if (slot >= 0 || sunk(pages[n]!) && !dry.has(nameKey(name))) continue;
      for (const key of [name, aboveOf(name)]) dry.add(nameKey(key));
    }
    const drowned = (read: Read) => sunk(read) && !dry.has(nameKey(read.name));
    for (const read of pages) {
      const { slot } = read;
      if (slot < 0) this.lateNow += Number(!drowned(read));
      else {
        table.want(slot, this.picture);
        this.shownIn[slot] = this.picture;
        if ((this.needsTerms(slot) || this.fields[slot]?.stage === 'plain') && !drowned(read)) this.lateNow++;
      }
    }
    // source: OURS, ground too deep under water to be seen is not asked for its climate, so the land does not wait for it
    this.grow(pages.filter(read => !drowned(read)), nowS);
    const radiusKm = radiusM / 1000, widthKm = texelKm(radiusKm), shown: GroundPatch[] = [], lacking: GroundPatch[] = [];
    if (this.agreed) {
      const stood = pages.filter(({ slot }) => slot >= 0);
      under.cover(stood, slot => table.above(slot), slot => { const { i, j } = table.nameOf(slot); return (i & 1) + 2 * (j & 1); });
      yield* this.agreed.settle(stood.map(({ slot, name }) => ({ slot, name, covered: under.covered[slot]! })), view, nowS, (slot, sheet) => { this.lay(slot, sheet); }, this.arriving);
    } else {
      this.blend(pages, view, blended ? texelPx : 0);
      this.bytes -= this.parents.bytes;
      this.parents.fit(pages, table, this.under, this.samples, this.blending);
      this.bytes += this.parents.bytes;
      this.lower(pages, widthKm);
    }
    yield;
    if (this.whole) this.wish(overKm === undefined ? pages : pages.filter(read => !drowned(read)), view, here, this.held);
    else this.askRoots(view.focalPx, view);
    this.holdsUp(waiting, pages, drowned);
    yield;
    for (const read of pages) {
      const { name, slot } = read, { face, level, i, j } = name, { mid, reach } = patchOf(radiusKm, face, level, i, j);
      const overKm = this.uneven && slot >= 0 ? (this.heights.low[slot]! + this.heights.high[slot]!) / 2 : 0;
      const awayKm = Math.hypot(...mid.map((x, k) => x * (radiusKm + overKm) - view.eye[k]!)), distanceKm = slot < 0 ? Math.max(awayKm - reach, .001) : awayKm;
      const covered = slot >= 0 && under.covered[slot] === 15;
      let edges = slot < 0 || this.wanted <= 6 && !this.lateNow ? 0 : openEdges(table, this.isChosen, name, this.drawn(slot), this.drawn);
      if (slot >= 0 && !covered && this.samples[slot]!.relief) edges = 15;
      if (slot >= 0) edges |= under.covered[slot]! << COVERED_AT;
      (slot < 0 ? lacking : shown).push({ name, slot, edges, ...slot < 0 && drowned(read) && { drowned: true as const }, distanceM: distanceKm * 1000, radiusM: reach * 1000, errorM: widthKm(level) * 1000 });
    }
    if (same && !this.rests && this.whole && !this.lateNow && !this.moves) {
      this.rests = true;
      this.wake();
    }
    shown.push(...lacking.sort((a, b) => b.errorM / b.distanceM - a.errorM / a.distanceM));
    this.stood = { shown, from: state, arrivals: this.arrivals };
    return shown;
  }

  // source: OURS, an answer may wait only for a page that is itself on its way or told late; one that waits for nothing and is wanted is a fault, and one that nobody wants any more is let go
  private holdsUp(waiting: typeof this.answers, pages: readonly Read[], drowned: (read: Read) => boolean) {
    this.stuck.length = 0;
    if (!waiting.length) return;
    const wanted = new Set(pages.filter(read => !drowned(read)).map(({ name }) => nameKey(name))), held = new Set(waiting.map(({ name }) => nameKey(name)));
    for (const { name } of waiting) {
      const key = nameKey(name), above = nameKey(aboveOf(name));
      if (held.has(above) || wanted.has(above) || this.pending.has(above) || this.setbacks.waits(above)) continue;
      if (wanted.has(key)) this.stuck.push(`${key} waits for ${above}, which is neither asked for nor late`);
      this.answers.splice(this.answers.findIndex(answer => answer.name === name), 1);
    }
  }

  private here(view: GroundView): GroundHere {
    const { heights, texels, fields } = this, guessed = new Map<PageName, number>();
    const heightKm = ({ slot, name }: Read) => {
      if (slot >= 0) return (heights.low[slot]! + heights.high[slot]!) / 2;
      const had = guessed.get(name);
      if (had !== undefined) return had;
      const guess = guessKm(name);
      guessed.set(name, guess);
      return guess;
    };
    const guessKm = (name: PageName) => {
      let above = name;
      while (above.level) {
        above = aboveOf(above);
        const from = this.table.find(above);
        if (from >= 0) return this.guessKm(from, name);
      }
      return 0;
    };
    const highKm = (read: Read) => read.slot >= 0 ? heights.high[read.slot]! : heightKm(read);
    const reliefOf = ({ slot }: Read) => {
      if (slot >= 0 && texels[slot]) return 'own' as const;
      const stage = slot >= 0 ? fields[slot]?.stage : this.terms.told;
      return this.relief && stage !== 'form' && stage !== 'climate' && !(slot >= 0 && this.bare[slot]) ? 'wanted' as const : undefined;
    };
    return { lowestKm: lowestKm(this.table, heights, 0, [view.eye], UNMADE_KM), heightKm, highKm, relief: reliefOf };
  }

  private wish(pages: readonly Read[], view: GroundView, here: GroundHere, answered: ReadonlySet<string>) {
    const seenFrom = [...view.eye, ...view.axes.flat(), view.focalPx, view.widthPx, view.heightPx, this.arrivals, this.rests, this.terms.solving, this.terms.told, this.maker.districted].join();
    if (seenFrom === this.contentFrom) return;
    const renew = (most: number, bare: boolean) => {
      for (const { slot, name } of pages) if (slot >= 0 && this.asks < most && (this.fields[slot]?.stage === 'form') === bare && this.needsTerms(slot) && !answered.has(nameKey(name))) {
        this.asks++;
        this.ask(name, this.fields[slot]?.stage === 'plain' ? FORMS_PX : view.focalPx, false, false, !!this.texels[slot]);
      }
    };
    // source: OURS, ground that stands from its form alone has the wrong colour over the whole picture, so it gets its climate before finer ground comes, and leaves half the asking to that
    renew(MOST_ASKED / 2, true);
    const path = this.landing.lacking > 0 && !this.setbacks.told.length;
    const wishes = groundWishes(pages, view, this.radiusM / 1000, here);
    this.arriving = (wishes[0]?.errorPx ?? 0) > ARRIVING_PX;
    for (const { name, slot, errorPx, relief } of wishes) {
      if (slot >= 0 && relief) this.sheets++;
      // source: OURS, the way down to the feet comes first, and no sheet, ten times as dear as a page, takes a hand from it
      if (slot >= 0 && path || answered.has(nameKey(name)) || this.asks >= MOST_ASKED) continue;
      this.asks++;
      this.ask(name, errorPx, false, false, relief && !path);
    }
    renew(MOST_ASKED, false);
    this.lateNow += this.sheets;
    this.contentFrom = this.asks ? undefined : seenFrom;
  }

  private store({ level }: PageName, page: Page | Patch, { relief, names, shares, rows }: GroundSamples) {
    const stage = STAGES.indexOf('heightM' in page ? page.stage as typeof STAGES[number] : undefined);
    return { stage, corners: () => 'heightM' in page && page.sheet || cornersOf(this.radiusM, level, page, { names, shares, rows }), ...relief && { texels: { relief, middleM: middleOf(page) } } };
  }

  private lay(slot: number, { relief, middleM }: Sheet) {
    const base = this.bases[slot]!, { face, level, i, j } = this.table.nameOf(slot), step = CELLS / SIDE;
    const pointsM = base.pointsM.map((_, n): Vec3 => {
      const x = n % (SIDE + 1) * step, y = Math.floor(n / (SIDE + 1)) * step, d = direction(face, nodeAt(level, i * CELLS + x), nodeAt(level, j * CELLS + y));
      const r = this.radiusM + middleM + relief[BOUNDS_WORDS + (y + 1) * STORE + x + 1]!;
      return [d[0] * r, d[1] * r, d[2] * r];
    });
    const grid = { ...base, pointsM, relief, ...isPainted(relief) && { painted: true as const } };
    this.mesh(slot, { ...grid, rows: movedRows(grid) });
  }

  private guessKm(slot: number, below: PageName) {
    const from = this.table.nameOf(slot), wide = 2 ** (below.level - from.level);
    return this.heightKm(slot, (below.i + .5) / wide - from.i, (below.j + .5) / wide - from.j);
  }

  // source: OURS, the height of the ground as it is drawn, passages and all, straight under the eye
  get feet(): { eye: Vec3; heightM: number } | undefined {
    const eye = this.eyeNow ?? this.lastView?.eye;
    if (!eye) return;
    const { face, u, v } = faceOf(eye);
    let feetM: number | undefined;
    for (const name of [root(face), ...landingTiles(this.radiusM, eye)]) {
      const slot = this.table.find(name);
      if (slot < 0 || !this.isShown(slot)) continue;
      const wide = 2 ** name.level;
      feetM = this.overKm((this.front?.points ?? this.points)[slot]!, (u + 1) / 2 * wide - name.i, (v + 1) / 2 * wide - name.j) * 1000;
    }
    return feetM === undefined ? undefined : { eye, heightM: feetM };
  }

  // source: OURS, an eye that is still elsewhere asks for the ground it will stand on, has it chosen, and learns how high it lies, so that its first picture there has both
  open(view: GroundView, nowS: number, elsewhere: boolean): { heightM?: number; fault?: string } {
    const fault = this.faults[0], { eye, focalPx } = view;
    if (!this.prepare(focalPx, undefined, nowS, true)) return { fault };
    const feet = landingTiles(this.radiusM, eye), lacks = [...FACES.map(root), ...feet].some(name => !this.holds(name));
    if (lacks && (this.askFeet(view, focalPx, 'pressed') || !this.whole && this.askRoots(focalPx))) return { fault };
    const { u, v } = faceOf(eye), name = [root(faceOf(eye).face), ...feet].filter(name => this.holds(name)).at(-1)!, wide = 2 ** name.level, key = nameKey(name);
    const waits = this.answers.find(answer => nameKey(answer.name) === key), points = waits ? patchMesh(this.radiusM, name, waits.page) : this.points[this.table.find(name)]!;
    const heightM = 1000 * this.overKm(points, (u + 1) / 2 * wide - name.i, (v + 1) / 2 * wide - name.j);
    if (elsewhere) {
      this.selectWithin({ ...view, eye: eye.map(x => x * (1 + heightM / (1000 * Math.hypot(...eye)))) as Vec3 }, nowS);
      if (this.front) return { fault };
    }
    return { heightM };
  }
  private holds(name: PageName) { return this.table.find(name) >= 0 || this.answers.some(answer => nameKey(answer.name) === nameKey(name)); }

  private heightKm(slot: number, u: number, v: number) { return this.overKm(this.points[slot]!, u, v); }

  private overKm(points: readonly Vec3[], u: number, v: number) {
    const x = SIDE * u, y = SIDE * v, row = SIDE + 1;
    const a = Math.min(SIDE - 1, Math.floor(x)), b = Math.min(SIDE - 1, Math.floor(y)), s = x - a, t = y - b;
    const at = (n: number) => Math.hypot(...points[n]!), k = b * row + a;
    return ((1 - t) * ((1 - s) * at(k) + s * at(k + 1)) + t * ((1 - s) * at(k + row) + s * at(k + row + 1)) - this.radiusM) / 1000;
  }

  private get moves() { return !!this.terms.moving || !!this.agreed?.moving || this.growsFromS !== undefined; }
  get passing() { return this.moves || !!this.front; }

  bareShare = 0;
  private growsFromS?: number;
  // source: OURS, what grows on a world comes in once in a visit; a page that comes later brings its own with it, and one still made without the climate is asked for again
  private clothed = false;
  private unseenForms = true;
  private grow(pages: readonly Read[], nowS: number) {
    if (!this.whole) return;
    if (this.clothed) { this.comeIn(nowS); return; }
    const stand = pages.filter(({ slot }) => slot >= 0), bare = stand.filter(({ slot }) => this.fields[slot]?.stage === 'form').length;
    if (bare > LAST_BARE * stand.length) { this.bareShare = 1; return; }
    this.clothed = true;
    if (!this.bareShare) return;
    this.growsFromS = nowS;
    this.comeIn(nowS);
  }

  private comeIn(nowS: number) {
    if (this.growsFromS === undefined) return;
    const t = Math.min(1, Math.max(0, (nowS - this.growsFromS) / GROWS_S));
    this.bareShare = 1 - t * t * (3 - 2 * t);
    if (t === 1) this.growsFromS = undefined;
  }

  standingFrom() {
    const pages: Record<string, number> = {};
    for (let slot = 0; slot < KEPT; slot++) if (this.isShown(slot)) {
      const from = this.fields[slot]?.stage ?? 'solved';
      pages[from] = (pages[from] ?? 0) + 1;
    }
    const { feet } = this;
    return { pages, feet: feet && { heightM: feet.heightM, overM: 1000 * Math.hypot(...feet.eye) - this.radiusM - feet.heightM }, bare: this.bareShare, late: this.late, passing: this.passing, map: this.terms.told, solving: this.terms.solving };
  }

  // source: measured at the shore of seed 1, the widest pages have some 1,400 km between their corners and lay 386 m under the ground at the feet, so near ground comes at first in one piece with the pages that lead down to them
  private feetAsked = false;
  get drawable() { return this.front ? this.front.whole : this.whole; }
  get whole() { return FACES.every(face => this.table.find(root(face)) >= 0); }

  private askFeet({ eye }: Pick<GroundView, 'eye'>, radiusPx: number, reason: 'pressed' | 'screen' = 'screen') {
    const { land, radiusM, maker } = this;
    if (!maker.feet || land.made || land.planet?.giant || this.setbacks.waits('feet') || 1000 * Math.hypot(...eye) > radiusM + WAIT_HIGH_M) return false;
    if (this.feetAsked) return true;
    const names = [...FACES.map(root), ...landingTiles(radiusM, eye)].filter(name => !this.holds(name));
    if (!names.length) return false;
    this.feetAsked = true;
    heard(maker.feet({ land, radiusM, names, ...this.terms.preview && { preview: this.terms.preview } }, reason, () => radiusPx).then(pages => {
      this.feetAsked = false;
      for (const [n, page] of pages.entries()) this.answers.push({ name: names[n]!, page, ms: 0, ahead: false });
      this.wake(pages.map((page, n) => ({ land, radiusM, name: names[n]!, page })));
    }, why => { this.feetAsked = false; this.setback('feet', String(why)); }), 'The first ground down to the feet');
    return true;
  }

  askRoots(radiusPx: number, view?: GroundView) {
    if (view && this.askFeet(view, radiusPx)) return FACES.length;
    let missing = 0;
    for (const face of FACES) if (this.table.find(root(face)) < 0) {
      missing++;
      this.ask(root(face), radiusPx, false);
    }
    return missing;
  }

  private blend(pages: readonly Read[], view: GroundView, texelPx: number) {
    const { table, blending, shares, fresh, radiusM } = this, radiusKm = radiusM / 1000, widthKm = texelKm(radiusKm);
    for (const [slot, fine] of blending) if (table.wanted[slot] !== this.picture) {
      this.mesh(slot, fine);
      blending.delete(slot);
      shares[slot] = 1;
    }
    for (const { slot, name } of pages) {
      const parent = slot < 0 ? -1 : table.above(slot);
      if (parent < 0) continue;
      const { face, level, i, j } = name, overKm = this.uneven ? (this.heights.low[slot]! + this.heights.high[slot]!) / 2 : 0;
      // source: OURS, a page with its own texels differs from the one above by less than two pixels, so it is shown as it is
      const exact = texelPx && !(blending.get(slot) ?? this.samples[slot]!).relief ? detailShare(view, radiusKm, patchOf(radiusKm, face, level, i, j), overKm, widthKm(level), texelPx) : 1;
      const share = Math.round(exact * SHARES) / SHARES;
      if (fresh.delete(slot) && share > 0) { this.swaps++; this.swapShare += share; }
      if (share === shares[slot]) continue;
      shares[slot] = share;
      const fine = blending.get(slot) ?? this.samples[slot]!;
      if (share === 1) { blending.delete(slot); this.mesh(slot, fine); continue; }
      blending.set(slot, fine);
      const { pointsM, fields, shares: soils } = refineGrid(this.samples[parent]!, fine, SIDE, name, share, nodeFields);
      const samples = { ...fine, pointsM, shares: soils, detailShare: share * (fine.detailShare ?? 1) };
      samples.rows = soilRows(samples, fields);
      this.mesh(slot, samples);
    }
  }

  private lower(pages: readonly Read[], widthKm: (level: number) => number) {
    const { under, table } = this;
    under.begin(pages.flatMap(({ slot }) => slot < 0 ? [] : [slot]));
    for (let k = pages.length - 1; k >= 0; k--) {
      const { name, slot } = pages[k]!;
      if (slot >= 0) under.draw(slot, table.above(slot), name.i, name.j, widthKm(name.level) * 1000);
    }
  }

  private read(view: GroundView, leastPx = this.rests ? STILL_TEXEL_PX : TEXEL_PX) {
    const { table } = this, finest = this.land.planet?.giant ? 4 : undefined;
    const ask = (texelPx: number) => choose(table, this.heights, 0, this.radiusM / 1000, [view], texelPx, Infinity, finest);
    let texelPx = leastPx, pages = ask(texelPx);
    while (pages.length > ROOM) pages = ask(texelPx = fitted(texelPx, pages.length, ROOM));
    return { pages, texelPx };
  }

  middle({ name: { face, level, i, j } }: GroundPatch): Vec3 {
    const at = (k: number) => nodeAt(level, (k + .5) * CELLS), [x, y, z] = direction(face, at(i), at(j));
    return [x * this.radiusM, y * this.radiusM, z * this.radiusM];
  }

  private readonly drawn = (slot: number) => this.under.mesh(slot, this.parents.at(slot)?.pointsM ?? this.points[slot]!);

  private readonly edged = edgedPages();

  page({ slot, edges }: GroundPatch) {
    const grid = this.parents.at(slot) ?? (this.front?.samples ?? this.samples)[slot];
    return grid && edges ? this.edged(grid, edges) : grid;
  }

  flat(out: FlatScene, frame: number, { name, slot, edges }: GroundPatch, view: GroundView, patches?: PatchView) {
    if (slot >= 0) {
      const guess = this.guesses.get(slot);
      if (guess) { existingWork()?.measures.used(guess); this.guesses.delete(slot); }
      const points = this.front?.points[slot] ?? this.drawn(slot), covered = (this.front?.covered ?? this.under.covered)[slot]!;
      const field = this.fields[slot], drawn = this.made[slot];
      if (drawn && covered !== 15) { existingWork()?.drawn(drawn); this.made[slot] = undefined; }
      if (patches && field) patches.add(frame, points, name.level, field, seen(squaresPx(points, view, this.uneven), covered));
      else grid(out, frame, points, SIDE, groundColour(name.level));
      const parent = this.table.above(slot);
      walls(out, frame, name, edges, points, parent < 0 ? undefined : this.drawn(parent), this.footM, groundColour(name.level));
      if (covered === 15) this.beneath++;
      else this.count++;
      return;
    }
    // source: kinds/land/planet/land/ground/choose.ts UNMADE_KM, deeper than any ground; of a small ball, the width of a face's texel
    if (!name.level) {
      const lowM = this.uneven ? this.footM - this.radiusM : -Math.min(-UNMADE_KM * 1000, texelKm(this.radiusM / 1000)(0) * 1000);
      const points = this.unmade[name.face] ??= patchMesh(this.radiusM, name, { heightM: new Float64Array((SIDE + 1) ** 2).fill(lowM) } as Patch);
      grid(out, frame, points, SIDE, groundColour(0));
      if (this.late !== this.wanted) walls(out, frame, name, 15, points, undefined, this.footM, groundColour(0));
    }
  }

  private ask(name: PageName, errorPx: number, ahead: boolean, chosen = false, relief = false) {
    const { pending, land, radiusM, answers, picture } = this;
    const key = nameKey(name);
    if (this.setbacks.waits(key) || this.held.has(key)) return;
    const had = pending.get(key);
    if (had && (!had.ahead || ahead && had.chosen === chosen)) {
      if (ahead && !had.ahead) return;
      Object.assign(had, { picture, errorPx, ahead });
      return;
    }
    const asked: Asked = { picture, errorPx, ahead, chosen };
    pending.set(key, asked);
    const request = pageRequest(land, radiusM, name, this.depthBar);
    asked.drop = this.maker.ask({ ...request, ...this.terms.preview && { preview: this.terms.preview }, ...this.terms.solving === 'coarse' && { coarse: true }, ...relief && { relief: true } }, (page, ms) => {
      if (pending.get(key) !== asked) return;
      pending.delete(key);
      this.setbacks.over(key);
      if (!relief) this.pageMs += (ms - this.pageMs) / PAGES_TOLD;
      answers.push({ name, page, ms, ahead: asked.ahead, bare: relief && !('relief' in page && page.relief) });
      this.delivered.push({ land, radiusM, name, page });
      if (!chosen && name.level > 0 && 'heightM' in page && this.delivered.length < TOGETHER && (asked.ahead ? pending.size > 0 : [...pending.values()].some(p => !p.ahead))) return;
      this.wake(this.delivered);
      this.delivered = [];
    }, why => {
      if (pending.get(key) !== asked) return;
      pending.delete(key);
      this.setback(key, why);
    }, ahead ? chosen ? 'chosen' : 'perhaps' : 'screen', () => asked.errorPx);
    had?.drop?.();
  }
  private setback(key: string, why: string) { this.setbacks.add(key, why, () => this.wake()); }

  get opening() { return this.maker.opening?.() ?? []; }
  get shownFields() { return this.fields.filter((field, slot) => field && this.isShown(slot)) as Patch[]; }
  get retries() { return this.setbacks.retries; }
  get faults() { return [...this.stuck, ...this.setbacks.told].map(text => 'ground ' + text); }

  private round(): readonly PageName[] {
    const view = this.lastView!, { ring } = this, heightKm = Math.max(LOWEST_KM, Math.hypot(...view.eye) - this.radiusM / 1000);
    if (ring && (ring.whole || ring.arrivals === this.arrivals) && Math.hypot(...view.eye.map((x, k) => x - ring.eye[k]!)) < ROUND_MOVES * heightKm) return ring.names;
    const names = new Map<string, PageName>();
    let whole = true;
    for (const turned of roundViews(view)) for (const { name, slot } of this.read(turned, COARSER * TEXEL_PX).pages) { names.set(nameKey(name), name); whole &&= slot >= 0; }
    this.ring = { eye: view.eye, names: [...names.values()], whole, arrivals: this.arrivals };
    return this.ring.names;
  }

  private readAhead(view: ViewAhead) {
    const most = view.chosen || view.inS === undefined ? Infinity : view.inS * 1000 * (existingWork()?.hands ?? 1) / this.pageMs;
    let texelPx = view.coarse ? COARSER * TEXEL_PX : TEXEL_PX, { pages } = this.read(view, texelPx);
    while (texelPx < COARSER * TEXEL_PX && pages.filter(({ slot }) => slot < 0).length > most) ({ pages } = this.read(view, texelPx *= Math.SQRT2));
    return { pages, fine: texelPx === TEXEL_PX };
  }

  end(views: readonly ViewAhead[] = [], round = false) {
    const { table, picture, pending } = this;
    if (this.front) return;
    if (!this.whole && this.terms.preparing) return;
    let room = KEPT - this.wanted, asks = 0;
    if (pending.size <= MOST_ASKED / 4 || ![...pending.values()].some(p => !p.ahead)) {
      for (const [turn, view] of [...views, ...views.flatMap(view => view.coarse && this.lastView ? [farther(this.lastView, view)] : [])].entries()) {
        if (room <= 0 || asks >= MOST_ASKED) break;
        const { pages, fine } = this.readAhead(view), order = () => 1 / (2 + (view.inS ?? turn) + ++asks / MOST_ASKED);
        const ahead = this.land.planet && !this.land.planet.giant || siteGridOnly(this.land) ? forecastPages(table, this.radiusM, view, pages) : pages;
        for (const { name, slot } of ahead) {
          if (slot >= 0 && table.wanted[slot] === picture) continue;
          if (slot < 0 && (pending.get(nameKey(name))?.picture === picture || this.held.has(nameKey(name)))) continue;
          if (room-- <= 0 || asks >= MOST_ASKED) break;
          if (slot >= 0) table.want(slot, picture);
          else this.ask(name, order(), true, view.chosen);
        }
        if (!fine || pages.some(({ slot }) => slot < 0)) continue;
        for (const { name, relief } of groundWishes(pages, view, this.radiusM / 1000, this.here(view))) {
          if (asks >= MOST_ASKED) break;
          if (relief && pending.get(nameKey(name))?.picture !== picture) this.ask(name, order(), true, view.chosen, true);
        }
      }
      if (round && this.lastView && this.whole) for (const name of this.round()) {
        const slot = table.find(name);
        if (slot >= 0) table.want(slot, picture);
        else if (asks < MOST_ASKED && room-- > 0 && pending.get(nameKey(name))?.picture !== picture) this.ask(name, 1 / (MOST_ASKED + ++asks), true);
      }
    }
    this.renewUnseen();
    for (const [key, asked] of pending) if (asked.picture < picture) {
      pending.delete(key);
      asked.drop?.();
    }
  }
  // source: OURS, ground made before the climate that no eye sees yet gets it while the hands have nothing in view to do, so that it is right when the eye comes to it
  private renewUnseen() {
    if (!this.clothed || !this.unseenForms || this.pending.size > MOST_ASKED / 4) return;
    let left = 0;
    for (const slot of this.table.slots()) if (this.fields[slot]?.stage === 'form' && left++ < MOST_ASKED / 4) {
      this.ask(this.table.nameOf(slot), 1 / (2 * MOST_ASKED + left), true, false, !!this.texels[slot]);
    }
    this.unseenForms = left > 0;
  }
  rest() {
    for (const [slot, fine] of this.blending) this.mesh(slot, fine);
    this.blending.clear();
    this.shares.fill(1);
    for (const { drop } of this.pending.values()) drop?.();
    this.pending.clear();
    this.setbacks.clear();
  }
  close() { this.rest(); this.maker.stop(); }
}

export { patchMesh, root };
const aboveOf = (name: PageName): PageName => ({ ...name, level: name.level - 1, i: name.i >> 1, j: name.j >> 1 });
const nameKey = ({ face, level, i, j }: PageName) => [face, level, i, j].join('/');

interface Asked { chosen: boolean; picture: number; errorPx: number; ahead: boolean; drop?: (() => void) | void }

type SlotOrPending = number;
export interface GroundPatch extends Extent { name: PageName; edges: number; slot: SlotOrPending; readonly drowned?: true }
