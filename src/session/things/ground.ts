import { placedOver, standingOn } from '../../makers/land/planet-sites/land/ground/datum';
import { cragSite } from '../../kinds/land/planet/land/page/crag';
import { siteGridOnly } from '../../makers/land/planet-sites/site-place';
import { FACES, root } from '../../kinds/land/planet/land/page/first';
import { atOnce } from '../../makers/cosmos/galaxy/slices';
import { Going } from '../../core/workers/going';
import { profileMs } from '../../core/tape/profile';
import { heard } from '../../core/workers/spawn';
import { feetTiles, finestUnder, forecastPages, Landing, landingTiles, WAIT_HIGH_M } from './landing';
import { GroundTerms } from './terms';
import { StageMoves } from './stages';
import { groundWishes, inPicture, type GroundHere } from './wishes';
import { MOST_ROOM_FRAMES, PAGES_SHARE, ROWS_A_FRAME_BYTES, RowRoom, keptPlaces, type HeldRows } from '../../engine/render/debug-picture/rows/places';
import { withGroundStar } from '../ages/ground';
import { addressedMaker, type GroundSource } from '../../kinds/land/planet/land/page/addressed';
import { ParentPages } from '../../kinds/land/planet/land/page/parents';
import { madeBytes } from '../../engine/run/memory/buffers';
import { existingWork } from '../../engine/run/jobs/index';
import { SOIL_WORDS, COVERED_AT, edgedPages, movedRows, nodeFields, soilRows } from '../../engine/render/matter/surface/soil';
import { BOUNDS_WORDS, RELIEF_WORDS, isPainted, sheetAtM, type Sheet } from '../../engine/render/ground/relief';
import { AgreedGround, QUICK_S } from '../../kinds/land/planet/land/ground/agreed';
import { refineGrid } from '../../engine/run/level/refine';
import { cornerHeights, cornersOf, groundSamples, patchMesh } from '../../kinds/land/planet/land/page/samples';
import type { GroundSamples } from '../../engine/render/matter/gives';
import { spin, unit } from '../../core/math/vec';
import { CELLS, DEEPEST, STORE, direction, faceOf, nodeAt } from '../../core/math/geometry/cube';
import type { Vec3 } from '../../core/physics/frames/coordinates';
import { EYES, EyeOverGround } from '../../engine/render/camera/flight/over-ground';
import { STILL_TEXEL_PX, TEXEL_PX } from '../../engine/run/level/texels';
import { texelShare } from '../../kinds/land/planet/land/ground/aslant';
import { detailShare, fitted, overHorizon, patchOf, texelKm, type GroundView } from '../../kinds/land/planet/land/ground/ask';
import { UNMADE_KM, boundsKm, choosing, chosenPages, lowestKm, onward, unseenUnderWater, type Heights, type Read } from '../../kinds/land/planet/land/ground/choose';
import type { Page } from '../../makers/land/planet-sites/land/pack';
import { endsOf, unevenOf, type Land } from '../../makers/land/planet-sites/land/ground/relief';
import { standingWaterM } from '../../makers/land/planet-sites/standing-water';
import type { PageMaker } from '../../kinds/land/planet/land/page/maker';
import type { FeetAsk } from '../../kinds/land/planet/requests';
import { workCancelled } from '../../engine/run/jobs/queue';
import type { Patch } from '../../kinds/land/planet/land/ground/patch';
import { ENTRIES, FADE, PageTable, type PageName } from '../../kinds/land/planet/land/page/table';
import { SIDE, Underlay, openEdges, walls } from '../../kinds/land/planet/land/ground/under';
import { groundColour } from '../../engine/render/debug-picture/cells';
import type { FlatScene } from '../../engine/render/debug-picture/scene';
import { grid, isQuarterCovered } from '../../engine/render/debug-picture/surface/sphere';
import { Setbacks } from '../../engine/run/jobs/setbacks';
import { PicturesStood, passesUnseen } from '../../engine/run/level/passing';
import type { Extent } from '../../engine/render/level/world';

// source: requested 2,000 ground patches, plus space for their parents
const ROOM = 3072;
// source: ESTIMATE, in radii from the middle of a world: from here on its edge stands as a curve against the black, and from lower down half as many pages again would go to a far strip of ground
const EDGE_FROM = 1.1;
const KEPT = ENTRIES / 4;
// source: ESTIMATE, no wave stands higher than 50 m
const WAVES_KM = 0.05;
// source: OURS, twice as wide a texel is one level, and beyond three levels the old law for what lies beside the picture is as fine
const ROUND_COARSER = 2, ROUND_MOST = 8;
// source: ESTIMATE, so long a page of a jump waits for its turn; what the eye will have left by then is not written
const SOON_S = .5;
// source: OURS, what comes and what passes in goes before what leaves
const LEAVE_SHARE = 4;
// source: OURS, from here on twice as much leaves, so that the table never has to let hundreds go at once; for a turn it may hold a tenth more than what is wanted at most
const CROWDED = .9, MOST_HELD = 1.1;
// source: scene.ts, the eight words of a corner; a page has two triangles for each square and for each step of its four sides
const PAGE_BYTES = 4 * (RELIEF_WORDS + SOIL_WORDS + 8 * 6 * (SIDE ** 2 + 4 * SIDE));
// source: MEASURED in Node, 1,599 pages laid again beside those that came, on the way to rough ground seen from 500 and 12,100 km: 1,260 words of their relief change, along the line they share, and 2,800 go out with what lies between; their corners and their vertices are counted whole
const BESIDE_BYTES = 4 * (2_800 + SOIL_WORDS + 8 * 6 * (SIDE ** 2 + 4 * SIDE)), BESIDE_SHARE = BESIDE_BYTES / PAGE_BYTES;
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
// source: OURS, so many rows of relief lie on the chip at most, those of worlds that were left among them
export const rowsIn = (bufferBytes = Infinity) => Math.min(KEPT, Math.floor(bufferBytes / (4 * RELIEF_WORDS) / 1.1));
// source: MEASURED, 1 January 2027: a return took 51 frames with and without the relief that stayed, for its lines are agreed anew
export const RESTING_ROWS = 0;
// source: OURS, what the widest table of the rows holds in one buffer, with what a turn holds beside it and a tenth to spare
export const pagesIn = (bufferBytes = Infinity) => Math.min(ROOM, Math.floor(bufferBytes / (4 * RELIEF_WORDS) / (MOST_HELD + .1)));
// source: tools/perf/filling.test.ts, pages of 1.7 ms from six makers in the 45 ms that a slow frame takes, and half as many again
const MOST_ASKED = 256;
export function pageRequest(land: Land, radiusM: number, name: PageName, depthBar?: number) {
  return { land, radiusM, ...name, ...depthBar !== undefined && { depthBar } };
}

export interface GroundDelivery { land: Land; radiusM: number; name: PageName; page: Page | Patch }
const TOGETHER = 64;
// source: OURS, a piece of the worker that makes the pictures ends within 8 ms, and the last page begun may take two of them
const SHARE_MS = 6;
// source: MEASURED, low Earth on the built page (2 January 2027, 73efbc1a7a), pictures that stood 5 s gave the choice 50 ms and were held by it; a turn of the display is the most, and between pictures it goes on by itself
const MOST_SHARE_MS = 16;
// source: OURS, a picture that takes long for other reasons gives a choice the same part of that time as a quick one does; what the choice itself took is not counted, or its share would feed itself
export const choiceShareMs = (pictureMs: number, ownMs: number) => Math.min(MOST_SHARE_MS, Math.max(SHARE_MS, SHARE_MS * 60 / 1000 * (pictureMs - ownMs)));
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
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) if (isQuarterCovered(covered, x, y, SIDE)) squares[y * SIDE + x] = 0;
  return squares;
}

interface Reading { readonly pages: Read[]; readonly texelPx: number; readonly readAs: GroundView }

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
  private places = new Map<number, number>();
  private disturbed = 0;
  private atOnce = false;
  private paid: ReadonlySet<number> = new Set();
  private waitingPx = 0;
  private waitsSeen = 0;
  private readonly waits = new Map<string, number>();
  private before?: { view: GroundView; nowS: number };
  private readonly points: Vec3[][] = [];
  private readonly parents = new ParentPages();
  private readonly samples: (GroundSamples & { pointsM: Vec3[] } | undefined)[] = [];
  private readonly bases: (GroundSamples & { pointsM: Vec3[] } | undefined)[] = [];
  private readonly costs = new Float64Array(KEPT);
  private readonly sizes = new Uint32Array(KEPT);
  // source: OURS, what was made is only named here, for the tape of the jobs; who keeps it for another visit is the memory of the jobs, and its bytes are counted there
  private readonly guesses = new Map<number, WeakRef<object>>();
  private readonly made: (WeakRef<object> | undefined)[] = [];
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
  private sent = 0;
  // source: OURS, what may be new in one picture; a wish that waits already keeps its place in the queue, and only its rank changes
  private mostAsked = MOST_ASKED;
  private mayAsk(name: PageName, most: number) { return this.sent < most || this.pending.get(nameKey(name))?.ahead === false; }
  private arrivals = 0;
  private lastView?: GroundView;
  private pageMs = PAGE_MS;
  private ring?: { eye: Vec3; names: readonly PageName[]; whole: boolean; arrivals: number };
  private contentFrom?: string;
  private arriving = true;
  private seenFrom = '';
  private readonly looks: { readonly view: GroundView; readonly nowS: number }[] = [];
  private readonly eye = new EyeOverGround();
  private trueEye?: Vec3;
  private rests = false;
  private edgeRests = false;
  private wanted = 0;
  private readonly answers: { name: PageName; page: Page | Patch; ahead: boolean; ms: number; bare?: boolean }[] = [];
  private held = new Set<string>();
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
    // source: OURS, a giant has no ground and its pages no texels: they grow out of the page above by their size
    if (!land.planet?.giant) this.agreed = new AgreedGround(this.table, radiusM);
    this.uneven = unevenOf(land, radiusM);
    const lowestM = endsOf(land, radiusM).bottom, texelsM = texelKm(radiusM / 1000)(0) * 1000;
    // source: twice the width of a face's texel, below the ball that stands for a face and the sag of its chords
    this.footM = this.uneven ? Math.max(0.01 * radiusM, radiusM + lowestM) : radiusM - 2 * texelsM;
    const waterM = standingWaterM(land), figure = standingOn({ radiusM, land });
    this.seaKm = waterM === undefined ? undefined : waterM / 1000;
    this.heights = { waterKm: this.seaKm, low: new Float32Array(KEPT), high: new Float32Array(KEPT), uneven: this.uneven, guessKm: (slot, below) => this.guessKm(slot, below), ...this.uneven && { unmadeKm: lowestM / 1000 }, ...figure && { riseKm: ({ mid, reach }) => {
      // source: OURS, the level of an ellipsoid of these two axes climbs by no more than their difference in a radian
      const middleKm = figure.riseM(mid) / 1000, slackKm = reach * (figure.mostM - figure.leastM) / radiusM;
      return { low: middleKm - slackKm, high: middleKm + slackKm };
    } } };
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
    if (view || soon) this.expecting = false;
    if (view) { this.offScreen = false; this.chosenFor = undefined; }
    const ready = this.terms.prepare(this.maker, this.land, this.radiusM, radiusPx, this.setbacks, pages => {
      for (const { name, page } of pages ?? []) this.answered({ name, page, ms: 0, ahead: false });
      this.wake(pages);
    }, view ? 'screen' : soon ? 'pressed' : 'chosen');
    // source: OURS, ground that is not chosen waits for no room, and it is chosen anew once its terms are there
    if (!ready) this.heldForRoom = undefined;
    if (!ready && view) this.landing.follow(this.table, { radiusM: this.radiusM, land: this.land }, view, nowS);
    return ready;
  }

  private needsTerms(slot: number) {
    const stage = this.fields[slot]?.stage;
    if (stage === 'coarse') return this.terms.solving === 'solved';
    if (stage === 'plain') return !!this.maker.districted;
    return !!stage && (stage === 'form' ? this.terms.told !== 'form' : !this.terms.told);
  }

  private stood?: { readonly shown: GroundPatch[]; readonly from: string; readonly arrivals: number; readonly most: number };
  private stateOf(blended: boolean) { return [this.rests, this.edgeRests, this.terms.solving, this.terms.told, !!this.maker.districted, this.heights.waterKm, blended, this.setbacks.retries.length].join(); }

  // source: OURS, from the same place over the same pages the last choice stands
  private readonly pictures = new PicturesStood();
  private stands(view: GroundView, blended: boolean, nowS: number, most: number) {
    const { stood } = this, shown = (this.rests || !!this.lateNow || !this.whole) && this.seenFrom === JSON.stringify(view) && stood && stood.most === most && stood.arrivals === this.arrivals && !this.answers.length && !this.waits.size && !this.heldForRoom && !this.moves && stood.from === this.stateOf(blended) ? stood.shown : undefined;
    if (shown) { this.pictures.next(nowS); this.eye.stands(nowS); }
    return shown;
  }

  select(view: GroundView, blended = false, nowS = 0, room = new RowRoom(), most = ROOM): GroundPatch[] {
    if (this.going.open) this.finish();
    const stood = this.stands(view, blended, nowS, most);
    if (stood) { this.count = this.beneath = 0; return stood; }
    this.askedS = nowS;
    this.comeIn(nowS);
    return this.shown = atOnce(this.steps(view, blended, nowS, room, most));
  }

  private finish() {
    this.going.go(Infinity);
    this.front = undefined;
    if (this.left) this.letGo();
  }

  // source: OURS, a choice that takes longer than its share of a picture goes on in the next one, and until it is whole the last one is drawn as it was
  private eyeNow?: Vec3;
  private askedS?: number;
  private choiceMs = 0;
  private spareBytes = 0;
  selectWithin(view: GroundView, nowS: number, room = new RowRoom(), most = ROOM, ms = choiceShareMs(1000 * (nowS - (this.askedS ?? nowS)), this.choiceMs)): GroundPatch[] {
    this.askedS = nowS;
    this.choiceMs = 0;
    this.eyeNow = view.eye;
    if (!this.agreed) return this.select(view, true, nowS, room, most);
    // source: OURS, in every picture, also in the first of a choice that goes on over several
    this.comeIn(nowS);
    if (this.left) this.finish();
    if (!this.going.open) {
      const stood = this.stands(view, true, nowS, most);
      if (stood) { this.count = this.beneath = this.spareBytes = 0; return stood; }
      if (room.leftBytes < Infinity) room.leftBytes = Math.max(room.leftBytes, Math.min(MOST_ROOM_FRAMES * ROWS_A_FRAME_BYTES, room.leftBytes + this.spareBytes));
      this.spareBytes = 0;
      this.front = { samples: [...this.samples], points: [...this.points], covered: this.under.covered.slice(), shownIn: this.shownIn.slice(), picture: this.picture, late: this.late, whole: this.whole };
      this.going.begin(this.steps(view, true, nowS, room, most));
    } else {
      // source: OURS, a choice that goes on over several pictures uses none of their room, so the next one has it
      if (room.leftBytes < Infinity) this.spareBytes += Math.max(0, room.leftBytes);
    }
    const beganMs = profileMs(), made = this.going.go(ms);
    this.choiceMs = profileMs() - beganMs;
    if (made) { this.front = undefined; return this.shown = made.value; }
    this.count = this.beneath = 0;
    return this.shown;
  }
  private readonly going: Going<GroundPatch[]> = new Going(() => this.wake());
  private shown: GroundPatch[] = [];
  private front?: Shown & { readonly covered: ArrayLike<number>; readonly late: number; readonly whole: boolean };
  private heldForRoom?: Readonly<HeldRows>;
  get rowsHeld() {
    const held = this.heldForRoom;
    return held && this.spareBytes && held.needBytes <= MOST_ROOM_FRAMES * ROWS_A_FRAME_BYTES
      ? { count: held.count, needBytes: Math.max(0, held.needBytes - this.spareBytes) } : held;
  }

  private *steps(view: GroundView, blended: boolean, nowS: number, room: RowRoom, most: number): Generator<void, GroundPatch[]> {
    const { radiusM, table, answers, under } = this;
    const from = JSON.stringify(view), same = this.seenFrom === from, stoodS = this.pictures.next(nowS);
    this.seenFrom = from;
    this.rests &&= same;
    this.edgeRests &&= same;
    this.finerDue = false;
    this.stood = undefined;
    const state = this.stateOf(blended);
    // source: OURS, what the hands can make while a picture stands, and half as much again, so that none of them stands idle before the next one
    this.mostAsked = Math.max(MOST_ASKED, 1.5 * (existingWork()?.hands ?? 1) * 1000 * stoodS / this.pageMs);
    const waiting: typeof answers = [];
    // source: OURS, a page that stands and gets new ground changes about one beside it
    const forOthers = room.leftBytes === Infinity ? 0 : 2 / 3 * room.leftBytes;
    const rowsHeld: HeldRows = { count: 0, needBytes: Infinity };
    let held = 0;
    const renewed = new Set<number>();
    for (const answer of answers.sort((a, b) => a.name.level - b.name.level || a.name.face - b.name.face || (a.name.i >> 1) - (b.name.i >> 1) || (a.name.j >> 1) - (b.name.j >> 1))) {
      const { name, page, ahead, ms, bare } = answer;
      yield;
      if (this.clothed && 'heightM' in page && page.stage === 'form') continue;
      if (name.level && table.find(aboveOf(name)) < 0) {
        waiting.push(answer);
        continue;
      }
      const previous = table.find(name);
      if (previous >= 0 && this.places.has(previous) && (room.leftBytes - PAGE_BYTES < forOthers || !room.take(PAGE_BYTES))) {
        waiting.push(answer);
        held++;
        rowsHeld.count++;
        rowsHeld.needBytes = Math.min(rowsHeld.needBytes, 3 * PAGE_BYTES);
        continue;
      }
      const slot = table.take(name, this.picture, true);
      if (previous >= 0) renewed.add(slot);
      if (previous < 0) this.places.delete(slot);
      if (slot < 0) {
        if (ahead) continue;
        this.setback(nameKey(name), 'no room to keep it');
        continue;
      }
      this.costMs += ms - this.costs[slot]!;
      this.costs[slot] = ms;
      const named = new WeakRef<object>(page);
      this.made[slot] = named;
      if (ahead) this.guesses.set(slot, named);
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
      this.landing.follow(table, { radiusM, land: this.land }, view, nowS, (name, ahead) => {
        if (this.whole) this.ask(name, view.focalPx, ahead, true);
      }, slot => this.needsTerms(slot), this.picture, slot => !this.fields[slot]?.stage && !this.terms.changing(slot));
    }
    yield;
    const { pages: chosen, texelPx, readAs } = room.leftBytes === Infinity || !this.agreed ? yield* this.reading(view, most) : yield* this.around(view, most);
    const comes = yield* this.admit(chosen, view, nowS, room, rowsHeld, stoodS), pages = [...comes, ...yield* this.leaving(chosen, room, most)];
    this.wanted = chosen.length;
    this.count = this.beneath = this.lateNow = this.sheets = this.asks = this.sent = 0;
    this.lateNow = held + this.waitsSeen;
    const unseen = unseenUnderWater(this.heights, [view], radiusM / 1000);
    const here = this.here(view), dry = new Set<string>();
    // source: OURS, a page can only stand under those above it, so one that is guessed to lie deep under water is wanted all the same where a page below it is guessed to show
    const sunk = (read: Read) => !!unseen && read.name.level > 0 && unseen(() => patchOf(radiusM / 1000, read.name.face, read.name.level, read.name.i, read.name.j), here.highKm(read));
    if (unseen) for (let n = chosen.length - 1; n >= 0; n--) {
      const { name, slot } = chosen[n]!;
      if (slot >= 0 || sunk(chosen[n]!) && !dry.has(nameKey(name))) continue;
      for (const key of [name, aboveOf(name)]) dry.add(nameKey(key));
    }
    const drowned = (read: Read) => sunk(read) && !dry.has(nameKey(read.name)) && !this.waits.has(nameKey(read.name));
    // source: OURS, ground that is made for an eye that may turn is not late
    const seenFrom = (read: Read, from: GroundView, reaches: number) => {
      const { face, level, i, j } = read.name, { mid, reach } = patchOf(radiusM / 1000, face, level, i, j), atKm = radiusM / 1000 + here.heightKm(read);
      return inPicture(from, mid.map(x => x * atKm) as Vec3, reaches * reach);
    };
    const seen = (read: Read) => room.leftBytes === Infinity || seenFrom(read, view, 1);
    const share = 1 + this.eye.raisedM / (1000 * Math.hypot(...view.eye)), shownTo = { ...view, eye: view.eye.map(x => x * share) as Vec3 }, was = this.offScreen ? undefined : this.lookedFrom(shownTo, nowS);
    for (const read of pages) {
      const { slot } = read;
      if (slot < 0) this.lateNow += Number(!this.waits.has(nameKey(read.name)) && !drowned(read) && seen(read));
      else {
        table.want(slot, this.picture);
        this.shownIn[slot] = this.picture;
        if ((this.needsTerms(slot) || this.fields[slot]?.stage === 'plain') && !drowned(read)) this.lateNow++;
      }
    }
    // source: OURS, ground too deep under water to be seen is not asked for its climate, so the land does not wait for it
    // source: OURS, a choice that took several pictures began some time ago, and what comes in goes by the picture that is drawn
    this.grow(pages.filter(read => !drowned(read)), this.askedS ?? nowS);
    const radiusKm = radiusM / 1000, widthKm = texelKm(radiusKm), shown: GroundPatch[] = [], lacking: GroundPatch[] = [];
    if (this.agreed) {
      const stood = pages.filter(({ slot }) => slot >= 0);
      under.cover(stood, slot => table.above(slot), slot => { const { i, j } = table.nameOf(slot); return (i & 1) + 2 * (j & 1); });
      yield* this.agreed.settle(stood.map(({ slot, name }) => ({ slot, name, covered: under.covered[slot]! })), shownTo, nowS, (slot, sheet) => {
        const is = !this.places.has(slot) ? 'new' : renewed.has(slot) ? 'renewed' : this.agreed!.moved.has(slot) ? 'passing' : 'beside';
        if (is !== 'new') room.leftBytes -= is === 'beside' ? BESIDE_BYTES : PAGE_BYTES;
        this.rowsSpent[is]++;
        this.lay(slot, sheet);
      }, this.atOnce ? 'whole' : this.arriving || this.waitingPx > ARRIVING_PX ? 'quick' : 'soft', Math.max(0, room.leftBytes / PAGE_BYTES - this.disturbed), (slot, reaches) => {
        const read = { slot, name: table.nameOf(slot), when: 0 };
        return !!was && seenFrom(read, shownTo, reaches) && seenFrom(read, was, reaches);
      }, stoodS, (this.overShownM(view.eye) ?? EYES) - EYES, this.paid);
    } else {
      this.blend(pages, readAs, blended ? texelPx : 0);
      this.bytes -= this.parents.bytes;
      this.parents.fit(pages, table, this.under, this.samples, this.blending);
      this.bytes += this.parents.bytes;
      this.lower(pages, widthKm);
    }
    yield;
    if (this.whole) yield* this.wish(!unseen ? chosen : chosen.filter(read => !drowned(read)), view, here, this.held, most);
    else this.askRoots(view.focalPx, view);
    this.holdsUp(waiting, chosen, drowned);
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
    if (!this.offScreen) this.standEye(view, pages, nowS);
    if (!this.lateNow && !this.moves && (this.waits.size && !rowsHeld.count || this.sent >= this.mostAsked)) this.wake();
    const edgeIn = Math.hypot(...view.eye) > EDGE_FROM * radiusKm && !this.land.planet?.giant;
    if (same && !(this.rests && (this.edgeRests || !edgeIn)) && this.whole && !this.lateNow && !this.moves) {
      this.edgeRests = this.rests && edgeIn;
      this.rests = this.finerDue = true;
      this.wake();
    }
    const laid = keptPlaces(shown, ({ slot }) => this.places.get(slot));
    this.places = new Map(laid.map(({ slot }, place) => [slot, place]));
    const drawn = [...laid, ...lacking.sort((a, b) => b.errorM / b.distanceM - a.errorM / a.distanceM)];
    this.stood = { shown: drawn, from: state, arrivals: this.arrivals, most };
    this.heldForRoom = rowsHeld.count ? rowsHeld : undefined;
    return drawn;
  }

  // source: OURS, a page that leaves changes the lines of those beside it, so no more leave at once than a part of what is left of the frame has room for, the finest first; one with none beside it that stays changes nothing
  private *leaving(chosen: readonly Read[], room: RowRoom, mostPages: number): Generator<void, Read[]> {
    const { table, places, agreed } = this;
    if (room.leftBytes === Infinity || !agreed) return [];
    const wanted = new Set(chosen.map(({ slot }) => slot)), stays = new Set<number>(), touched = new Set<number>(), out: Read[] = [];
    const old = [...places.keys()].filter(slot => !wanted.has(slot)), crowded = chosen.length + old.length > CROWDED * mostPages;
    const most = Math.max(0, room.leftBytes / PAGE_BYTES - this.disturbed) / BESIDE_SHARE / (crowded ? 2 : LEAVE_SHARE);
    for (const { slot, name } of old.map(slot => ({ slot, name: table.nameOf(slot) })).sort((a, b) => b.name.level - a.name.level)) {
      yield;
      if (!stays.has(slot)) {
        if (chosen.length + out.length >= MOST_HELD * mostPages) continue;
        const beside = touched.size <= most ? [...new Set([slot, table.above(slot)].flatMap(at => at < 0 ? [] : agreed.beside(at)))].filter(other => wanted.has(other) && !touched.has(other)) : undefined;
        if (beside && (!beside.length || (crowded || !this.waits.size) && !touched.size && most >= 1 || touched.size + beside.length <= most)) { for (const other of beside) touched.add(other); continue; }
      }
      out.push({ name, slot, when: 0 });
      const above = table.above(slot);
      if (above >= 0 && !wanted.has(above)) stays.add(above);
    }
    this.disturbed += BESIDE_SHARE * touched.size;
    return out.reverse();
  }

  private *admit(pages: Read[], view: GroundView, nowS: number, room: RowRoom, rowsHeld: HeldRows, stoodS: number): Generator<void, Read[]> {
    const { waits, before } = this, held = new Set<string>(), why = this.why = noWaits();
    this.waitingPx = this.disturbed = this.waitsSeen = 0;
    this.before = { view, nowS };
    this.atOnce = false;
    this.paid = new Set();
    if (room.leftBytes === Infinity) { waits.clear(); return pages; }
    const { table, places } = this, radiusKm = this.radiusM / 1000, widthKm = texelKm(radiusKm);
    const moved = before && nowS > before.nowS && (before.view.eye.some((x, k) => x !== view.eye[k]) || before.view.axes.some((axis, n) => axis.some((x, k) => x !== view.axes[n]![k])));
    const soon = moved ? onward(view, before.view, nowS - before.nowS, SOON_S, radiusKm) : undefined;
    const come: { read: Read; key: string; needPx: number }[] = [], needs = new Map<string, number>();
    // source: OURS, the ground that an eye stands on comes whole with the first picture of it, or it would move under the eye when the rest comes
    const first = new Set<string>();
    if (!places.size && !this.land.planet?.giant) {
      const stood = new Set(pages.flatMap(({ name, slot }) => slot >= 0 ? [nameKey(name)] : [])), finest = landingTiles(this.radiusM, view.eye).filter(name => stood.has(nameKey(name))).at(-1)?.level;
      if (finest !== undefined) for (const name of feetTiles(this.radiusM, view.eye, finest, finest)) first.add(nameKey(name));
    }
    for (const read of pages) if (read.slot >= 0 && !places.has(read.slot)) {
      const { name: { face, level, i, j }, slot } = read, { mid, reach } = patchOf(radiusKm, face, level, i, j);
      const atKm = radiusKm + (this.heights.low[slot]! + this.heights.high[slot]!) / 2, middle = mid.map(x => x * atKm) as Vec3;
      const needIn = (seen: GroundView) => {
        const errorPx = widthKm(level) * seen.focalPx / Math.max(Math.hypot(...middle.map((x, k) => x - seen.eye[k]!)), reach);
        return inPicture(seen, middle, reach) ? 1 + errorPx : errorPx / (1 + errorPx);
      };
      const own = !level || first.has(nameKey(read.name)) ? Infinity : soon ? Math.max(needIn(view), needIn(soon)) : needIn(view);
      const needPx = Math.min(own, level ? needs.get(nameKey({ ...read.name, level: level - 1, i: i >> 1, j: j >> 1 })) ?? Infinity : Infinity);
      needs.set(nameKey(read.name), needPx);
      come.push({ read, key: nameKey(read.name), needPx });
    }
    if (!come.length) { waits.clear(); return pages; }
    const { agreed } = this, passingDivisor = agreed?.moving ? 2 : 3, forPassing = room.leftBytes / passingDivisor;
    // source: OURS, ground that comes at once takes no steps, so a finer page comes in one picture with the wider one under it, and each is laid once with those beside it
    const atOnce = this.atOnce = !!agreed && (passesUnseen(stoodS, QUICK_S) || PAGE_BYTES * come.reduce((sum, { needPx }) => sum + Number(needPx >= 1), 0) - Math.max(0, room.leftBytes) > PAGES_SHARE * room.wholeBytes);
    // source: OURS, ground that was whole before it left tells its own on every line at once, so those beside it change in the same frame
    const coming = new Set<number>(), beside = new Set<number>(), roomFor = (slot: number) => {
      const own = table.nameOf(slot), whole = agreed?.whole(slot) || atOnce, neighbours = whole ? agreed!.beside(slot, own).filter(other => places.has(other) && (atOnce ? table.nameOf(other).level >= own.level : table.nameOf(other).level === own.level)) : [];
      const more = neighbours.filter(other => !beside.has(other));
      // source: OURS, a page that comes back is laid anew where the lines beside it have changed, so its relief counts too, though it may still lie on the chip
      const reservesRoom = !!places.size && !atOnce && !(whole && !agreed!.moving);
      // source: MEASURED in Node, low Earth with 9.6 MB a picture: a wide page beside more fine ones than that holds waited without end, and 1,427 behind it. The first page of a picture comes whatever it changes, and the next pictures pay for it
      const leads = atOnce && !coming.size;
      if ((!leads && places.size && room.leftBytes - PAGE_BYTES - BESIDE_BYTES * (beside.size + more.length) < (reservesRoom ? forPassing : 0)) || room.leftBytes < PAGE_BYTES) {
        rowsHeld.count++;
        const reservedShare = reservesRoom ? 1 / passingDivisor : 0;
        rowsHeld.needBytes = Math.min(rowsHeld.needBytes, atOnce ? PAGE_BYTES : (PAGE_BYTES + BESIDE_BYTES * neighbours.length) / (1 - reservedShare));
        return false;
      }
      for (const other of more) beside.add(other);
      return room.take(PAGE_BYTES);
    };
    const later = soon && new Set((yield* this.reading(soon)).pages.map(({ name }) => nameKey(name)));
    for (const { read, key, needPx } of come.sort((a, b) => b.needPx - a.needPx || a.read.name.level - b.read.name.level)) {
      yield;
      // source: OURS, a page that is on its way in changes all finer ones on it, so those come once it is whole
      const reason: Why | undefined = needPx === Infinity ? undefined : later && !later.has(key) ? 'eyeMovesOn' : needPx < 1 && this.waitsSeen ? 'outOfView' : places.size && agreed && !agreed.whole(table.above(read.slot)) && !(atOnce && coming.has(table.above(read.slot))) ? 'widerNotWhole' : roomFor(read.slot) ? undefined : 'noRoom';
      if (reason) { why[reason]++; held.add(key); if (needPx >= 1) this.waitsSeen++; this.waitingPx = Math.max(this.waitingPx, needPx); table.want(read.slot, this.picture); }
      else {
        coming.add(read.slot);
        if (needPx === Infinity) room.owe(PAGE_BYTES);
      }
    }
    this.disturbed = BESIDE_SHARE * beside.size;
    if (atOnce) this.paid = new Set([...coming, ...beside]);
    for (const key of waits.keys()) if (!held.has(key)) waits.delete(key);
    for (const key of held) if (!waits.has(key)) waits.set(key, nowS);
    if (!held.size) return pages;
    return pages.flatMap(read => {
      const { level, i, j } = read.name;
      if (level && held.has(nameKey({ ...read.name, level: level - 1, i: i >> 1, j: j >> 1 }))) { held.add(nameKey(read.name)); return []; }
      return held.has(nameKey(read.name)) ? [{ ...read, slot: -1 }] : [read];
    });
  }

  // source: OURS, an answer may wait only for a page that is itself on its way or told late; one that waits for nothing and is wanted is a fault, and one that nobody wants any more is let go
  private holdsUp(waiting: typeof this.answers, pages: readonly Read[], drowned: (read: Read) => boolean) {
    this.stuck.length = 0;
    if (!waiting.length) return;
    const wanted = new Set(pages.filter(read => !drowned(read)).map(({ name }) => nameKey(name))), held = new Set(waiting.map(({ name }) => nameKey(name)));
    for (const { name } of waiting) {
      const key = nameKey(name), above = nameKey(aboveOf(name));
      if (this.table.find(name) >= 0 || held.has(above) || wanted.has(above) || this.pending.has(above) || this.setbacks.waits(above)) continue;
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
    return { lowestKm: lowestKm(this.table, heights, 0, [view.eye], heights.unmadeKm ?? UNMADE_KM), heightKm, highKm, relief: reliefOf };
  }

  private *wish(pages: readonly Read[], view: GroundView, here: GroundHere, answered: ReadonlySet<string>, most: number): Generator<void, void> {
    const seenFrom = [...view.eye, ...view.axes.flat(), view.focalPx, view.widthPx, view.heightPx, this.arrivals, this.rests, this.edgeRests, this.terms.solving, this.terms.told, this.maker.districted, this.expecting, most].join();
    if (seenFrom === this.contentFrom) return;
    const renew = function* (this: FlatGround, most: number, bare: boolean): Generator<void, void> {
      for (const { slot, name } of pages) if (slot >= 0 && (this.fields[slot]?.stage === 'form') === bare && this.needsTerms(slot) && !answered.has(nameKey(name)) && this.mayAsk(name, most)) {
        this.asks++;
        this.ask(name, this.fields[slot]?.stage === 'plain' ? FORMS_PX : view.focalPx, false, false, !!this.texels[slot]);
        yield;
      }
    }.bind(this);
    // source: OURS, ground that stands from its form alone has the wrong colour over the whole picture, so it gets its climate before finer ground comes, and leaves half the asking to that
    yield* renew(this.mostAsked / 2, true);
    yield;
    const path = this.landing.lacking > 0 && !this.setbacks.told.length;
    const wishes = groundWishes(pages, view, this.radiusM / 1000, here);
    this.arriving = (wishes[0]?.errorPx ?? 0) > ARRIVING_PX;
    for (const { name, slot, errorPx, relief } of wishes) {
      if (slot >= 0 && relief) this.sheets++;
      // source: OURS, the way down to the feet comes first, and no sheet, ten times as dear as a page, takes a hand from it: none is asked for, and one that waits already stands last
      const later = slot >= 0 && path;
      if (answered.has(nameKey(name)) || !this.mayAsk(name, later ? 0 : this.mostAsked)) continue;
      this.asks++;
      this.ask(name, later ? 0 : errorPx, false, false, relief && !path);
      yield;
    }
    yield* renew(this.mostAsked, false);
    this.lateNow += this.sheets;
    this.contentFrom = this.asks ? undefined : seenFrom;
  }

  private store({ level }: PageName, page: Page | Patch, { relief, names, shares, rows }: GroundSamples) {
    const stage = STAGES.indexOf('heightM' in page ? page.stage as typeof STAGES[number] : undefined);
    // source: OURS, a page made whole is some 100 KB of heights, soils and covers, all of them in its relief by now but the heights of its corners; of one made by its corners the sheet goes that the hand laid
    const patch = 'heightM' in page ? page : undefined, heights = cornerHeights(page);
    return { stage, letGo: () => { if (patch) patch.sheet = undefined; }, corners: () => patch?.sheet || cornersOf(this.radiusM, level, heights, { names, shares, rows }), ...relief && { texels: { relief, middleM: heights.middleM } } };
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

  private get onScreen(): Shown { return this.front ?? { samples: this.samples, points: this.points, shownIn: this.shownIn, picture: this.picture }; }
  // source: OURS, the height of the ground as it is drawn, passages and all, straight under the eye
  get feet(): { eye: Vec3; heightM: number } | undefined {
    const eye = this.eyeNow ?? this.lastView?.eye, under = eye && this.drawnUnder(eye, this.onScreen);
    return under && { eye, heightM: under.heightM };
  }

  // source: OURS, an eye that is still elsewhere asks for the ground it will stand on, has it chosen, and learns how high it lies, so that its first picture there has both
  open(view: GroundView, nowS: number, elsewhere: boolean) { this.expecting = false; return this.openFor(view, nowS, elsewhere); }
  private openFor(view: GroundView, nowS: number, elsewhere: boolean): { heightM?: number; fault?: string } {
    const fault = this.faults[0], { eye, focalPx } = view;
    if (!this.prepare(focalPx, undefined, nowS, !this.expecting)) return { fault };
    const feet = landingTiles(this.radiusM, eye), names = this.feetOf(view, 1000 * Math.hypot(...eye) - this.radiusM), rootsLack = FACES.some(face => !this.holds(root(face)));
    if ((rootsLack || names.some(name => !this.holds(name))) && this.askFeet(view, focalPx, this.expecting ? 'chosen' : 'pressed', names)) return { fault };
    // source: OURS, a widest page that is made and not chosen yet is there: only the choice below puts it in the table, so a goal too high for the column to its feet would wait for that choice for ever
    if (rootsLack) { this.askRoots(focalPx); return { fault }; }
    const heightM = this.heldUnder(eye, feet);
    if (elsewhere) {
      this.offScreen = true;
      this.selectWithin({ ...view, eye: eye.map(x => x * (1 + heightM / (1000 * Math.hypot(...eye)))) as Vec3 }, nowS);
      const from = JSON.stringify(view);
      if (!this.front) this.chosenFor = from;
      // source: OURS, where a choice for this very view stands already, what comes after it makes it finer and is not waited for
      else if (this.chosenFor !== from) return { fault };
    }
    return { heightM };
  }

  // source: OURS, ground of a place that somebody is likely to choose is made by the same steps as that of a place chosen, and asks for all of it behind what is wanted now; it is whole once no page of its view lacks, those among them that an eye at rest asks for, whatever finer matter is still on its way
  private expecting = false;
  // source: OURS, ground that is made for an eye that is still elsewhere is not on the screen, so nothing of it passes softly
  private offScreen = false;
  private chosenFor?: string;
  get hasNews() { return this.answers.length > 0 || !!this.front; }
  makeAhead(nowS: number, view?: GroundView): boolean {
    this.expecting = true;
    if (view) return this.openFor(view, nowS, true).heightM !== undefined && !this.answers.length && !this.waits.size && !this.finerDue && !!this.stood && this.stood.shown.every(({ slot, drowned }) => slot >= 0 || drowned);
    if (!this.prepare(0, undefined, nowS)) return false;
    const lacks = FACES.map(root).filter(name => !this.holds(name));
    for (const name of lacks) this.ask(name, 0, false);
    return !lacks.length;
  }
  private heldUnder(eye: Vec3, feet: readonly PageName[]) {
    const { face, u, v } = faceOf(eye), name = [root(face), ...feet].filter(name => this.holds(name)).at(-1)!, wide = 2 ** name.level, key = nameKey(name);
    const waits = this.answers.find(answer => nameKey(answer.name) === key), points = waits ? patchMesh(this.radiusM, name, waits.page) : this.points[this.table.find(name)]!;
    return 1000 * this.overKm(points, (u + 1) / 2 * wide - name.i, (v + 1) / 2 * wide - name.j);
  }
  private holds(name: PageName) { return this.table.find(name) >= 0 || this.answers.some(answer => nameKey(answer.name) === nameKey(name)); }

  private heightKm(slot: number, u: number, v: number) { return this.overKm(this.points[slot]!, u, v); }

  private overKm(points: readonly Vec3[], u: number, v: number) {
    const x = SIDE * u, y = SIDE * v, row = SIDE + 1;
    const a = Math.min(SIDE - 1, Math.floor(x)), b = Math.min(SIDE - 1, Math.floor(y)), s = x - a, t = y - b;
    const at = (n: number) => Math.hypot(...points[n]!), k = b * row + a;
    return ((1 - t) * ((1 - s) * at(k) + s * at(k + 1)) + t * ((1 - s) * at(k + row) + s * at(k + row + 1)) - this.radiusM) / 1000;
  }

  // source: OURS, a ground passes softly only from one that has been on the screen, so after a jump what comes takes its true heights at once: the eye as it stood one passing ago, and none before that
  private lookedFrom(view: GroundView, nowS: number) {
    const { looks } = this;
    if (looks.length && nowS < looks.at(-1)!.nowS) looks.length = 0;
    looks.push({ view, nowS });
    while (looks.length > 1 && looks[1]!.nowS <= nowS - FADE) looks.shift();
    return looks[0]!.nowS <= nowS - FADE ? looks[0]!.view : undefined;
  }

  private get moves() { return !!this.terms.moving || !!this.agreed?.moving || this.growsFromS !== undefined || this.eye.moving; }
  // source: OURS, ground before a still eye is chosen once more with finer texels, and is not at rest before that
  private finerDue = false;
  get passing() { return this.moves || !!this.front || this.finerDue; }

  bareShare = 0;
  private growsFromS?: number;
  // source: OURS, what grows on a world comes in once in a visit; a page that comes later brings its own with it, and one still made without the climate is asked for again
  private clothed = false;
  private unseenForms = true;
  private grow(pages: readonly Read[], nowS: number) {
    if (!this.whole || this.clothed) return;
    const stand = pages.filter(({ slot }) => slot >= 0), bare = stand.filter(({ slot }) => this.fields[slot]?.stage === 'form').length;
    if (bare > LAST_BARE * stand.length) { this.bareShare = 1; return; }
    this.clothed = true;
    if (!this.bareShare) return;
    this.growsFromS = nowS;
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
    return { pages, feet: feet && { heightM: feet.heightM, overM: 1000 * Math.hypot(...feet.eye) - this.radiusM - feet.heightM }, bare: this.bareShare, late: this.late, eyeOverM: this.eyeOverM, raisedM: this.eye.raisedM, passing: this.passing, map: this.terms.told, solving: this.terms.solving };
  }

  private drawnUnder(eye: Vec3, { samples, points, shownIn, picture }: Shown) {
    const { face, u, v } = faceOf(eye);
    for (let level = DEEPEST; level >= 0; level--) {
      const wide = 2 ** level, x = (u + 1) / 2 * wide, y = (v + 1) / 2 * wide, i = Math.min(wide - 1, Math.floor(x)), j = Math.min(wide - 1, Math.floor(y));
      const slot = this.table.find({ ball: 0, face, level, i, j }), page = slot >= 0 && shownIn[slot] === picture ? samples[slot] : undefined;
      if (!page) continue;
      if (!page.relief) return { slot, heightM: 1000 * this.overKm(points[slot]!, x - i, y - j) };
      const sheet = { relief: page.relief, middleM: 0 };
      return { slot, heightM: Math.hypot(...page.pointsM[0]!) - this.radiusM - sheetAtM(sheet, 0, 0) + sheetAtM(sheet, (x - i) * CELLS, (y - j) * CELLS) };
    }
    return undefined;
  }

  // source: measured at the shore of seed 1, the widest pages have some 1,400 km between their corners and lay 386 m under the ground at the feet, so near ground comes at first in one piece with the pages that lead down to them
  private feetAsked?: { readonly ask: FeetAsk; readonly reason: FeetReason };
  // source: OURS, ground that the eye has just come to, by whatever way, shows first with the column under it; ground that was drawn in the last picture goes on
  private newToEye = true;
  drawable(view: GroundView, radiusPx: number) {
    if (!(this.front ? this.front.whole : this.whole)) return false;
    if (!this.newToEye) return true;
    const column = landingTiles(this.radiusM, view.eye), stands = column.every(name => this.holds(name));
    const names = stands && !this.land.planet?.giant ? this.feetOf(view, 1000 * Math.hypot(...view.eye) - this.radiusM - this.heldUnder(view.eye, column)) : undefined, feet = new Set((names ?? column).map(nameKey));
    if (this.askFeet(view, radiusPx, 'screen', names)) return false;
    if (this.answers.some(({ name }) => feet.has(nameKey(name)))) return false;
    this.newToEye = false;
    return true;
  }

  private standEye(view: GroundView, pages: readonly Read[], nowS: number) {
    this.trueEye = view.eye;
    if (!this.agreed) return;
    const under = this.drawnUnder(view.eye, { samples: this.samples, points: this.points, shownIn: this.shownIn, picture: this.picture }), { face, u, v } = faceOf(view.eye);
    const finer = ({ name, slot }: Read) => slot < 0 && name.face === face && Math.floor((u + 1) / 2 * 2 ** name.level) === name.i && Math.floor((v + 1) / 2 * 2 ** name.level) === name.j;
    const whole = !!under && this.agreed.settled(under.slot) && !this.needsTerms(under.slot) && !pages.some(finer);
    this.eye.follow(view.eye.map(x => 1000 * x), this.altitudeM(view.eye), under?.heightM, whole, nowS);
  }
  private altitudeM(eye: Vec3) { return 1000 * Math.hypot(...eye) - this.radiusM; }

  get raised() { return this.trueEye && this.eye.raisedM ? { radiusM: this.radiusM, altitudeM: this.altitudeM(this.trueEye) + this.eye.raisedM } : undefined; }
  // source: OURS, how far the eye of the picture stands over the ground that is drawn under it, less than nothing where it stands inside
  get eyeOverM() { return this.trueEye && this.overShownM(this.trueEye); }
  private overShownM(eye: Vec3) {
    const under = this.drawnUnder(eye, this.onScreen);
    return under && this.altitudeM(eye) + this.eye.raisedM - under.heightM;
  }

  get whole() { return FACES.every(face => this.table.find(root(face)) >= 0); }

  // source: OURS, who knows how high the eye will stand over the ground knows which page will be the finest there, give or take a level for the fall of the land
  private feetOf(view: GroundView, clearanceM: number) { const level = finestUnder(view, this.radiusM, Math.max(EYES, clearanceM)); return feetTiles(this.radiusM, view.eye, level - 1, level + 1); }
  private askFeet({ eye }: Pick<GroundView, 'eye'>, radiusPx: number, reason: FeetReason = 'screen', feet = feetTiles(this.radiusM, eye)) {
    const { land, radiusM, maker } = this;
    if (!maker.feet || land.made || land.planet?.giant || this.setbacks.waits('feet') || 1000 * Math.hypot(...eye) > radiusM + WAIT_HIGH_M) return false;
    const before = this.feetAsked;
    if (before && (before.reason !== 'chosen' || reason === 'chosen')) return true;
    const names = before?.ask.names ?? [...FACES.map(root), ...feet].filter(name => !this.holds(name));
    if (!names.length) return false;
    const ask: FeetAsk = before?.ask ?? { land, radiusM, names, ...this.terms.preview && { preview: this.terms.preview } };
    this.feetAsked = { ask, reason };
    // source: OURS, feet that were asked ahead are asked for again once they are wanted now: the makers join the two, and the first answer is the one that counts
    const isFirst = () => { const first = this.feetAsked?.ask === ask; if (first) this.feetAsked = undefined; return first; };
    heard(maker.feet(ask, reason, () => radiusPx).then(pages => {
      if (!isFirst()) return;
      for (const [n, page] of pages.entries()) this.answered({ name: names[n]!, page, ms: 0, ahead: false });
      this.wake(pages.map((page, n) => ({ land, radiusM, name: names[n]!, page })));
    }, why => { if (isFirst() && why !== workCancelled) this.setback('feet', String(why)); }), 'The first ground down to the feet');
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

  // source: choose.ts, the parts of a page grow in by the measure that parts it, so they begin at nothing
  private ownShare(parent: number, view: GroundView, texelPx: number) {
    const radiusKm = this.radiusM / 1000, { face, level, i, j } = this.table.nameOf(parent);
    const page = { ...patchOf(radiusKm, face, level, i, j), low: this.heights.low[parent]!, high: this.heights.high[parent]! };
    return detailShare(view, radiusKm, page, texelKm(radiusKm)(level + 1) * texelShare(view, radiusKm, page, 0), texelPx, this.uneven);
  }

  // source: OURS, twice the reach of the page, for the eye goes on until the next answer comes
  overHorizon({ name: { face, level, i, j }, slot }: Pick<Read, 'name' | 'slot'>, view: GroundView): boolean {
    const radiusKm = this.radiusM / 1000, place = patchOf(radiusKm, face, level, i, j), { waterKm, riseKm, high } = this.heights, floorKm = chosenPages.get(this.table)?.get(0)?.floorKm;
    const topKm = Math.max(slot < 0 ? -Infinity : high[slot]!, waterKm === undefined ? -Infinity : waterKm + (riseKm?.(place).high ?? 0) + WAVES_KM);
    return floorKm !== undefined && Number.isFinite(topKm) && overHorizon(view, radiusKm, floorKm - radiusKm, { ...place, reach: 2 * place.reach, high: topKm });
  }

  private blend(pages: readonly Read[], view: GroundView, texelPx: number) {
    const { table, blending, shares, fresh } = this;
    for (const [slot, fine] of blending) if (table.wanted[slot] !== this.picture) {
      this.mesh(slot, fine);
      blending.delete(slot);
      shares[slot] = 1;
    }
    for (const { slot, name } of pages) {
      const parent = slot < 0 ? -1 : table.above(slot);
      if (parent < 0) continue;
      // source: OURS, a page with its own texels differs from the one above by less than two pixels, so it is shown as it is
      const exact = texelPx && !(blending.get(slot) ?? this.samples[slot]!).relief ? this.ownShare(parent, view, texelPx) : 1;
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

  // source: OURS, ground all about the eye stands one level coarser than in the picture, so that an eye that turns finds it there; when the pages do not fit it is the first to become coarser, and then to go
  private *around(view: GroundView, most: number): Generator<void, Reading> {
    // source: OURS, an eye that has turned comes to rest and then asks by the finer rule, so the ground round it is measured by that one from the first
    const still = this.rests ? 1 : STILL_TEXEL_PX / TEXEL_PX;
    for (let roundCoarser = ROUND_COARSER; roundCoarser <= ROUND_MOST; roundCoarser *= 2) {
      const read = yield* this.reading({ ...view, roundCoarser: still * roundCoarser }, Infinity, undefined, most);
      if (read.pages.length <= most) return read;
    }
    return yield* this.reading(view, most);
  }

  // source: OURS, the finer edge is asked for only once every page of the coarser rule stands under an eye at rest, and only where there is room for it beside them
  private read(...asked: Parameters<FlatGround['reading']>): Reading { return atOnce(this.reading(...asked)); }
  private *reading(view: GroundView, most = ROOM, leastPx?: number, edgeMost = most): Generator<void, Reading> {
    if (most < FACES.length) return { pages: [], texelPx: Infinity, readAs: view };
    // source: OURS, pages of a giant have no texels and grow out of the one above by their size, so a finer choice at rest would set them down half grown
    const { table } = this, finest = this.land.planet?.giant ? 4 : undefined;
    const ask = (texelPx: number) => choosing(table, this.heights, 0, this.radiusM / 1000, [readAs], texelPx, Infinity, finest);
    const fineEdge = this.edgeRests && !finest && leastPx === undefined;
    let readAs = fineEdge ? { ...view, fineEdge } : view, texelPx = leastPx ?? (this.rests && !finest ? STILL_TEXEL_PX : TEXEL_PX), pages = yield* ask(texelPx);
    if (fineEdge && pages.length > edgeMost) { readAs = view; pages = yield* ask(texelPx); }
    while (pages.length > most) pages = yield* ask(texelPx = fitted(texelPx, pages.length, most));
    return { pages, texelPx, readAs };
  }

  waitsForRoom(nowS: number) { return { pages: this.waits.size, longestS: nowS - Math.min(nowS, ...this.waits.values()), why: { ...this.why }, rows: { ...this.rowsSpent } }; }
  // source: OURS, why each page that is made does not stand yet, in the last choice, and for what the rows of this ground were laid since it was opened
  private why = noWaits();
  private readonly rowsSpent = { new: 0, renewed: 0, passing: 0, beside: 0 };

  middle({ name: { face, level, i, j } }: GroundPatch): Vec3 {
    const at = (k: number) => nodeAt(level, (k + .5) * CELLS), [x, y, z] = direction(face, at(i), at(j));
    return placedOver(this, [x, y, z], 0);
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
      if (guess) { const made = guess.deref(); if (made) existingWork()?.measures.used(made); this.guesses.delete(slot); }
      const points = this.front?.points[slot] ?? this.drawn(slot), covered = (this.front?.covered ?? this.under.covered)[slot]!;
      const field = this.fields[slot], drawn = this.made[slot];
      if (drawn && covered !== 15) { const made = drawn.deref(); if (made) existingWork()?.drawn(made); this.made[slot] = undefined; }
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

  // source: OURS, a page that has come and waits for the next choice to take it is asked for no second time
  private answered(answer: FlatGround['answers'][number]) {
    this.answers.push(answer);
    this.held.add(nameKey(answer.name));
  }
  private ask(name: PageName, errorPx: number, ahead: boolean, chosen = false, relief = false) {
    const { pending, land, radiusM, picture } = this;
    const key = nameKey(name);
    if (this.expecting && !ahead) ahead = chosen = true;
    if (this.setbacks.waits(key) || this.held.has(key)) return;
    const had = pending.get(key);
    if (had && (!had.ahead || ahead && had.chosen === chosen)) {
      if (ahead && !had.ahead) return;
      Object.assign(had, { picture, errorPx, ahead, expected: this.ending });
      return;
    }
    const asked: Asked = { picture, errorPx, ahead, chosen, expected: this.ending };
    pending.set(key, asked);
    if (!ahead) this.sent++;
    const request = pageRequest(land, radiusM, name, this.depthBar);
    asked.drop = this.maker.ask({ ...request, ...this.terms.preview && { preview: this.terms.preview }, ...this.terms.solving === 'coarse' && { coarse: true }, ...relief && { relief: true } }, (page, ms) => {
      if (pending.get(key) !== asked) return;
      pending.delete(key);
      this.setbacks.over(key);
      if (!relief) this.pageMs += (ms - this.pageMs) / PAGES_TOLD;
      this.answered({ name, page, ms, ahead: asked.ahead, bare: relief && !('relief' in page && page.relief) });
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
    for (const turned of roundViews(view)) for (const { name, slot } of this.read(turned, ROOM, COARSER * TEXEL_PX).pages) { names.set(nameKey(name), name); whole &&= slot >= 0; }
    this.ring = { eye: view.eye, names: [...names.values()], whole, arrivals: this.arrivals };
    return this.ring.names;
  }

  private readAhead(view: ViewAhead) {
    const most = view.chosen || view.inS === undefined ? Infinity : view.inS * 1000 * (existingWork()?.hands ?? 1) / this.pageMs;
    let texelPx = view.coarse ? COARSER * TEXEL_PX : TEXEL_PX, { pages } = this.read(view, ROOM, texelPx);
    while (texelPx < COARSER * TEXEL_PX && pages.filter(({ slot }) => slot < 0).length > most) ({ pages } = this.read(view, ROOM, texelPx *= Math.SQRT2));
    return { pages, fine: texelPx === TEXEL_PX };
  }

  private ending = false;
  private endedAt = -1;
  end(views: readonly ViewAhead[] = [], round = false) {
    const { table, picture, pending } = this;
    if (this.front) return;
    if (!this.whole && this.terms.preparing) return;
    // source: OURS, a choice that stands still hears of another place to come, and what only the place before it wanted goes
    if (this.endedAt === picture) for (const asked of pending.values()) if (asked.ahead && asked.expected) asked.picture = picture - 1;
    this.endedAt = picture;
    this.ending = true;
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
    this.ending = false;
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
  private left = false;
  // source: OURS, a choice that is still being made would put back what is let go here, so it ends first
  letGo() {
    this.newToEye = true;
    this.finerDue = false;
    this.stood = undefined;
    this.heldForRoom = undefined;
    this.places.clear();
    this.waits.clear();
    this.before = this.askedS = undefined;
    this.spareBytes = 0;
    this.pictures.forget();
    this.left = this.going.open;
  }
  rest(stays = false) {
    for (const [slot, fine] of this.blending) this.mesh(slot, fine);
    this.blending.clear();
    this.shares.fill(1);
    if (!stays) this.letGo();
    this.heldForRoom = undefined;
    this.waits.clear();
    this.before = this.askedS = undefined;
    for (const { drop } of this.pending.values()) drop?.();
    this.pending.clear();
    this.setbacks.clear();
  }
  close() { this.rest(); this.maker.stop(); }
}

export { patchMesh, root };
const aboveOf = (name: PageName): PageName => ({ ...name, level: name.level - 1, i: name.i >> 1, j: name.j >> 1 });
const nameKey = ({ face, level, i, j }: PageName) => [face, level, i, j].join('/');

const noWaits = () => ({ widerNotWhole: 0, noRoom: 0, outOfView: 0, eyeMovesOn: 0 });
type Why = keyof ReturnType<typeof noWaits>;
type FeetReason = 'pressed' | 'screen' | 'chosen';
interface Asked { chosen: boolean; picture: number; errorPx: number; ahead: boolean; expected: boolean; drop?: (() => void) | void }

interface Shown { readonly samples: readonly (GroundSamples & { pointsM: Vec3[] } | undefined)[]; readonly points: readonly Vec3[][]; readonly shownIn: ArrayLike<number>; readonly picture: number }
type SlotOrPending = number;
export interface GroundPatch extends Extent { name: PageName; edges: number; slot: SlotOrPending; readonly drowned?: true }
