// The scene's place in the catalogue's universe: what the sky lists, which galaxy is drawn in full, and the way from one
// to the next. One galaxy is the scene, in its own frame; all others are rows of the sky (universe/sky.ts). Near enough,
// the largest of them becomes the scene, made from its own record; the one left behind folds back into its row.
import { spawn } from '../core/spawn';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, enterFlyFromOrbit, mat3ToQuat, type CameraState, type FlyInputState } from '../core/camera';
import type { Galaxy } from '../photometric/census/galaxy';
import { stellarBudget } from '../photometric/physics/galaxy-model';
import { galaxyScale } from '../photometric/scene/units';
import { SCENE_RD } from '../photometric/physics/units';
import type { ObsState, ProceduralGalaxyParams } from '../photometric/types';
import { USUAL_UNIVERSE, seedOf } from '../names/universe';
import { drawnSeed } from '../universe/address';
import { commonIn, NONE, type Common } from '../universe/common';
import { nowIn, TODAY, type Now } from '../universe/now';
import { type Address, type Cone, type GalaxyRecord, type Place, type Vec3, type Wish } from '../universe/interface';
import { Pool, type Post } from '../universe/pool';
import { browserShelf, type Shelf } from '../engine/shelf';
import { MOST_GALAXIES, axesOf, ballShare, between, keyOf, pickSpot, plainLight, project, skyTable, spots, type Counts, type Seen, type SkyPicture, type SkySource, type Spot, type View } from '../universe/sky';
import { firstSky, type FirstSky } from '../universe/first-sky';
import { HOME } from '../universe/home';
import { covers, Found as Store, goalDepth, LEAST_DEPTH, stillDeep, type Look } from '../universe/found';
import { UnfoundLight } from '../universe/unfound';
import { coneArcsec2 } from '../universe/units';
import { MOST_POINTS, pointRecords, shares } from '../universe/points';
import { addressOf, galaxyScene } from './galaxy-scene';
export { addressOf } from './galaxy-scene';

/** What is asked of a session: the part of RendererSession used here, so that tests need no graphics. */
export interface Host {
  readonly params: ProceduralGalaxyParams; readonly camera: CameraState; readonly obs: ObsState; qualityTier: ProceduralGalaxyParams['qualityTier'];
  markDirty(): void; markModelDirty(): void; setCameraMode(mode: 'orbit' | 'fly'): unknown;
  /** The star system one is at, in the frame of the galaxy that is the scene. */ readonly starSystem?: { close(): void };
  readonly renderer: { universe: SkySource | null; canPrepare: boolean; sceneState(p: ProceduralGalaxyParams): 'none' | 'made' | 'shown'; prefetchScenario?(p: ProceduralGalaxyParams): void };
}
/** The same shape as `Where` of cloud/names-and-search: names, numbers and search take and give it. */
export interface Where { galaxy: Address }
/** What a click on the sky gives. */
export interface Found { where: Where; key: string; name: [hi: number, lo: number]; kind: string; /** Mpc. */ distance: number; z: number; suns: number }

export const KINDS = ['spiral', 'barred spiral', 'lenticular', 'elliptical', 'irregular', 'clumpy', 'compact', 'merger', 'disc'] as const;
/** Half-light radius on the picture, pixels at 1000 high, at which a galaxy is drawn in full, and the share of it at which it folds back. */
export const FULL_PX = 14, FOLD = 0.6;
export { HOME };
/** Where a universe may begin: the nearest galaxy like this to the middle. */
export const STARTS = {
  spiral: { kinds: ['spiral', 'barred spiral'], logStars: [10.3, 11.2], satellite: false },
  barred: { kinds: ['barred spiral'], logStars: [10.2, 11.3] },
  elliptical: { kinds: ['elliptical'], logStars: [10.8, 12.2] },
  cluster: { kinds: ['elliptical'], logHost: [14.3, 15.6], logStars: [11, 12.6], satellite: false },
  void: { density: [0, .3], logStars: [9.5, 11], satellite: false },
} as const satisfies Record<string, { readonly [K in keyof Wish]: Wish[K] extends (infer T)[] | undefined ? readonly T[] : Wish[K] }>;
export type Start = keyof typeof STARTS;
/** Depth that shows about twenty galaxies in a cone of this half angle: 55 a square degree to 17.77 (docs/universe-catalogue.md, counts), 10^0.6 more each magnitude. */
export const firstDepth = (half: number) => Math.max(LEAST_DEPTH, Math.min(20, Math.round(17.77 + Math.log10(20 / (55 * 20626.5 * (1 - Math.cos(half)))) / 0.6)));
/** So many galaxies a picture may ask for; a question is given up when the eye has gone so far that its answer would be this many magnitudes less deep; lines of a picture. */
const IN_VIEW = 20000, DEEPER = 1.5, LINES = 1080;
/** Room beyond the picture's corners that is asked for with it, as a share of its half angle: a camera that turns finds its galaxies there. */
const ROOM = 0.5;
/** Magnitudes a second by which the limit follows another lens, and ms between two looks at an answer that is still coming. */
const GLIDE = 3, LOOK_AGAIN = 250;
/** Within this, Mpc, a galaxy's light is no older than 100 million years. */
const NEAR = 30;
/** Farthest place asked for, Mpc: redshift 10. */
const FAR = 9600;

const told = (e: unknown) => e instanceof Error ? e.message : String(e);
const moved = (p: Place, mpc: ArrayLike<number>): Place => {
  const o = p.offset.map((x, i) => x + mpc[i]! * 1e6), c = o.map(x => Math.round(x / 1e6));
  return { cell: p.cell.map((x, i) => x + c[i]!) as Vec3, offset: o.map((x, i) => x - c[i]! * 1e6) as Vec3 };
};
type Axes = [Vec3, Vec3, Vec3];
const PLAIN: Axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const unit = (a: Vec3): Vec3 => { const n = Math.hypot(...a) || 1; return a.map(x => x / n) as Vec3; };
const smooth = (u: number) => { const t = Math.min(1, Math.max(0, u)); return t * t * t * (10 - 15 * t + 6 * t * t); };

/** One galaxy that is, or was, the scene. */
interface Stage { key: string; place: Place; axes: Axes; params: ProceduralGalaxyParams; seen: Seen; /** Not from a record. */ own: boolean }
interface Voyage { from: Place; to: Place; near: number; stop: number; rows: Axes; u: number; seconds: number; key: string }

/** Distance gone of `total` when `s` of the zeros between both ends' nearness are: it leaves one and comes to the other by equal ratios. */
export function gone(s: number, total: number, near: number, stop: number) {
  const a = Math.log(near / (total + stop)), b = Math.log((total + near) / stop), e = Math.exp(a + (b - a) * s);
  return Math.min(total, Math.max(0, (e * (total + stop) - near) / (1 + e)));
}

export class Universe implements SkySource {
  empty = false;
  /** When the galaxies here are seen: today, unless the universe begins younger. */
  readonly now: Now;
  stage!: Stage;
  /** Scenes that are no record, kept so that one can come back to them; each takes the place of the record at its address. */
  private kept = new Map<string, Stage>();
  /** What has been found, whoever asked. Its places count from where the first scene stood. */
  private store: Store | null = null;
  private version = 0;
  private pool: Pool;
  private stopped = false;
  /** The question on its way. */
  private question: { look: Look; known: number; stop: AbortController } | null = null; private refused = 0;
  /** Magnitude to which this picture goes, and to which it is drawn now. */
  goal = LEAST_DEPTH; shownTo = LEAST_DEPTH;
  private readonly unfound = new UnfoundLight(magnitude => this.pool.to(0).mean({ magnitude }), () => { if (this.stopped) return; if (this.unfound.trouble) this.trouble = this.unfound.trouble; this.host.markDirty(); });
  private brought = { version: -1, atMs: 0, nmgy: 0 };
  private next: Stage | null = null; private fetching = '';
  private voyage: Voyage | null = null;
  private hidden = new Set<string>();
  counts: Counts = { galaxies: 0, rows: 0, listed: 0, sharp: 0, most: 0, bytes: 0 };
  /** Last trouble, in words; the sky stays as it was. */
  trouble = '';
  /** Seconds the last question took, and the depth it went to. */
  last = { seconds: 0, magnitude: 0, count: 0 };

  constructor(private readonly host: Host, make: (failed: (why: string) => void) => Post, workers = 3, readonly seed: number = USUAL_UNIVERSE, private readonly how: Common = NONE) {
    this.now = nowIn(how);
    this.pool = new Pool(workers, make, { seed });
  }
  /** Puts the scene at a galaxy's place. With `at` the scene's parameters are that galaxy's own record (a link); else it is a guest there. */
  async open(at?: string, start?: Start, shipped?: () => Promise<FirstSky>): Promise<void> {
    const sky = shipped && this.seed === USUAL_UNIVERSE && this.now === TODAY ? shipped() : null; sky?.catch(() => {});
    // The usual home is a place of the usual universe only: any other begins in a galaxy of its own.
    const found = !at && (start || this.seed !== USUAL_UNIVERSE || this.now !== TODAY) ? await this.first(start ?? 'spiral') : null;
    if (this.stopped) return;
    const address = at ? addressOf(at) : found ?? HOME, r = await this.pool.to(0).record(address, this.now.eta);
    if (this.stopped) return;
    const key = keyOf(address);
    if (found) this.become(galaxyScene(r.galaxy as Galaxy, drawnSeed(this.seed, address), this.host.qualityTier), key);
    const params = structuredClone(this.host.params);
    this.stage = at || found ? this.stageOf(r, key, params) : { key, place: r.place, axes: PLAIN, params, own: true, seen: guest(key, params) };
    if (this.stage.own) this.kept.set(key, this.stage);
    this.hidden = new Set([key]);
    this.store = new Store(this.stage.place);
    this.host.renderer.universe = this;
    this.version++; this.host.markDirty();
    // What was found beforehand is of the usual universe as it is today, from its usual home; from elsewhere it still tells which galaxies there are.
    sky?.then(f => { if (!this.stopped) this.give(f); }).catch((e: unknown) => { this.trouble = told(e); });
  }
  private give(f: FirstSky) {
    const store = this.store!, eye = between(store.from, f.from);
    store.add(f.entries, eye);
    for (const l of f.looks) store.answered({ ...l, eye });
    const q = this.question;
    if (q && store.depth(q.look.eye, q.look.axis, q.look.half) >= q.look.magnitude) { q.stop.abort(); this.question = null; }
    this.host.markDirty();
  }
  /** Where one begins. A young universe may have no galaxy as large and settled as today's yet: then the nearest large one of its time. */
  private async first(start: Start): Promise<Address> {
    const wish = structuredClone(STARTS[start]) as unknown as Wish, ask = (w: Wish) => this.pool.to(0).pick(w), eta = this.now.eta;
    if (this.now === TODAY) return ask(wish);
    for (const w of [wish, { logStars: [9.5, 12.5], satellite: false }, { logStars: [7.5, 12.5], satellite: false }] as Wish[]) try { return await ask({ ...w, eta }); } catch (e) { if (this.stopped || !/Nothing like that/.test(String(e))) throw e; }
    throw new RangeError('Nothing like that within reach');
  }
  /** The scene's settings become those of a record. */
  private become(to: ProceduralGalaxyParams, key: string | undefined) {
    const { params, obs } = this.host;
    for (const k of Object.keys(params) as (keyof ProceduralGalaxyParams)[]) delete params[k];
    Object.assign(params, structuredClone(to));
    // Beside it, its light has no shift. The angular distance the instrument is set for stays.
    obs.distanceMpc /= (1 + obs.redshiftZ) ** 2; obs.redshiftZ = 0;
    obs.universeAt = key;
    this.host.markModelDirty();
  }
  /** Name of the build whose tiles may be kept in the browser; empty: none are. */
  private build = '';
  private shelf?: Shelf;
  async remember(build: string, shelf = browserShelf()): Promise<void> {
    this.build = build; this.shelf = shelf;
    await Promise.all(Array.from({ length: this.pool.size }, async (_, i) => { const t = await shelf?.take(this.nameOf(i)) as { tiles: Uint8Array<ArrayBuffer> } | undefined; if (t) await this.pool.to(i).load(t.tiles.buffer); }));
  }
  /** Another build may make other tiles: its name comes first. */
  private nameOf(i: number) { return `${this.build}|universe|${this.seed}|${i} of ${this.pool.size}`; }
  private async keepTiles() {
    if (!this.build || !this.shelf) return;
    for (let i = 0; i < this.pool.size && !this.stopped; i++) this.shelf.give(this.nameOf(i), { tiles: new Uint8Array(await this.pool.to(i).save()) });
  }
  close(): void {
    this.stopped = true; this.question?.stop.abort(); this.voyage = null; this.next = null;
    if (this.host.renderer.universe === this) this.host.renderer.universe = null;
    this.pool.close();
    this.host.markDirty();
  }
  get ready() { return !!this.stage; }
  /** The settings name another galaxy than the one the scene is. */
  elsewhere() { return seedOf(this.host.obs) !== this.seed || commonIn(this.host.obs).began !== this.how.began || !this.next && !this.voyage && (this.host.obs.universeAt ?? '') !== (this.stage.own ? '' : this.stage.key); }
  /** How many times faster than beside a galaxy a flight may go: by the way to the nearest listed one, past 45 scene units. */
  pace(): number {
    if (!this.stage || !this.store || !this.empty) return 1;
    const eye = between(this.store.from, this.eye());
    let least = this.store.nearest(eye);
    for (const s of this.own()) least = Math.min(least, Math.hypot(s.at[0] - eye[0], s.at[1] - eye[1], s.at[2] - eye[2]));
    return Math.max(1, Math.min(1e6, least * 1000 / this.unitKpc() / 45));
  }
  /** The scene as it is when nothing of it moved: a preset or an edit changes the guest, or makes a guest of a record. */
  edited(): void {
    if (!this.stage || this.next) return;
    delete this.host.obs.universeAt;
    this.stage = { ...this.stage, params: structuredClone(this.host.params), seen: { ...guest(this.stage.key, this.host.params), at: this.stage.seen.at }, own: true };
    this.kept.set(this.stage.key, this.stage);
  }
  private stageOf(r: GalaxyRecord, key: string, params: ProceduralGalaxyParams): Stage {
    return { key, place: r.place, axes: axesOf(r.axis, r.turn), params, own: false, seen: guest(key, params, r) };
  }

  // --- where the eye is ------------------------------------------------------------
  private unitKpc() { return galaxyScale(this.host.params) * (1 + this.host.obs.redshiftZ) / this.now.a; }
  eye(): Place {
    const p = cameraEye(this.host.camera), k = this.unitKpc() / 1000, a = this.stage.axes;
    return moved(this.stage.place, [0, 1, 2].map(i => k * (p[0] * a[0][i]! + p[1] * a[1][i]! + p[2] * a[2][i]!)));
  }
  /** Right, down and back of the picture in universe axes. */
  private rows(): Axes {
    const r = cameraRotationMatrix(this.host.camera), a = this.stage.axes;
    return [0, 3, 6].map(o => [0, 1, 2].map(i => r[o]! * a[0][i]! + r[o + 1]! * a[1][i]! + r[o + 2]! * a[2][i]!)) as Axes;
  }
  private view(c = this.host.camera): View {
    const eye = this.store ? between(this.store.from, this.eye()) : [0, 0, 0] as Vec3;
    return { width: c.width, height: c.height, focal: cameraFocalPx(c), rotation: cameraRotationMatrix(c), axes: this.stage.axes, eye };
  }
  /** Stands the eye at a place of the universe, in the frame of the scene as it is now. */
  private put(at: Place, rows: Axes) {
    const c = this.host.camera, d = between(this.stage.place, at), k = 1000 / this.unitKpc(), a = this.stage.axes;
    if (c.mode !== 'fly') enterFlyFromOrbit(c);
    c.flyPos = a.map(x => k * dot(x, d)) as Vec3;
    const q = rows.map(r => a.map(x => dot(r, x)));
    c.flyQuat = mat3ToQuat(q.flat()); c.place = undefined; c.aim = undefined; c.goToFlight = null;
    c.flyBankRad = bank(q as Axes);
    this.host.markDirty();
  }

  /** Where the first scene stood: from there the first light is the map that home sees (docs/ports/port-early-universe.md). */
  private home: Place | null = null;
  stands(p: ArrayLike<number>, unitKpc: number) {
    if (!this.stage) return null;
    const a = this.stage.axes, k = unitKpc / 1000 / this.now.a, from = between(this.home ??= this.stage.place, this.stage.place);
    const off = [0, 1, 2].map(i => k * (p[0]! * a[0][i]! + p[1]! * a[1][i]! + p[2]! * a[2][i]!)), zero = between({ cell: [0, 0, 0], offset: [0, 0, 0] }, this.stage.place);
    return { axes: a, at: from.map((x, i) => x + off[i]!) as Vec3, place: zero.map((x, i) => x + off[i]!) as Vec3 };
  }
  // --- the sky, for the renderer ----------------------------------------------------
  private cached: SkyPicture | null = null;
  private made: { key: string; records: Float32Array<ArrayBuffer> } | null = null;
  sky(eye: Parameters<SkySource['sky']>[0], waves: readonly number[], base: number, points?: { reach2: number }): SkyPicture {
    const a = this.stage.axes, p = eye.position, k = eye.unitKpc / 1000 / this.now.a;
    const at = moved(this.stage.place, [0, 1, 2].map(i => k * (p[0]! * a[0][i]! + p[1]! * a[1][i]! + p[2]! * a[2][i]!)));
    const v: View = { ...eye, axes: a, eye: this.store ? between(this.store.from, at) : [0, 0, 0] };
    const list = this.galaxies(), { key: shared, weights, rows, rowWeights } = this.share(v.eye, eye.focal, !!points);
    const faint = this.unfound.light(waves), key = ['catalogue', shared, faint.key, eye.width, eye.height, eye.focal, ...Array.from(eye.rotation), ...Array.from(eye.position), eye.unitKpc, ...waves, base, points?.reach2].join('/');
    if (this.cached?.key === key) return this.cached;
    // Records hang on the list and the scene's frame, weights on the place and the lens besides: a camera that turns asks for neither.
    if (points) {
      const mpc = eye.unitKpc / 1000 / this.now.a, of = [this.seen!.version, this.stage.key, mpc, points.reach2, ...waves].join('/');
      if (this.made?.key !== of) this.made = { key: of, records: pointRecords(list, waves, { axes: a, middle: between(this.store!.from, this.stage.place), unitMpc: mpc, reach2: points.reach2 }) };
    }
    const { data, counts } = skyTable(v, rows, waves, base, this.hidden, MOST_GALAXIES, rowWeights);
    this.counts = counts;
    return this.cached = { key, data, mean: faint.nmgyPerArcsec2, ...points && { points: { ...this.made!, weightKey: shared, weights } } };
  }
  private shared: { key: string; at: number; coming: boolean; weights: Float32Array<ArrayBuffer>; rows: Seen[]; rowWeights: number[]; large: Seen[] } | null = null;
  private turn = 0;
  /** Shares every galaxy's light out between points and rows, as this eye sees it through this lens. */
  private share(eye: Vec3, focal: number, points: boolean) {
    const list = this.galaxies(), own = this.seen!.own, of = [this.version, this.seen!.version, ...eye, focal, this.shownTo, points].join('/'), old = this.shared, now = performance.now();
    // What has just been found comes up from one picture to the next; within one picture all ask for the same.
    if (old && old.key.startsWith(of + '#') && (!old.coming || now - old.at < 8)) return old;
    const { fade, rank, coming } = this.store!.weights(eye, this.shownTo), whole = new Float32Array(list.length), from = this.seen!.held;
    for (let i = 0; i < own; i++) whole[i] = 1;
    for (let i = own; i < list.length; i++) whole[i] = fade[from[i - own]!]!;
    const w = shares(list, whole, this.hidden, eye, focal, points ? MOST_POINTS : 0), order: number[] = [], large: Seen[] = [];
    for (let i = 0; i < list.length; i++) { if (w.rows[i]! > 0) order.push(i); if (w.size[i]! > 1 || i < own) large.push(list[i]!); }
    // Brightest first: were there ever more than the sky has rows, the faintest go without.
    const at = (i: number) => i < own ? -Infinity : rank[from[i - own]!]!;
    order.sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : a - b));
    return this.shared = { key: `${of}#${this.turn++}`, at: now, coming, weights: w.points, rows: order.map(i => list[i]!), rowWeights: order.map(i => w.rows[i]!), large };
  }
  /** Scenes that are no record, and the scene itself, where they stand. */
  private own(): Seen[] { return [...new Set([...this.kept.values(), this.stage])].map(s => ({ ...seenAt(s.seen, this.now.a), at: between(this.store!.from, s.place) })); }
  private seen: { version: number; of: number; stages: string; list: Seen[]; own: number; held: number[] } | null = null; private lookedAt = 0;
  /** All galaxies: first the scenes, which stand in the place of the records at their addresses, then what was found, in the order it was. */
  private galaxies(): Seen[] {
    const store = this.store!, of = this.version, stages = [...this.kept.keys(), this.stage.key].join(), old = this.seen, now = performance.now();
    if (old && old.of === of && old.stages === stages && (old.version === store.version || this.question && now - this.lookedAt < LOOK_AGAIN)) return old.list;
    const own = this.own(), keys = new Set(own.map(s => s.key)), list = [...own], held: number[] = [];
    store.list.forEach((s, i) => { if (!keys.has(s.key)) { list.push(s); held.push(i); } });
    this.lookedAt = now;
    this.seen = { version: store.version, of, stages, list, own: own.length, held };
    return list;
  }

  // --- each frame ---------------------------------------------------------------------
  /** Moves a voyage on, asks for what the view lacks, and hands over between galaxies. */
  tick(dt: number, input?: FlyInputState): void {
    if (!this.stage || this.stopped) return;
    if (this.voyage) {
      if (input && Math.abs(input.forward) + Math.abs(input.right) + Math.abs(input.up) + Math.abs(input.yawDeltaRad) + Math.abs(input.pitchDeltaRad) > 1e-4) this.voyage = null;
      else this.sail(dt);
    }
    this.follow(dt); this.ask();
    if (this.shared?.coming || this.seen && this.seen.version !== this.store!.version && performance.now() - this.lookedAt >= LOOK_AGAIN) this.host.markDirty();
    this.handOver();
  }
  /** How deep the picture goes follows from the width of its pixels; the limit glides there, so that another lens lets the faint ones in and out evenly. */
  private follow(dt: number) {
    const c = this.host.camera;
    // By the field alone, as if every picture had LINES lines: one that is drawn coarser for a while, as in a turn, must lose none.
    this.goal = goalDepth(c.height / LINES / cameraFocalPx(c), LINES ** 2 * c.width / c.height, Infinity, IN_VIEW);
    const way = this.goal - this.shownTo, step = GLIDE * Math.min(dt, 0.1);
    if (Math.abs(way) > 1e-6) { this.shownTo = Math.abs(way) <= step ? this.goal : this.shownTo + Math.sign(way) * step; this.host.markDirty(); }
    // The light of what is not drawn is worked out for an eye of today alone (catalogue.ts `mean`).
    if (this.now !== TODAY) return;
    const store = this.store!, q = this.question, { eye, axis, half } = this.look();
    if (!q) { this.unfound.follow({ knownMagnitude: store.depth(eye, axis, half), goalMagnitude: this.goal, foundNmgy: 0, searchedArcsec2: 0 }, dt); return; }
    const t = performance.now(), b = this.brought;
    if ((b.version !== store.version || this.shared?.coming) && t - b.atMs >= LOOK_AGAIN) this.brought = { version: store.version, atMs: t, nmgy: store.lightNmgy(q.look, Math.max(LEAST_DEPTH, q.known)) };
    this.unfound.follow({ knownMagnitude: q.known, goalMagnitude: this.goal, foundNmgy: this.brought.nmgy, searchedArcsec2: coneArcsec2(q.look.half) }, dt);
  }
  /** Where the picture looks, from the zero of the store: its axis, and the half angle to its corners. */
  private look() {
    const at = this.eye(), c = this.host.camera;
    return { at, eye: between(this.store!.from, at), axis: this.rows()[2].map(x => -x) as Vec3, half: Math.min(Math.PI, Math.atan(Math.hypot(c.width, c.height) / 2 / cameraFocalPx(c))) };
  }
  /** Asks for what this picture lacks: first the bright ones, then all of it. What was found stays; a question for a view that has been left is stopped. */
  private ask() {
    const store = this.store!, { at, eye, axis, half } = this.look(), wide = Math.min(Math.PI, half * (1 + ROOM) + 0.002), q = this.question;
    if (q) {
      const gone = Math.hypot(...eye.map((x, i) => x - q.look.eye[i]!));
      if (covers(q.look, axis, half) && stillDeep(q.look.magnitude, gone) > q.look.magnitude - DEEPER) return;
      q.stop.abort(); this.question = null;
    }
    // One that failed is asked again, but not at every picture.
    if (performance.now() < this.refused) return;
    const known = store.depth(eye, axis, half);
    if (known >= this.goal) return;
    // A little past the goal, so that an eye that moves on need not ask again at once.
    const goal = Math.ceil(this.goal * 2) / 2 + 0.5;
    // First a quick look for the bright ones, then all the way: every question makes its tiles of the web anew, so steps between would cost as much again.
    const magnitude = known === -Infinity ? Math.min(goal, firstDepth(wide)) : goal, look: Look = { eye, axis, half: wide, magnitude }, stop = new AbortController(), mine = this.question = { look, known, stop }, t0 = performance.now();
    this.brought = { version: -1, atMs: 0, nmgy: 0 };
    // Places in the list change when some are let go.
    const had = store.size; store.trim([look]); if (store.size !== had) this.seen = null;
    const cone: Cone = { etaNow: this.now.eta, s: 1, origin: at, apex: at, axis, cosHalf: Math.cos(wide), chi: [0, FAR], cut: { magnitude } };
    this.pool.stream(cone, e => { store.add(e, eye, s => seenAt(s, this.now.a)); }, stop.signal).then(() => {
      if (this.stopped || stop.signal.aborted) return;
      store.answered(look); this.question = null;
      const seconds = (performance.now() - t0) / 1000;
      this.last = { seconds, magnitude, count: store.size };
      this.host.markDirty();
      if (seconds > 5) void this.keepTiles().catch(() => {});
    }).catch((e: unknown) => { if (this.question === mine) { this.question = null; this.refused = performance.now() + 5000; this.trouble = `The sky was not listed: ${told(e)}`; } });
  }

  /** Those that the picture shows, points and rows. */
  private drawn(): Seen[] { const v = this.view(), w = this.share(v.eye, v.focal, true), rows = new Set(w.rows); return this.galaxies().filter((s, i) => w.weights[i]! > 0 || rows.has(s) || this.hidden.has(s.key)); }

  // --- from one galaxy to the next -------------------------------------------------------
  /** Pixels of half-light radius asked for at this picture's height. */
  private limit() { return FULL_PX * this.host.camera.height / 1000; }
  private handOver() {
    // Only what is wider than a pixel can be the next scene.
    const v = this.view(), list = spots(v, this.share(v.eye, v.focal, true).large), size = (key: string) => list.find(s => s.seen.key === key)?.size ?? 0;
    // Orbiting turns about the scene's own middle, so the scene stays; only flight goes from one to another.
    if (this.host.camera.mode !== 'fly') { if (this.empty || !this.hidden.has(this.stage.key)) this.show(); return; }
    if (this.next) { this.arrive(); return; }
    const own = this.offScreen() ? Infinity : size(this.stage.key), most = this.limit();
    const best = list.reduce<Spot | null>((a, s) => s.seen.key !== this.stage.key && s.size > (a?.size ?? most) ? s : a, null);
    if (best && best.size > 1.3 * own) { this.fetch(best.seen.key); return; }
    if (this.empty ? own > most : own >= FOLD * most) this.show(); else this.fold();
  }
  /** The eye is in or beside the scene's galaxy, wherever it looks. */
  private offScreen() {
    const s = this.stage, d = Math.hypot(...between(s.place, this.eye())) * 1000;
    return Math.max(s.seen.discKpc, s.seen.ballKpc) / this.now.a / d * cameraFocalPx(this.host.camera) > this.limit() && !project(this.view(), between(this.store!.from, s.place));
  }
  private fold() { if (this.empty && !this.hidden.size) return; this.empty = true; this.hidden = new Set(); this.version++; this.host.markDirty(); }
  private show() {
    if (!this.empty && this.hidden.has(this.stage.key)) return;
    // The frame loop looks again; drawing meanwhile would only hold the building up (docs/start.md).
    if (this.host.renderer.sceneState(this.host.params) !== 'shown') return;
    this.empty = false; this.hidden = new Set([this.stage.key]); this.version++; this.host.markDirty();
  }
  private fetch(key: string) {
    if (this.fetching === key) return;
    const before = this.kept.get(key);
    if (before) { this.next = before; this.prepare(); return; }
    this.fetching = key;
    // Near enough to fly to, it is as it is today, from whichever side one comes: else its stars would be a little others each time.
    const far = Math.hypot(...between(this.eye(), moved(this.store!.from, this.galaxies().find(s => s.key === key)!.at))), eta = far < NEAR ? this.now.eta : this.now.eta - far;
    this.pool.to(0).record(addressOf(key), eta).then(r => {
      if (this.stopped || this.fetching !== key) return;
      this.fetching = '';
      const params = galaxyScene(r.galaxy as Galaxy, drawnSeed(this.seed, addressOf(key)), this.host.qualityTier);
      this.next = this.stageOf(r, key, params);
      this.prepare();
    }).catch((e: unknown) => { this.trouble = `${key} was not made: ${e instanceof Error ? e.message : e}`; });
  }
  private since = 0;
  private prepare() { this.since = performance.now(); if (this.host.renderer.canPrepare) this.host.renderer.prefetchScenario?.(this.next!.params); this.host.markDirty(); }
  /** The next scene's catalogue is made: the frame changes with the eye standing still, and the sky draws both until its volumes are made too. */
  private arrive() {
    const r = this.host.renderer, n = this.next!;
    if (r.canPrepare && r.sceneState(n.params) === 'none' && performance.now() - this.since < 8000) { r.prefetchScenario?.(n.params); return; }
    const at = this.eye(), rows = this.rows(), { params, camera } = this.host, old = this.unitKpc(), speed = camera.flyVel ?? [0, 0, 0], from = this.stage.axes;
    this.next = null;
    // What was changed by hand stays changed.
    if (JSON.stringify(params) !== JSON.stringify(this.stage.params)) this.edited();
    this.host.starSystem?.close();
    this.empty = true; this.hidden = new Set();
    this.become(n.params, n.own ? undefined : n.key);
    this.stage = n;
    const k = old / this.unitKpc(), v = [0, 1, 2].map(i => k * (speed[0] * from[0][i]! + speed[1] * from[1][i]! + speed[2] * from[2][i]!));
    this.put(at, rows);
    camera.flyVel = n.axes.map(a => dot(a, v)) as Vec3;
    this.version++;
  }

  // --- choosing and going -----------------------------------------------------------------
  /** The galaxy of the sky under a point of the picture, in the camera's pixels. */
  pick(x: number, y: number): Found | null {
    if (!this.stage || !this.store) return null;
    const c = this.host.camera, z = c.digitalZoom ?? 1, all = spots(this.view(), this.drawn()), px = c.width / 2 + (x - c.width / 2) / z, py = c.height / 2 + (y - c.height / 2) / z;
    // The galaxy drawn in full stands before the sky: a point on it is its own.
    if (all.some(q => this.hidden.has(q.seen.key) && Math.hypot(q.x - px, q.y - py) < 2.5 * q.size)) return null;
    const s = pickSpot(all.filter(q => !this.hidden.has(q.seen.key)), px, py);
    return s && this.found(s);
  }
  private found(s: Spot): Found {
    return { where: { galaxy: addressOf(s.seen.key) }, key: s.seen.key, name: s.seen.name, kind: KINDS[s.seen.kind] ?? 'galaxy', distance: s.distance * this.now.a, z: s.seen.z, suns: s.seen.light[4]! * this.now.a ** 2 };
  }
  /** All galaxies on the picture, largest first: for labels and lists. */
  targets(most = 20): (Found & { x: number; y: number; size: number })[] {
    if (!this.stage || !this.store) return [];
    return spots(this.view(), this.drawn()).sort((a, b) => b.size - a.size).slice(0, most).map(s => ({ ...this.found(s), x: s.x, y: s.y, size: s.size }));
  }
  record(where: Where): Promise<GalaxyRecord> { return this.pool.to(0).record(where.galaxy, this.now.eta); }
  get travelling() { return !!this.voyage; }
  halt() { this.voyage = null; }
  /** Flies to a galaxy, wherever it is, and stops before it. `share`: how much of the way is behind already; 1 is there at once.
   *  Where the lens shows it large enough from here there is no way to go: then the direction to it, on the scene's axes. */
  async flyTo(where: Where, share = 0): Promise<Vec3 | null> {
    const r = await this.record(where);
    if (this.stopped) return null;
    const g = r.galaxy as Galaxy, from = this.eye(), c = this.host.camera, d = Math.hypot(...between(from, r.place)), size = Math.max(1.678 * g.discScale * (1 - g.bulge), g.bulgeRadius) / 1000 / this.now.a;
    // Its half-light radius then fills a seventh of the picture's height.
    const stop = Math.max(5 * size, size * cameraFocalPx(c) / (0.15 * c.height)), near = Math.max(0.005, Math.min(d, Math.hypot(...between(this.stage.place, from))));
    if (!(d > stop)) { const way = between(from, r.place); return this.stage.axes.map(a => dot(way, a)) as Vec3; }
    this.voyage = { from, to: r.place, near, stop, rows: this.rows(), u: share, seconds: Math.min(24, 4 + 1.6 * Math.log10(1 + (d / near) * (d / stop))), key: keyOf(where.galaxy) };
    this.host.markDirty();
    return null;
  }
  private sail(dt: number) {
    const v = this.voyage!;
    // Not past the last stretch before the galaxy itself is there to be seen.
    const waits = v.u > 0.8 && (this.stage.key !== v.key || this.empty) && !this.trouble && performance.now() - (this.held ||= performance.now()) < 20000;
    if (!waits) v.u = Math.min(1, v.u + Math.min(dt, 0.1) / v.seconds);
    const way = between(v.from, v.to), total = Math.hypot(...way), x = gone(smooth(v.u), total - v.stop, v.near, v.stop), ahead = unit(way);
    const t = smooth(v.u / 0.3), back = unit(v.rows[2].map((b, i) => b * (1 - t) - ahead[i]! * t) as Vec3);
    // upright as it was, about the new line of sight
    const d0 = v.rows[1], y = unit(d0.map((q, i) => q - dot(d0, back) * back[i]!) as Vec3), right: Vec3 = [y[1] * back[2] - y[2] * back[1], y[2] * back[0] - y[0] * back[2], y[0] * back[1] - y[1] * back[0]];
    this.put(moved(v.from, ahead.map(q => q * x)), t >= 1 || t > 0 ? [right, y, back] : v.rows);
    if (v.u >= 1) { this.voyage = null; this.held = 0; }
  }
  private held = 0;
}

/** Bank of a view about the line of sight, against the scene's upright (core/camera.ts). */
function bank([r, , b]: Axes) {
  const f = b.map(x => -x) as Vec3, h = Math.hypot(f[0], f[1]);
  if (h < 1e-4) return 0;
  const x = -f[1] / h, y = f[0] / h;
  return Math.atan2(r[0] * y * f[2] - r[1] * x * f[2] + r[2] * (x * f[1] - y * f[0]), r[0] * x + r[1] * y);
}
/** A row as an eye sees it for which the universe is `a` times as large as today: the sky's lists count ways in Mpc of today, so sizes and light are given as they would look at those. */
export function seenAt(s: Seen, a: number): Seen {
  if (a === 1) return s;
  const k = 1 / (a * a); return { ...s, z: Math.max(0, (1 + s.z) * a - 1), ballKpc: s.ballKpc / a, discKpc: s.discKpc / a, light: s.light.map(x => x * k), dustPower: s.dustPower * k, radio: s.radio * k, xray: s.xray * k };
}
/** The row of the sky a scene folds back into: from its record, or from what its parameters say. */
export function guest(key: string, p: ProceduralGalaxyParams, r?: GalaxyRecord): Seen {
  const base = { key, row: -1, name: [0, 0] as [number, number], at: [0, 0, 0] as Vec3, fade: 1, satellite: false, z: 0 };
  if (r) {
    const g = r.galaxy as Galaxy, light = Float32Array.from(Object.values(g.seen)), old = g.byAge, ball = old[28]! * g.bulge / Math.max(1e-9, g.light.r), recent = (old[4]! + old[12]! + old[20]!) / Math.max(1e-9, g.light.r);
    return { ...base, name: [g.name.hi, g.name.lo], axis: r.axis, turn: r.turn, z: 0, kind: Math.max(0, KINDS.indexOf(g.kind)), light, ball: ballShare(ball, recent), ballKpc: g.bulgeRadius, discKpc: 1.678 * g.discScale,
      flat: Math.min(1, 1.2 * g.thickness), round: g.spheroidAxis, dustPower: r.dustPower, dustK: r.dustTemperature, radio: r.radio, xray: r.xray };
  }
  const b = stellarBudget(p), k = galaxyScale(p);
  return { ...base, axis: [0, 0, 1], turn: 0, kind: p.bulge > 0.7 ? 3 : p.bar > 0.3 ? 1 : 0, light: plainLight(p.intrinsicLum1e6LsunR * 1e6, b.recentLight), ball: ballShare(b.bulgeLight, b.recentLight),
    ballKpc: p.bulgeSize * k, discKpc: 1.678 * SCENE_RD * k, flat: 0.15, round: p.bulgeFlat, dustPower: 0, dustK: 20, radio: 0, xray: 0 };
}

/** A universe over the session's own workers. */
/** `made` is told at once, so that the opening can be stopped: closed, it touches nothing more of the host. */
export async function openUniverse(host: Host, at?: string, start?: Start, made?: (u: Universe) => void): Promise<Universe> {
  const cores = globalThis.navigator?.hardwareConcurrency ?? 4;
  const u = new Universe(host, failed => spawn('universe', () => new Worker(new URL('../universe/worker.ts', import.meta.url), { type: 'module' }), failed) as unknown as Post, Math.max(1, Math.min(4, cores - 2)), seedOf(host.obs), commonIn(host.obs));
  made?.(u);
  const source = typeof __ALMAGEST_BUILD_SOURCE__ === 'object' ? __ALMAGEST_BUILD_SOURCE__ : null;
  try { if (source?.mode === 'build' && source.commit) await u.remember(source.commit).catch(() => {}); await u.open(at, start, firstSky); } catch (e) { u.close(); throw e; }
  return u;
}
