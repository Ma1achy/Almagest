/** The grounds of all spheres on the graphics card: one store of pages, made by workers, and what turns substances into light. Layouts: body/land.wgsl. */
import { PC_PER_KM, convert, convertVector } from '../../../rosse-core/frames';
import { cameraFocalPx, cameraPlace, type CameraState, type FlightFrames } from '../../../rosse-core/camera';
import { viewAxes, type Bands, type BodyFrame } from '../frame';
import { AU_M, radiance, type BodyScene, type Sphere } from '../scene';
import type { V3 } from '../light';
import { glowMap, shadeS } from '../warm';
import { TEXEL_PX, fitted, type GroundView } from './ask';
import { boundsKm, choose } from './choose';
import { DEEPEST, STORE, finestLevel } from './cube';
import { COLUMNS, LOOSE, ROCK, ROWS, STEFAN, groundHeat, type Soil } from './heat';
import { unit } from './noise';
import { shareOf, type Page } from './page';
import { BOTTOM_M, DRY, TOP_M } from './relief';
import { SUBSTANCES, reflectance, sentBack } from './spectra';
import { BALLS, PageTable, type PageName } from './table';
import type { PageJob } from './worker';

/** Pages a side of an atlas layer, and layers: 66 MB each. */
const SIDE = 30, PER_LAYER = SIDE * SIDE, LAYERS = 4, HEAD_FLOATS = 16, GLOWS = 64, COLDEST = 20, HOTTEST = 2500;
/** Slots kept empty ahead of need, pages put on the graphics card a frame, and pages a worker is given before it answers. */
const SPARE = 0.04, TAKE_IN = 8, AHEAD = 2;
/** Floats of the shader's Lands: what all grounds share, then a LandBody for each. */
const SUNS = 8, SOILS = 8, SOIL = 12, GLOW_AT = 4 + SOILS * SOIL, SHARED = GLOW_AT + SOILS * GLOWS * 4;
const WATTS = 32, FACES = WATTS + SUNS * 4, CELLS_AT = FACES + 12, HEAT_AT = CELLS_AT + 3 * (DEEPEST + 1) * 4, BODY = HEAT_AT + ROWS * COLUMNS * SOILS;
const TILES = ['height', 'share', 'state', 'cover'] as const;
const text = (n: PageName) => `${n.ball}/${n.face}/${n.level}/${n.i}/${n.j}`;

/** One sphere's ground. `row` names it in the table and among the shader's bodies for as long as it is in the scene. */
interface Ground {
  sphere: Sphere; key: string; row: number; faces: number; sum: Float64Array;
  /** Of level ground, K: a value for every place and soil. */
  heat: Float32Array | null; heatKey: string; f32: Float32Array<ArrayBuffer>;
}

/**
 * Where a place N on the unit sphere lies on the three pairs of faces and on every level's pages, in double precision. The shader adds a place's
 * way from N to it, so a texel of a centimetre is as exact as one of ten kilometres. `into`: three vec4f (N's face coordinates, its part along the
 * axis without sign, that sign; no use, and 0, where N is far to the side), then for level and axis the page's number (two i32) and the rest (two f32).
 */
export function cellsOf(n: V3, into: Float32Array): void {
  const words = new Int32Array(into.buffer, into.byteOffset, into.length);
  for (let a = 0; a < 3; a++) {
    const front = Math.abs(n[a]!), use = front > 0.25, u = [n[(a + 1) % 3]! / front, n[(a + 2) % 3]! / front] as const;
    into.set(use ? [u[0], u[1], front, Math.sign(n[a]!)] : [0, 0, 0, 0], 4 * a);
    for (let l = 0; l <= DEEPEST; l++) for (let k = 0; k < 2; k++) {
      const g = use ? (u[k]! + 1) * 2 ** l / 2 : 0, whole = Math.floor(g), o = 12 + 4 * (3 * l + a) + k;
      words[o] = whole; into[o + 2] = g - whole;
    }
  }
}

export class LandStore {
  /** Pages made, their milliseconds in a worker, the longest wait from asking to showing, ms; pages read by the last picture, and at which width of texels. */
  readonly made = { pages: 0, workMs: 0, longestMs: 0, read: 0, held: 0, deepest: 0, texelPx: TEXEL_PX };
  data!: GPUBuffer; readonly heads: GPUBuffer; readonly sampler: GPUSampler;
  readonly tiles: Record<typeof TILES[number], GPUTexture>;
  readonly table: PageTable;
  /** Changes when `data` is another buffer. */
  version = 0;
  /** Pages kept besides what the picture reads: for tests. */
  keep: readonly PageName[] = [];
  private grounds: Ground[] = [];
  private readonly shared = new Float32Array(SHARED);
  private glowKey = '';
  /** Of each page and all finer ones made on it, km: lowest and highest ground, steepest slope. */
  private readonly low: Float32Array; private readonly high: Float32Array; private readonly steep: Float32Array;
  private readonly head: Float32Array<ArrayBuffer>; private readonly bits: Uint32Array;
  private readonly workers: { worker: Worker; given: number }[] = [];
  private queue: { name: PageName; since: number }[] = [];
  /** Asked for: when. Made and not yet in the store. */
  private readonly asked = new Map<string, number>(); private given = 0; private answers = 0;
  private early: { name: PageName; page: Page }[] = [];
  private picture = 0; private viewKey = ''; private changed = true; private moving = false; private texelPx = TEXEL_PX;

  constructor(private readonly device: GPUDevice, spheres: readonly Sphere[], private readonly onPage: () => void,
    /** Makes the pages here and now, without workers: for tests. */
    private readonly make?: (job: PageJob) => Page, readonly layers = LAYERS) {
    const any = spheres.length > 0, side = any ? SIDE * STORE : 1, room = any ? layers * PER_LAYER : 1;
    const texture = (label: string, format: GPUTextureFormat) => device.createTexture({ label: `ground ${label}`, format, size: [side, side, any ? layers : 1],
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    this.tiles = { height: texture('height', 'rg16float'), share: texture('share', 'rgba8unorm'), state: texture('state', 'rgba8unorm'), cover: texture('cover', 'rgba8unorm') };
    this.table = new PageTable(room);
    this.low = new Float32Array(room); this.high = new Float32Array(room); this.steep = new Float32Array(room);
    this.head = new Float32Array(room * HEAD_FLOATS); this.bits = new Uint32Array(this.head.buffer);
    // The table first, then the heads, in one buffer: the trace has no binding to spare.
    this.heads = device.createBuffer({ label: 'ground pages', size: this.table.entries.byteLength + this.head.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.scene(spheres);
  }
  /** Bytes on the graphics card. */
  get bytes(): number { return Object.values(this.tiles).reduce((a, t) => a + t.width * t.height * t.depthOrArrayLayers * 4, this.heads.size + this.data.size); }

  /** The spheres that have ground now. What stays keeps its pages. */
  scene(spheres: readonly Sphere[]): void {
    if (spheres.length > BALLS) throw new RangeError(`At most ${BALLS} spheres with ground`);
    const keyOf = (s: Sphere) => JSON.stringify([s.id, s.radiusM, s.land]), keys = spheres.map(keyOf);
    for (const g of this.grounds) if (!keys.includes(g.key)) this.table.dropBall(g.row);
    this.grounds = this.grounds.filter(g => keys.includes(g.key));
    spheres.forEach((sphere, n) => {
      const old = this.grounds.find(g => g.key === keys[n]);
      if (old) { old.sphere = sphere; return; }
      let row = 0;
      while (this.grounds.some(g => g.row === row)) row++;
      this.grounds.push({ sphere, key: keys[n]!, row, faces: 0, sum: new Float64Array(DRY.length), heat: null, heatKey: '', f32: new Float32Array(BODY) });
    });
    // Asked for by a sphere that is gone, whose row another may have now.
    this.queue = []; this.early = []; this.asked.clear();
    const rows = Math.max(1, ...this.grounds.map(g => g.row + 1)), size = 4 * (SHARED + rows * BODY);
    if (this.data?.size !== size) {
      this.data?.destroy();
      this.data = this.device.createBuffer({ label: 'ground data', size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      this.version++; this.glowKey = '';
      for (const g of this.grounds) g.heatKey = '';
    }
    this.changed = true;
    this.tell();
  }
  private of(id: string): Ground | undefined { return this.grounds.find(g => g.sphere.id === id); }
  /** The shader's number for a sphere's ground, once its six faces are there; else undefined, and it is drawn as a plain sphere. */
  row(id: string): number | undefined { const g = this.of(id); return g && g.faces === 6 ? g.row : undefined; }

  /** Everything the last picture read is here, and nothing still comes or goes. */
  get ready() { return !this.grounds.length || !this.changed && !this.moving && !this.queue.length && this.given === this.answers && !this.early.length && this.grounds.every(g => g.faces === 6); }

  /** For tools that wait for a finished picture. */
  private tell(): void { Object.assign(globalThis, { __landReady: this.ready, __landMade: this.made }); }

  /** Which pages the picture reads, what is missing, and what has come: once a frame. `seconds` since the last; endless after a cut. */
  private follow(scene: BodyScene, camera: CameraState, frames: FlightFrames, seconds: number): void {
    const table = this.table, cut = seconds === Infinity;
    table.now += cut ? 1 : seconds;
    const views = this.grounds.map(g => {
      const ground = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${g.sphere.id}`)!.ground, k = ground.unitPc / PC_PER_KM;
      const view: GroundView = { eye: convert(cameraPlace(camera, frames), ground).offset.map(x => x * k) as V3, axes: viewAxes(camera, frames, ground) as [V3, V3, V3],
        focalPx: cameraFocalPx(camera), widthPx: camera.width, heightPx: camera.height };
      return { g, view };
    });
    const key = JSON.stringify([views.map(v => v.view), this.texelPx, this.keep.length]);
    for (let turn = 0; ; turn++) {
      // With pages made here and now, all that a picture needs is made for it, a level a turn.
      const came = this.takeIn(this.make || cut ? Infinity : TAKE_IN);
      if (key !== this.viewKey || this.changed || came) this.ask(views);
      this.viewKey = key;
      if (!this.make || !this.queue.length && !this.changed || turn > 2 * DEEPEST) break;
      for (const { name } of this.queue.splice(0)) this.early.push({ name, page: this.make(this.job(name)!) });
    }
    if (cut) table.settle();
    this.moving = table.tend(this.picture, Math.ceil(SPARE * table.capacity));
    this.send();
    this.next();
    Object.assign(this.made, { held: table.used, deepest: table.byLevel.reduce((a, n, l) => n ? l : a, 0), texelPx: this.texelPx });
    this.tell();
    // Something still comes in: another frame.
    if (this.moving || this.early.length || this.changed) this.onPage();
  }

  private ask(views: { g: Ground; view: GroundView }[]): void {
    const table = this.table, room = table.capacity - Math.ceil(SPARE * table.capacity), missing: PageName[] = [];
    this.picture++;
    this.changed = false;
    let read = 0;
    const heights = { low: this.low, high: this.high };
    for (const name of this.keep) { const slot = table.find(name); if (slot < 0) missing.push(name); else table.want(slot, this.picture); }
    for (const { g, view } of views) for (const { name, slot } of choose(table, heights, g.row, g.sphere.radiusM / 1e3, view, this.texelPx, room - read, finestLevel(g.sphere.radiusM))) {
      read++;
      if (slot < 0) missing.push(name); else table.want(slot, this.picture);
    }
    this.made.read = read;
    // More is read than fits, or there is room again: another width of texels, and one more picture.
    const px = fitted(this.texelPx, read, room);
    if (Math.abs(px / this.texelPx - 1) > 0.01) { this.texelPx = px; this.changed = true; }
    const now = performance.now(), wanted = new Set(missing.map(text)), early = new Set(this.early.map(e => text(e.name)));
    this.early = this.early.filter(e => wanted.has(text(e.name)));
    this.queue = missing.filter(n => !early.has(text(n)) && !this.asked.has(text(n))).sort((a, b) => a.level - b.level).map(name => ({ name, since: now }));
  }
  private job(name: PageName): PageJob | undefined {
    const g = this.grounds.find(x => x.row === name.ball);
    return g && { land: g.sphere.land!, radiusM: g.sphere.radiusM, face: name.face, level: name.level, i: name.i, j: name.j };
  }
  private next(): void {
    if (this.make) return;
    const count = Math.max(1, Math.min(4, (globalThis.navigator?.hardwareConcurrency ?? 4) - 3));
    while (this.queue.length) {
      let w = this.workers.find(x => x.given < AHEAD);
      if (!w) {
        if (this.workers.length >= count) return;
        this.workers.push(w = { worker: new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), given: 0 });
      }
      const { name } = this.queue.shift()!, to = w, key = this.grounds.find(g => g.row === name.ball)!.key, since = performance.now(), id = this.given++;
      to.given++;
      this.asked.set(text(name), since);
      const answer = ({ data }: MessageEvent<{ id: number; page: Page; ms: number }>) => {
        if (data.id !== id) return;
        to.worker.removeEventListener('message', answer);
        to.given--; this.answers++;
        this.made.workMs += data.ms;
        if (this.grounds.some(g => g.row === name.ball && g.key === key)) {
          this.asked.delete(text(name));
          this.early.push({ name, page: data.page });
          this.made.longestMs = Math.max(this.made.longestMs, performance.now() - since);
        }
        this.next();
        this.onPage();
      };
      to.worker.addEventListener('message', answer);
      to.worker.postMessage({ id, job: this.job(name) });
    }
  }

  /** Put up to `most` made pages in the store, coarse ones first; one whose coarser page is not here waits for it. */
  private takeIn(most: number): boolean {
    if (!this.early.length) return false;
    this.early.sort((a, b) => a.name.level - b.name.level);
    const wait: typeof this.early = [];
    let came = 0;
    for (const e of this.early) {
      const g = this.grounds.find(x => x.row === e.name.ball);
      if (!g || this.table.find(e.name) >= 0) continue;
      if (came >= most || e.name.level && this.table.find({ ...e.name, level: e.name.level - 1, i: e.name.i >> 1, j: e.name.j >> 1 }) < 0) { wait.push(e); continue; }
      // Before the ball has all its faces it is a plain sphere, and what comes is no change of the picture.
      const slot = this.table.take(e.name, this.picture, g.faces < 6);
      if (slot >= 0) { this.put(g, slot, e.name, e.page); came++; }
    }
    this.early = wait;
    return came > 0;
  }

  private put(g: Ground, slot: number, name: PageName, page: Page): void {
    const at = [slot % SIDE * STORE, Math.floor(slot / SIDE) % SIDE * STORE, Math.floor(slot / PER_LAYER)] as const, q = this.device.queue;
    const texels = { height: halves(page.height), share: page.share, state: page.state, cover: page.cover };
    for (const tile of TILES) q.writeTexture({ texture: this.tiles[tile], origin: at }, texels[tile] as Uint8Array<ArrayBuffer>, { bytesPerRow: STORE * 4 }, [STORE, STORE]);
    const { low, high } = boundsKm(page), o = slot * HEAD_FLOATS;
    this.low[slot] = low; this.high[slot] = high + 1e-6 * Math.abs(high); this.steep[slot] = page.steepest;
    this.head.set([page.midM / 1e3, 0, this.high[slot]!, page.steepest, ...page.rest], o);
    this.bits[o + 1] = page.names.slice(0, 4).reduce((a, n, c) => a | (n + 1) << 8 * c, 0);
    this.bits.set([this.table.names[3 * slot]! | page.names[4] << 16, name.i, name.j], o + 12);
    this.table.turned.add(slot);
    for (let up = this.table.above(slot); up >= 0; up = this.table.above(up)) {
      if (this.high[up]! >= this.high[slot]! && this.steep[up]! >= page.steepest && this.low[up]! <= low) break;
      this.low[up] = Math.min(this.low[up]!, low);
      this.head[up * HEAD_FLOATS + 2] = this.high[up] = Math.max(this.high[up]!, this.high[slot]!);
      this.head[up * HEAD_FLOATS + 3] = this.steep[up] = Math.max(this.steep[up]!, page.steepest);
      this.table.turned.add(up);
    }
    if (name.level === 0) {
      g.faces++;
      for (let k = 0; k < STORE * STORE; k++) {
        let rest = 1;
        page.names.forEach((n, c) => { const v = shareOf(page, k, c); g.sum[n]! += v; rest -= v; });
        page.rest.forEach((v, n) => { g.sum[n]! += Math.max(rest, 0) * v; });
      }
    }
    this.made.pages++;
  }
  /** Changed words of the table and heads to the graphics card. */
  private send(): void {
    const { entries, dirty, turned, since } = this.table, q = this.device.queue;
    for (const at of dirty) q.writeBuffer(this.heads, 4 * at, entries, at, 1);
    for (const s of turned) { this.head[s * HEAD_FLOATS + 15] = since[s]!; q.writeBuffer(this.heads, entries.byteLength + 4 * s * HEAD_FLOATS, this.head, s * HEAD_FLOATS, HEAD_FLOATS); }
    dirty.clear(); turned.clear();
  }

  /** Share of light a whole sphere sends back in each channel: what it has as a point. Null until its ground is there. */
  mean(id: string, bands: Bands): V3 | null {
    const g = this.of(id);
    if (!g || g.faces < 6) return null;
    const all = g.sum.reduce((a, b) => a + b, 0);
    return [0, 1, 2].map(c => DRY.reduce((a, name, n) => a + g.sum[n]! / all * inBand(bands, c, um => reflectance(name, um)), 0)) as V3;
  }

  /** What a whole sphere sends out by its heat at every place, its soils mixed as on all of it; `name` says when it is another. */
  glow(id: string, bands: Bands): { name: string; map: () => Float32Array<ArrayBuffer> } | null {
    const g = this.of(id), heat = g?.heat;
    if (!g || g.faces < 6 || !heat) return null;
    const all = g.sum.reduce((a, b) => a + b, 0), share = DRY.map((_, n) => Math.round(g.sum[n]! / all * 50) / 50);
    return { name: g.heatKey + share, map: () => glowMap(heat, DRY.map((n, k) => ({ share: share[k]!, sent: um => reflectance(n, um) })), bands) };
  }

  /** Before the frame's spheres are laid out: which grounds are there is known after it. */
  update(scene: BodyScene, camera: CameraState, frames: FlightFrames, seconds: number): void { if (this.grounds.length) this.follow(scene, camera, frames, seconds); }

  write(scene: BodyScene, camera: CameraState, frames: FlightFrames, f: BodyFrame, bands: Bands, pixelAngle: number): void {
    if (!this.grounds.length) return;
    const suns = f.sourceRow.map(r => f.order[r]!), d = this.shared;
    d[0] = this.table.now;
    new Uint32Array(d.buffer)[1] = this.table.entries.length - 1;
    DRY.forEach((name, n) => {
      const sent = [0, 1, 2].map(c => inBand(bands, c, um => reflectance(name, um)));
      d.set([...sent, SUBSTANCES[name].rock ? ROCK : LOOSE, ...suns.slice(0, SUNS).map(x => 1 - sentBack(name, x.temperatureK))], 4 + SOIL * n);
    });
    const colours = JSON.stringify(bands), fresh = this.glowKey !== colours;
    if (fresh) {
      this.glowKey = colours;
      DRY.forEach((name, n) => { for (let k = 0; k < GLOWS; k++) {
        const T = COLDEST * (HOTTEST / COLDEST) ** (k / (GLOWS - 1)), o = GLOW_AT + 4 * (n * GLOWS + k);
        // The share sent out goes with each wavelength's own light, and only then is the mean of the band taken.
        for (let c = 0; c < 3; c++) d[o + c] = Math.max(-80, Math.log(bands.channels[c]!.reduce((a, [um, w]) => a + w * (1 - reflectance(name, um / (1 + bands.z))) * radiance(T, um, bands.z), 0)));
        d[o + 3] = 1 - sentBack(name, T);
      } });
    }
    // The large tables only when they are new.
    this.device.queue.writeBuffer(this.data, 0, d, 0, fresh ? SHARED : GLOW_AT);
    for (const g of this.grounds) this.body(g, scene, camera, frames, f, suns, pixelAngle);
  }

  private body(g: Ground, scene: BodyScene, camera: CameraState, frames: FlightFrames, f: BodyFrame, suns: Sphere[], pixelAngle: number): void {
    const s = g.sphere, d = g.f32, ground = frames.solid!.find(x => x.frame.id === `${scene.frame.id}/${s.id}`)!.ground, on = (v: V3) => unit(convertVector(v, scene.frame, ground) as V3);
    viewAxes(camera, frames, ground).forEach((a, k) => d.set([...a, 0], 4 * k));
    const day = f.days.find(x => x.sphere === s)!.day, k = ground.unitPc / PC_PER_KM, eye = convert(cameraPlace(camera, frames), ground).offset.map(x => x * k) as V3, far = Math.hypot(...eye);
    d.set([...on(day.pole), s.radiusM / 1e3], 12);
    d.set([...on(day.noon), TOP_M / 1e3], 16);
    d.set([BOTTOM_M / 1e3, pixelAngle, 0, shadeS(s)], 20);
    new Uint32Array(d.buffer)[22] = Math.min(finestLevel(s.radiusM), Math.max(0, this.made.deepest));
    const n = eye.map(x => x / far) as V3;
    d.set([...n, far - s.radiusM / 1e3, this.texelPx], 24);
    suns.slice(0, SUNS).forEach((x, q) => { d[WATTS + 4 * q] = STEFAN * x.temperatureK ** 4 * (x.radiusM / AU_M) ** 2 / Math.max(f.sources[8 * q + 1]!, 1e-30); });
    cellsOf(n, d.subarray(FACES, HEAT_AT));
    // Heat moves with the suns' heights and distances only: the columns count from the first one.
    const key = JSON.stringify([day.suns, day.spin, suns.map(x => x.temperatureK)]), warmed = key !== g.heatKey;
    if (warmed) {
      g.heatKey = key;
      const soils = DRY.map((name): Soil => ({ inertia: SUBSTANCES[name].rock ? ROCK : LOOSE, takes: suns.map(x => 1 - sentBack(name, x.temperatureK)), emits: T => 1 - sentBack(name, T) }));
      const heat = g.heat = groundHeat(day.suns, day.spin, soils);
      for (let at = 0; at < ROWS * COLUMNS; at++) for (let n = 0; n < soils.length; n++) d[HEAT_AT + at * SOILS + n] = heat[at * soils.length + n]!;
    }
    this.device.queue.writeBuffer(this.data, 4 * (SHARED + g.row * BODY), d, 0, warmed ? BODY : HEAT_AT);
  }

  destroy(): void {
    for (const w of this.workers) w.worker.terminate();
    for (const name of TILES) this.tiles[name].destroy();
    this.data.destroy(); this.heads.destroy();
  }
}

/** Mean over a channel's wavelengths, where the ground is: before the shift to the red. */
const inBand = (b: Bands, c: number, f: (um: number) => number) => {
  let sum = 0, all = 0;
  for (const [um, w] of b.channels[c]!) { sum += w * f(um / (1 + b.z)); all += w; }
  return all ? sum / all : f(b.channels[c]![0]![0] / (1 + b.z));
};

const F = new Float32Array(1), U = new Uint32Array(F.buffer);
function halves(v: Float32Array): Uint16Array {
  const out = new Uint16Array(v.length);
  for (let i = 0; i < v.length; i++) {
    F[0] = v[i]!;
    const x = U[0]!, e = (x >>> 23 & 255) - 112, sign = x >>> 16 & 0x8000, m = x & 0x7fffff;
    // Rounded to the nearest; what is too small for a normal number is kept as a smaller one.
    out[i] = sign | (e >= 31 ? 0x7bff : e > 0 ? (e << 10) + (m + 0x1000 >>> 13) : e > -10 ? (m | 0x800000) + (1 << 13 - e) >>> 14 - e : 0);
  }
  return out;
}
