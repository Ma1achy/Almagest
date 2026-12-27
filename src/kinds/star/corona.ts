/**
 * The hot gas over magnetic stars in ultraviolet and X-ray light, and the jets and fibrils of the red hydrogen line: threads on field lines (star-threads.ts, star-curves.ts), drawn by threads.wgsl into a picture of their own, over the quiet corona of
 * corona.wgsl. All from cloud/stars-look-3. The widest magnetic star in the picture has them; nothing is made before a band shows any of it. Loops are made again each quarter of an hour of the star's clock, one region a job.
 */
import { Table } from '../../engine/table';
import type { Jobs, JobSource } from '../../engine/jobs';
import coronaWgsl from './shaders/corona.wgsl?raw';
import curvesWgsl from './shaders/curves.wgsl?raw';
import noiseWgsl from './shaders/star-noise.wgsl?raw';
import threadsWgsl from './shaders/threads.wgsl?raw';
import keepWgsl from './shaders/threads-keep.wgsl?raw';
import { computePipeline, renderPipeline } from '../../engine/gpu/pipelines';
import { retire } from '../../engine/gpu/retired';
import { Chance } from '../../universe/systems/chance';
import { seconds, steps, window } from '../../universe/clock';
import { BallRows } from '../../engine/body/ball-rows';
import type { Bands } from '../../core/bands';
import type { BodyFrame } from '../../engine/body/body-frame';
import type { V3 } from '../../core/sunlight';
import type { PartLayer, TracePart } from '../../engine/body/trace-part.gpu';
import type { BodyScene, Sphere } from '../../engine/body/scene';
import { fibrils, spicules, type Curves } from './star-curves';
import { makeThreads, NUMBERS, POINTS, type ThreadAsk, type ThreadsMade } from './star-threads';
import { flaresAt } from './star';
import { PIECES_A_PASS, ThreadRows } from './thread-rows';
import { lineShare as hydrogenShare } from './hydrogen';
import { SUN_POLES, sunNow } from './sun-spots';
import { sunLike, sunSpots, sunStar } from './sun';
import { SOURCE, type SunNow } from '../../makers/field/sun-rows';
import { LAYER_TEXELS, type TableRoom } from '../../engine/body/tables';
import { covered, eruptionsAt, fewer, frontRows, LINE_LAYERS, lineJobs, ropeThreads, WHITE_LAYERS, type LineAsk, type LinesMade } from './white-corona';
import { showsHot, showsLine, familyLight, COLUMN } from './coronal-lines';
import { keptFlare, threadAsks } from './active-regions';
export const CoronaRows = new Table('CORONA', { x: ['x', 'y', 'z', 'ball'], y: ['x', 'y', 'z'], z: ['x', 'y', 'z'], own: ['mm', 'seed', 't', 'sort'], more: ['super', 'heat', 'poles', 'unit'], line: 5, white: ['from', 'to', 'fronts'], front: 6, pole: SUN_POLES } as const);
export const threadJobs: JobSource & { jobs: { loops: { estimateMs: number; run(r: ThreadAsk): ThreadsMade } } } = { id: 'star-threads', jobs: { loops: { estimateMs: 9000, run: makeThreads } } };
/** Loops of a star go by the poles it has in this quarter of an hour. */
const LAID = steps(900);
export const coronaPart: TracePart = { id: 'corona', shares: [noiseWgsl], module: coronaWgsl, tables: 1 + WHITE_LAYERS, at: {
  surface: 'if (b.star > 0.5 && co_sort() == 3.0 && co_here(b)) { let g = co_white(b, d, m, sin_t, cos_t, id.xy); if (g.w >= 0.0) { light += through * g.xyz; through *= 1.0 - g.w; if (co_row(10u).y > 0.0 || sin_t * b.dist > b.radius) { continue; } } } else if (b.star > 0.5 && co_sort() == 1.0 && co_here(b)) { let g = co_look(b, d, m, sin_t, cos_t, pixel, id.xy); light += through * g.xyz; if (g.w > 0.5) { if (dist == 0.0) { dist = b.dist - b.radius; } through = vec3f(0.0); } continue; }',
  // Jets and fibrils: x their depth, y that times their light over the disc's middle; rows 5: the bands that show the line, times that light.
  end: 'if (co_sort() == 2.0) { let t = co_threads(id.xy); let kept = exp(-t.x); let shown = co_row(6u).rgb; light = light * mix(vec3f(1.0), vec3f(kept), shown) + co_row(5u).rgb * (t.y / max(t.x, 1e-6) * (1.0 - kept)); }',
} };
interface Drawn { buffer: GPUBuffer; pieces: number; points: number; hot: boolean }
export class CoronaLayer implements PartLayer {
  readonly part = coronaPart; readonly brief = true as const; waits = false; jobs: (() => Jobs) | null = null; /** Cool threads are in the picture: the surface keeps only what lies under them. */ combed = false;
  private readonly made = new Map<string, Drawn>(); private stop?: () => void; private cool?: { key: string; drawn: Drawn[] }; private rope?: { key: string; drawn: Drawn[] }; private lines = '';
  private draw?: GPURenderPipeline; private keep?: GPUComputePipeline; private asked = false; private light!: GPUTexture; private kept!: GPUTexture; private now: { drawn: Drawn[]; rows: Float32Array<ArrayBuffer> } | null = null; private laid?: { key: string; now: SunNow }; private readonly none = new Float32Array(4 * LAYER_TEXELS).fill(-1, 3, 4);
  constructor(private readonly device: GPUDevice, private readonly ready: () => void) { this.size(1, 1); }
  /** Only where a band shows it: set by the pass from the picture's bands. */
  static wanted(scene: BodyScene, bands?: Bands, hidden = false) { return !!bands && scene.spheres.some(sunLikeOrFast) && (showsHot(bands) || showsLine(bands) || hidden || scene.spheres.some(s => s.star?.mask)); }
  /** Is a star with a corona wholly behind another ball? */
  static hidden(f: BodyFrame): boolean { return covered(f, sunLikeOrFast); }
  wanted(scene: BodyScene) { return scene.spheres.some(sunLikeOrFast); }
  entries(): GPUBindGroupEntry[] { return [{ binding: 21, resource: this.kept.createView() }]; }
  private size(w: number, h: number): boolean {
    if (this.kept?.width === w && this.kept.height === h) return false; retire(this.device, this.light, this.kept); const make = (label: string, format: GPUTextureFormat, usage: number) => this.device.createTexture({ label, format, size: [w, h], usage: usage | GPUTextureUsage.TEXTURE_BINDING });
    this.light = make('star threads drawn', 'rgba16float', GPUTextureUsage.RENDER_ATTACHMENT); this.kept = make('star threads', 'rgba32uint', GPUTextureUsage.STORAGE_BINDING); return true;
  }
  private failure?: string;
  get count() { return Number(!!this.now); }
  get threads() { return this.now?.drawn.reduce((n, d) => n + d.pieces / (d.points - 1), 0) ?? 0; }
  get holding() { return !this.failure && this.waits && !this.now?.drawn.length; }
  private ask(system: string): void {
    if (this.failure && this.failure !== system) { this.asked = false; this.failure = undefined; }
    if (this.asked) return; this.asked = true; const d = this.device, module = d.createShaderModule({ label: 'star threads', code: `${curvesWgsl}\n${threadsWgsl}` }), add: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one' };
    void Promise.all([renderPipeline(d, 'star threads', { label: 'star threads', layout: 'auto', vertex: { module, entryPoint: 'thread_corner' }, fragment: { module, entryPoint: 'thread_pixel', targets: [{ format: 'rgba16float', blend: { color: add, alpha: add } }] }, primitive: { topology: 'triangle-strip' } }),
      computePipeline(d, 'star threads kept', { label: 'star threads kept', layout: 'auto', compute: { module: d.createShaderModule({ label: 'star threads kept', code: keepWgsl }), entryPoint: 'keep' } })]).then(([a, b]) => { this.draw = a; this.keep = b; this.ready(); }, (e: unknown) => {
        this.failure = system;
        console.error('The threads over a star cannot be drawn.', e);
        this.ready();
      });
  }
  private upload(data: Float32Array, points: number, hot: boolean): Drawn { const n = Math.floor(data.length / NUMBERS / points), size = Math.max(32, n * points * 4 * NUMBERS), buffer = this.device.createBuffer({ label: 'star thread points', size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); if (n) this.device.queue.writeBuffer(buffer, 0, data as Float32Array<ArrayBuffer>, 0, n * points * NUMBERS); return { buffer, pieces: n * (points - 1), points, hot }; }
  write(f: BodyFrame, bands: Bands, scene: BodyScene, _from?: unknown, _air?: unknown, room?: TableRoom): boolean {
    if (!room) throw new Error('A corona needs its place among the tables'); const fresh = this.size(f.width, f.height); this.now = null; this.waits = false; this.combed = false; this.ask(scene.frame.id);
    const wide = f.order.map((s, row) => ({ s, row, a: s.radiusM / Math.hypot(...f.eyeKm[row]!) })).filter(x => sunLikeOrFast(x.s)).sort((x, y) => y.a - x.a || (x.s.id < y.s.id ? -1 : 1))[0], hot = showsHot(bands), white = !hot && !!wide && (!!wide.s.star!.mask || CoronaLayer.hidden(f)), line = !hot && !white && showsLine(bands) && !!wide && sunLike(wide.s), jobs = this.jobs?.();
    if (!wide || !jobs || !hot && !line && !white || wide.a * f.focal < 6) { room.put(0, this.none); return fresh; }
    const { s, row } = wide, quarter = window(scene.time, LAID).number, key = JSON.stringify([sunStar(s), String(quarter)]); if (this.laid?.key !== key) this.laid = { key, now: sunNow(s, scene.time) };
    const now = this.laid.now, R = s.radiusM / 1e3, axes = [0, 1, 2].map(i => f.view(s.star!.axes.slice(3 * i, 3 * i + 3))), at = f.eyeKm[row]!, own = (v: readonly number[]) => axes.map(a => a[0] * v[0]! + a[1] * v[1]! + a[2] * v[2]!) as V3, eye = own(at.map(x => -x / R)), hours = seconds(quarter * LAID) / 3600 % 131072, xyz = (v: V3) => ({ x: v[0], y: v[1], z: v[2] }), families = familyLight(bands), near = wide.a * f.focal > 2500;
    let drawn: Drawn[] = [], sort = 0, thrown: ReturnType<typeof eruptionsAt> = [];
    if (white) {
      const ask: LineAsk = { m: now.m, rss: SOURCE, poles: fewer(now.poles) }, name = `${lineJobs.id}|follow|${JSON.stringify(ask)}`; this.stop ??= jobs.onDone(this.ready); if (room.fresh) this.lines = '';
      for (const d of jobs.take<LinesMade>(lineJobs, 1e8)) if (d.key === name) { room.put(1, d.made.lines); room.put(1 + LINE_LAYERS, d.made.belt); this.lines = name; }
      if (this.lines !== name) { jobs.ask(lineJobs, 'follow', ask, 40); this.waits = !jobs.hopeless(name); } jobs.begin(lineJobs);
      // The lines of the quarter before stay until those of this one are there.
      if (!this.lines) { room.put(0, this.none); return fresh; }
      thrown = s.star!.thrown ? [s.star!.thrown] : eruptionsAt(s.star!.seed, now.pairs.filter(p => p.area > 0), now.laws.mm, scene.time);
      const k3 = JSON.stringify([thrown.map(e => [e.seed, Math.round(20 * e.nose)]), eye.map(x => Math.round(20 * x / Math.hypot(...eye)))]);
      if (this.rope?.key !== k3) { for (const d of this.rope?.drawn ?? []) retire(this.device, d.buffer); this.rope = { key: k3, drawn: thrown.map(e => this.upload(ropeThreads(e, eye), POINTS, false)) }; }
      drawn = this.rope.drawn; sort = 3;
    } else if (hot) {
      const burning = flaresAt(s.star!, s.temperatureK, sunSpots(s, scene.time), scene.time)[0], lit = s.star!.flare === undefined ? undefined : keptFlare(s, now, scene.time), asks = threadAsks(s, now, hours, eye, near, lit ?? (burning && { at: burning.at, age: .5, size: burning.size, strength: burning.share }));
      this.stop ??= jobs.onDone(this.ready); for (const d of jobs.take<ThreadsMade>(threadJobs, 4e7)) this.made.set(d.key, this.upload(d.made.points, POINTS, true));
      const keys = asks.map((a, i) => { const k = `${threadJobs.id}|loops|${JSON.stringify(a)}`; return this.made.has(k) ? k : jobs.ask(threadJobs, 'loops', a, 30 - i); }); jobs.begin(threadJobs); this.waits = keys.some(k => !this.made.has(k) && !jobs.hopeless(k));
      // Those of the quarter before stay until all of this one are there.
      if (!this.waits) for (const [k, d] of this.made) if (!keys.includes(k)) { retire(this.device, d.buffer); this.made.delete(k); } drawn = [...this.made.values()]; sort = 1;
    } else {
      // Jets and fibrils belong to one eye: they are laid out for the strip and the ground it sees, and again when it has moved by a tenth of its height.
      const way = (v: V3) => own(v), D = Math.hypot(...eye), step = .1 * Math.max(D - 1, 1e-3), k2 = JSON.stringify([key, eye.map(x => Math.round(x / step)), Math.round(f.focal), f.width, f.height, way([0, 0, -1]).map(x => Math.round(20 * x))]);
      if (this.cool?.key !== k2) {
        for (const d of this.cool?.drawn ?? []) retire(this.device, d.buffer); const l = now.laws, spic = Math.min(Math.max(10 ** (4.44 - Math.log10(100 * s.star!.gravity)) * s.temperatureK / 5772, .05), 50), star = { mm: l.mm, spic, seed: s.star!.seed % 4096, super: l.super, hours }, chance = (n: number) => { const c = new Chance(s.star!.seed >>> 0, Number(BigInt.asUintN(31, quarter)) ^ n); let k = 0; return { u: () => c.u(1, k++ & 0xfffff, k >> 18), n: () => c.n(2, k++ & 0xfffff, k >> 18) }; };
        const cam = { eye, ahead: way([0, 0, -1]), right: way([1, 0, 0]), up: way([0, -1, 0]), half: Math.hypot(f.width, f.height) / 2 / f.focal, wide: f.width / 2 / f.focal, high: f.height / 2 / f.focal }, eight = (c: Curves) => { const n = c.data.length / 6, o = new Float32Array(8 * n); for (let i = 0; i < n; i++) o.set(c.data.subarray(6 * i, 6 * i + 6), 8 * i); return this.upload(o, c.points, false); };
        this.cool = { key: k2, drawn: [eight(fibrils({ ...star, net: l.qnet, field: { m: now.m, rss: SOURCE, poles: now.poles } }, cam, chance(1), .38, 16, 60000)), eight(spicules(star, cam, chance(2)))] };
      }
      drawn = this.cool.drawn; sort = 2; this.combed = !!this.draw;
    }
    if (!this.draw || !this.keep) { room.put(0, this.none); this.waits = !this.failure; return fresh; }
    const out = new Float32Array(4 * LAYER_TEXELS); CoronaRows.writeSome({ x: { ...xyz(axes[0]!), ball: row }, y: xyz(axes[1]!), z: xyz(axes[2]!), own: { mm: now.laws.mm, seed: s.star!.seed % 4096, t: hours, sort }, more: { super: now.laws.super, heat: 1, poles: Math.min(now.poles.length, SUN_POLES), unit: COLUMN } }, out);
    if (hot) families.forEach((v, i) => out.set(v, CoronaRows.float('line') + 4 * i));
    else if (white) {
      // Mean light of the disc: .8 of its middle's, as the Sun's darkening to the edge leaves it.
      out.set([0, 1, 2].map(c => .8 * this.middle(f, row, c)), CoronaRows.float('line')); const [from, to] = s.star!.mask ?? [0, 0]; out.set([from, to, thrown.length, 0, ...thrown.slice(0, 2).flatMap(frontRows)], CoronaRows.float('white'));
    }
    else { const share = [0, 1, 2].map(c => hydrogenShare(bands, c)); out.set(share.map((x, c) => x * this.middle(f, row, c)), CoronaRows.float('line')); out.set(share, CoronaRows.float('line') + 4); }
    now.poles.slice(0, SUN_POLES).forEach((p, i) => out.set([...p.at, p.q], CoronaRows.float('pole') + 4 * i)); room.put(0, out);
    const rows = new Float32Array(4 * ThreadRows.rows); ThreadRows.writeSome({ right: { ...xyz(own([1, 0, 0])), focal: f.focal }, up: { ...xyz(own([0, -1, 0])), points: 0 }, ahead: { ...xyz(own([0, 0, -1])), hot: Number(hot) }, eye: xyz(eye), size: { width: f.width, height: f.height, blur: .72 } }, rows); families.forEach((v, i) => rows.set(v, ThreadRows.float('line') + 4 * i)); this.now = { drawn, rows }; return fresh;
  }
  /** Light of the disc's middle beside the line, as sun.wgsl counts it. */
  private middle(f: BodyFrame, row: number, c: number): number { const o = row * f.balls.length / f.order.length; return f.balls[o + BallRows.float('glow') + c]! * (1 - f.balls[o + BallRows.float('albedo') + c]! / 3); }
  encode(enc: GPUCommandEncoder, between?: () => void): void {
    const n = this.now, d = this.device; if (!n || !this.draw || !this.keep) return; let first = true;
    for (const x of n.drawn) {
      if (!x.pieces && !first) continue; const rows = n.rows.slice(); rows[ThreadRows.float('up', 'points')] = x.points; const words = d.createBuffer({ label: 'star thread view', size: rows.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(words, 0, rows); retire(d, words);
      for (let at = 0; at < Math.max(x.pieces, 1); at += PIECES_A_PASS) {
        const p = enc.beginRenderPass({ label: 'star threads', colorAttachments: [{ view: this.light.createView(), loadOp: first ? 'clear' : 'load', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }); first = false;
        if (x.pieces) { p.setPipeline(this.draw); p.setBindGroup(0, d.createBindGroup({ layout: this.draw.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: words } }, { binding: 1, resource: { buffer: x.buffer } }] })); p.draw(4, Math.min(x.pieces - at, PIECES_A_PASS), 0, at); } p.end(); between?.();
      }
    }
    if (first) enc.beginRenderPass({ label: 'star threads', colorAttachments: [{ view: this.light.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }).end();
    const c = enc.beginComputePass({ label: 'star threads kept' }); c.setPipeline(this.keep); c.setBindGroup(0, d.createBindGroup({ layout: this.keep.getBindGroupLayout(0), entries: [{ binding: 0, resource: this.light.createView() }, { binding: 1, resource: this.kept.createView() }] })); c.dispatchWorkgroups(Math.ceil(this.kept.width / 8), Math.ceil(this.kept.height / 8)); c.end(); between?.();
  }
  destroy(): void { this.stop?.(); for (const d of [...this.made.values(), ...this.cool?.drawn ?? [], ...this.rope?.drawn ?? []]) d.buffer.destroy(); for (const x of [this.light, this.kept]) x.destroy(); }
}
/** Stars with a magnetic skin: those like the Sun, and red dwarfs. */
export const sunLikeOrFast = (s: Sphere) => !!s.star && s.star.gravity > 30 && s.temperatureK < 6900;
