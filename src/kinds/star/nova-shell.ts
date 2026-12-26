/** The shell of an old nova round the star that threw it off, from cloud/compact-look-4 (compact-look/web.py, `nova_shell`): the points of shell-points.ts, drawn as threads (threads.wgsl). Made once a shell, by the shared crew. */
import type { Jobs } from '../../engine/jobs';
import curvesWgsl from './shaders/curves.wgsl?raw';
import shellWgsl from './shaders/nova-shell.wgsl?raw';
import keepWgsl from './shaders/threads-keep.wgsl?raw';
import threadsWgsl from './shaders/threads.wgsl?raw';
import { steps, window, words, YEAR_S, type Moment } from '../../universe/clock';
import { draw } from '../../core/chain';
import { computePipeline, renderPipeline } from '../../engine/gpu/pipelines';
import { retire } from '../../engine/gpu/retired';
import type { Bands, BodyFrame } from '../../engine/body/frame';
import type { V3 } from '../../core/sunlight';
import { lineShare, NEBULA_RED, OXYGEN } from '../../engine/body/line-light';
import type { PartLayer, TracePart } from '../../engine/body/parts';
import type { BodyScene } from '../../engine/body/scene';
import { ALONG, shellJobs, SIX, type ShellMade } from './shell-points';
import { PIECES_A_PASS, ThreadRows } from './thread-rows';

/** Years since it was thrown off, m s-1, W in its lines, its seed and its axes as rows on the scene's. */
export interface ShellLook { years: number; speed: number; power: number; seed: number; axes: number[] }
export const shellRadius = (s: ShellLook) => s.years * YEAR_S * s.speed;
/** Light of its lines, W: as the shells of well watched novae a century old have [M, from memory: 1e31 to 1e33 erg/s], falling with the square of its age, as gas that thins cools. */
export const shellPower = (years: number) => 1e25 * Math.min(1, (100 / Math.max(years, 20)) ** 2);
/** The shell round a white dwarf fed so fast, kg/s: it throws one off each time 3e-5 suns have fallen on it; seen for 400 years [A]. */
export function novaShell(rate: number, seed: number, axes: number[], t: Moment): ShellLook | null {
  const every = 3e-5 * 1.98847e30 / rate; if (!(every < 1e6 * YEAR_S)) return null; const w = window(t, steps(every)), [n] = words(w.number), years = ((w.share - draw(seed, 'nova.at', n) + 1) % 1) * every / YEAR_S; if (years < 15 || years > 400) return null;
  return { years, speed: 6e5 * 5 ** draw(seed, 'nova.speed', n), power: shellPower(years), seed: n % 65536, axes };
}
export const shellPart: TracePart = { id: 'novashell', module: shellWgsl, at: { end: 'light += through * nv_light(id.xy);' } };
export class NovaShellLayer implements PartLayer {
  readonly part = shellPart; readonly brief = true as const; waits = false; jobs: (() => Jobs) | null = null;
  private drawn: { key: string; sets: { buffer: GPUBuffer; pieces: number; points: number }[] } | null = null; private stop?: () => void; private draw?: GPURenderPipeline; private keep?: GPUComputePipeline; private light!: GPUTexture; private kept!: GPUTexture; private rows: Float32Array<ArrayBuffer> | null = null; private unit = 0;
  constructor(private readonly device: GPUDevice, private readonly ready: () => void) {
    this.size(1, 1);
  }
  private pending = false;
  private failed?: string;
  get holding() { return this.failed === undefined && (this.pending || this.waits); }
  get count() { return Number(!!this.rows && !!this.draw && !!this.keep); }
  private ask(system: string) {
    if (this.draw || this.pending || this.failed === system) return;
    this.pending = true;
    this.failed = undefined;
    const d = this.device, module = d.createShaderModule({ label: 'shell threads', code: `${curvesWgsl}\n${threadsWgsl}` }), add: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one' };
    void Promise.all([renderPipeline(d, 'shell threads', { label: 'shell threads', layout: 'auto', vertex: { module, entryPoint: 'thread_corner' }, fragment: { module, entryPoint: 'thread_pixel', targets: [{ format: 'rgba16float', blend: { color: add, alpha: add } }] }, primitive: { topology: 'triangle-strip' } }),
      computePipeline(d, 'shell kept', { label: 'shell kept', layout: 'auto', compute: { module: d.createShaderModule({ label: 'shell kept', code: keepWgsl }), entryPoint: 'keep' } })]).then(([a, b]) => { this.draw = a; this.keep = b; }, (e: unknown) => {
        this.failed = system;
        console.error('The shell of a nova cannot be drawn.', e);
      }).finally(() => { this.pending = false; this.ready(); });
  }
  static wanted(scene: BodyScene) { return scene.spheres.some(s => s.shell); }
  wanted(scene: BodyScene) { return NovaShellLayer.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return [{ binding: 21, resource: this.kept.createView() }]; }
  private size(w: number, h: number): boolean {
    if (this.kept?.width === w && this.kept.height === h) return false; retire(this.device, this.light, this.kept); const make = (label: string, format: GPUTextureFormat, usage: number) => this.device.createTexture({ label, format, size: [w, h], usage: usage | GPUTextureUsage.TEXTURE_BINDING });
    this.light = make('shell drawn', 'rgba16float', GPUTextureUsage.RENDER_ATTACHMENT); this.kept = make('shell', 'rgba32uint', GPUTextureUsage.STORAGE_BINDING); return true;
  }
  private set(data: Float32Array<ArrayBuffer>, points: number) { const n = data.length / SIX, buffer = this.device.createBuffer({ label: 'shell points', size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); this.device.queue.writeBuffer(buffer, 0, data); return { buffer, points, pieces: n / points * (points - 1) }; }
  write(f: BodyFrame, bands: Bands, scene: BodyScene): boolean {
    this.ask(scene.frame.id);
    const fresh = this.size(f.width, f.height), row = f.order.findIndex(s => s.shell), s = f.order[row]?.shell, jobs = this.jobs?.(); this.rows = null; this.waits = false; if (!s || !jobs) return fresh;
    const ask = { seed: s.seed, density: 1 }, key = `${shellJobs.id}|points|${JSON.stringify(ask)}`; this.stop ??= jobs.onDone(this.ready);
    for (const d of jobs.take<ShellMade>(shellJobs, 2e8)) if (d.key === key) { for (const x of this.drawn?.sets ?? []) retire(this.device, x.buffer); this.drawn = { key, sets: [this.set(d.made.threads, ALONG), this.set(d.made.dots, 2)] }; }
    if (this.drawn?.key !== key) { jobs.ask(shellJobs, 'points', ask, 35); this.waits = !jobs.hopeless(key); } jobs.begin(shellJobs); if (this.drawn?.key !== key) return fresh;
    const R = shellRadius(s), axes = [0, 1, 2].map(i => f.view(s.axes.slice(3 * i, 3 * i + 3))), own = (v: readonly number[]) => axes.map(a => a[0] * v[0]! + a[1] * v[1]! + a[2] * v[2]!) as V3, xyz = (v: V3) => ({ x: v[0], y: v[1], z: v[2] }), eye = own(f.eyeKm[row]!.map(x => -x * 1e3 / R));
    // Its light over all directions, spread over a disc of its radius: W m-2 sr-1 for a column of 1, then a hertz of a filter 14 % wide, nMgy.
    const column = s.power / (4 * Math.PI * R * R) / (299792458 / .6563e-6 * .14) / 3.631e-32, red = lineShare(bands, NEBULA_RED), green = lineShare(bands, OXYGEN); this.unit = Math.max(1, Math.round(Math.log2(column)));
    const k = column / 2 ** this.unit, rows = new Float32Array(4 * ThreadRows.rows); ThreadRows.writeSome({ right: { ...xyz(own([1, 0, 0])), focal: f.focal }, up: { ...xyz(own([0, -1, 0])), points: 0 }, ahead: { ...xyz(own([0, 0, -1])), hot: 3 }, eye: xyz(eye), size: { width: f.width, height: f.height, blur: .72 } }, rows);
    rows.set([...red.map(x => x * k), 0, ...green.map(x => x * k), 0], ThreadRows.float('line')); this.rows = rows; return fresh;
  }
  encode(enc: GPUCommandEncoder, between?: () => void): void {
    const d = this.device; if (!this.draw || !this.keep) return; const on = !!this.rows && !!this.drawn; let first = true;
    for (const x of on ? this.drawn!.sets : [null]) {
      for (let at = 0; at < (x?.pieces ?? 1); at += PIECES_A_PASS) {
        const p = enc.beginRenderPass({ label: 'shell threads', colorAttachments: [{ view: this.light.createView(), loadOp: first ? 'clear' : 'load', storeOp: 'store', clearValue: [0, 0, 0, on ? this.unit : 0] }] }); first = false;
        if (x) { const rows = this.rows!.slice(); rows[ThreadRows.float('up', 'points')] = x.points; const words = d.createBuffer({ label: 'shell view', size: rows.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(words, 0, rows); retire(d, words);
          p.setPipeline(this.draw); p.setBindGroup(0, d.createBindGroup({ layout: this.draw.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: words } }, { binding: 1, resource: { buffer: x.buffer } }] })); p.draw(4, Math.min(x.pieces - at, PIECES_A_PASS), 0, at); } p.end(); between?.();
      }
    }
    const c = enc.beginComputePass({ label: 'shell kept' }); c.setPipeline(this.keep); c.setBindGroup(0, d.createBindGroup({ layout: this.keep.getBindGroupLayout(0), entries: [{ binding: 0, resource: this.light.createView() }, { binding: 1, resource: this.kept.createView() }] })); c.dispatchWorkgroups(Math.ceil(this.kept.width / 8), Math.ceil(this.kept.height / 8)); c.end(); between?.();
  }
  destroy(): void { this.stop?.(); for (const x of this.drawn?.sets ?? []) x.buffer.destroy(); for (const x of [this.light, this.kept]) x.destroy(); }
}
