import { attemptAsync, failed, type Result } from '../../../core/result';
import type { Picture } from '../capture/picture-data.dev';
import type { Move, Scene } from '../moves.dev';
import type { Drawn, Subject } from '../measured.gpu';

type Pixels = (canvas: HTMLCanvasElement) => Promise<Picture>;

const WGSL = /* wgsl */`
struct U { shift: f32, steps: f32, trail: f32, soft: f32, light: f32, w: f32, h: f32, pad: f32 }
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var<storage, read_write> now: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> old: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> steps_of: array<u32>;
fn wave(p: vec2f) -> f32 { return sin(p.x * .05 + 2 * sin(p.y * .031)) * sin(p.y * .043 + p.x * .011) + .5 * sin(p.x * .17 + p.y * .11) + .25 * sin(p.x * .43 - p.y * .37); }
@compute @workgroup_size(8, 8) fn march(@builtin(global_invocation_id) g: vec3u) {
  let size = vec2u(u32(u.w), u32(u.h)); if (any(g.xy >= size)) { return; }
  let i = g.y * size.x + g.x; let p = vec2f(g.xy) + vec2f(u.shift, 0); var s = 0.0; let n = u32(u.steps * (1 + f32(g.y) / u.h));
  for (var k = 0u; k < n; k++) { s += wave(p + vec2f(f32(k) * .37, f32(k) * .21) * 8 / f32(n)); }
  steps_of[i] = n; let v = u.light * (.45 + .2 * s / f32(n)); now[i] = vec4f(v, v * .9, v * .7, 1);
}
@compute @workgroup_size(8, 8) fn trail(@builtin(global_invocation_id) g: vec3u) {
  let size = vec2u(u32(u.w), u32(u.h)); if (any(g.xy >= size)) { return; } let i = g.y * size.x + g.x; let v = mix(now[i], old[i], u.trail); now[i] = v;
}
@compute @workgroup_size(8, 8) fn keep(@builtin(global_invocation_id) g: vec3u) { let size = vec2u(u32(u.w), u32(u.h)); if (any(g.xy >= size)) { return; } let i = g.y * size.x + g.x; old[i] = now[i]; }
@compute @workgroup_size(64) fn page(@builtin(global_invocation_id) g: vec3u) { var s = 0.0; for (var k = 0u; k < 4000u; k++) { s += sin(f32(k + g.x)); } if (s > 1e9) { old[0].x = s; } }
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4 - 1, f32(i >> 1u) * 4 - 1, 0, 1); }
@group(0) @binding(0) var<uniform> uf: U; @group(0) @binding(1) var<storage, read> shown: array<vec4f>;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { return shown[u32(p.y) * u32(uf.w) + u32(p.x)]; }`;

interface Settings { steps: number; trail: number; light: number; pages: boolean }
const DEFAULTS: Settings = { steps: 64, trail: 0, light: 1, pages: true };
type ToyFault = { kind: 'adapter' | 'device' | 'setup'; message: string; cause?: unknown };
export class Toy implements Subject {
  readonly name = 'stand-in'; private set: Settings = { ...DEFAULTS }; private off = new Set<string>(); private shift = 0; private light = 1; private n = 0; private first: number | null = null;
  private u!: GPUBuffer; private now!: GPUBuffer; private old!: GPUBuffer; private count!: GPUBuffer; private bind!: GPUBindGroup; private show!: GPUBindGroup;
  private constructor(private readonly pixels: Pixels, readonly canvas: HTMLCanvasElement, readonly device: GPUDevice, private readonly ctx: GPUCanvasContext, private readonly pipes: Record<string, GPUComputePipeline>, private readonly display: GPURenderPipeline, private readonly layout: GPUBindGroupLayout) { this.size(canvas.width, canvas.height); }
  static async open(canvas: HTMLCanvasElement, pixels: Pixels): Promise<Result<Toy, ToyFault>> {
    const found = await attemptAsync(() => navigator.gpu.requestAdapter(),
      cause => ({ kind: 'adapter', message: 'Could not request a graphics adapter', cause } as const));
    if (!found.ok) return found;
    const adapter = found.value;
    if (!adapter) return failed({ kind: 'adapter', message: 'No graphics adapter available' });
    const requested = await attemptAsync(() => adapter.requestDevice({ requiredFeatures: adapter.features.has('timestamp-query') ? ['timestamp-query'] : [] }),
      cause => ({ kind: 'device', message: 'Could not open the graphics device', cause } as const));
    if (!requested.ok) return requested;
    const device = requested.value;
    const result = await attemptAsync(() => Toy.prepare(canvas, pixels, device),
      cause => ({ kind: 'setup', message: 'Could not prepare the benchmark', cause } as const));
    if (!result.ok) device.destroy();
    return result;
  }
  private static async prepare(canvas: HTMLCanvasElement, pixels: Pixels, device: GPUDevice) {
    const ctx = canvas.getContext('webgpu')!, format = 'rgba8unorm';
    ctx.configure({ device, format, alphaMode: 'opaque' });
    const module = device.createShaderModule({ label: 'toy', code: WGSL }), layout = device.createBindGroupLayout({ entries: [0, 1, 2, 3].map(binding => ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type: binding ? 'storage' as const : 'uniform' as const } })) }), pl = device.createPipelineLayout({ bindGroupLayouts: [layout] });
    const names = { march: 'dust march', trail: 'look', keep: 'look', page: 'closure settle' }, pipes: Record<string, GPUComputePipeline> = {};
    for (const [entryPoint, label] of Object.entries(names)) pipes[entryPoint] = await device.createComputePipelineAsync({ label, layout: pl, compute: { module: device.createShaderModule({ label, code: WGSL }), entryPoint } });
    const display = device.createRenderPipeline({ label: 'display', layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module: device.createShaderModule({ label: 'display', code: WGSL }), entryPoint: 'fs', targets: [{ format }] } });
    return new Toy(pixels, canvas, device, ctx, pipes, display, layout);
  }
  size(width: number, height: number) {
    this.canvas.width = width; this.canvas.height = height; const d = this.device, make = (label: string, size: number) => d.createBuffer({ label, size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    for (const b of [this.now, this.old, this.count]) b?.destroy(); this.u ??= d.createBuffer({ label: 'look: uniforms', size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.now = make('dust march: now', 16 * width * height); this.old = make('closure pages', 16 * width * height); this.count = make('dust march: steps', 4 * width * height);
    this.bind = d.createBindGroup({ layout: this.layout, entries: [this.u, this.now, this.old, this.count].map((buffer, binding) => ({ binding, resource: { buffer } })) });
    this.show = d.createBindGroup({ layout: this.display.getBindGroupLayout(0), entries: [this.u, this.now].map((buffer, binding) => ({ binding, resource: { buffer } })) });
  }
  drawnSize() { return { width: this.canvas.width, height: this.canvas.height }; }
  loading(): string[] { return []; }
  async load(scene: Scene) { this.n = 0; this.light = 1; return scene.waits ?? null; }
  pose(move: Move, i: number) { this.shift = move === 'slow' ? i : move === 'fast' ? 5 * i : move === 'travel' ? 2 * i : move === 'cut' && i >= 0 ? 700 : 0; if (move === 'edit') this.light = i >= 0 && i < 45 ? 1.2 : 1; }
  private frame(steps: number, trail: number): Drawn {
    const d = this.device, { width: w, height: h } = this.canvas; d.queue.writeBuffer(this.u, 0, Float32Array.of(this.shift, steps, this.n ? trail : 0, 0, this.set.light * this.light, w, h, 0));
    const e = d.createCommandEncoder(), run = (label: string, entries: string[], x = Math.ceil(w / 8), y = Math.ceil(h / 8)) => { const p = e.beginComputePass({ label }); p.setBindGroup(0, this.bind); for (const n of entries) { p.setPipeline(this.pipes[n]!); p.dispatchWorkgroups(x, y); } p.end(); };
    if (!this.off.has('march')) run('dust-volume', ['march']); if (this.set.pages && this.n % 10 === 9 && !this.off.has('pages')) run('', ['page'], 64, 1); run('look', ['trail', 'keep']);
    const p = e.beginRenderPass({ label: 'compose-display', colorAttachments: [{ view: this.ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }] }); p.setPipeline(this.display); p.setBindGroup(0, this.show); p.draw(3); p.end();
    d.queue.submit([e.finish()]); this.n++; this.first ??= performance.now(); return 'drawn';
  }
  draw() { return this.frame(this.set.steps, this.set.trail); }
  picture(): Promise<Picture> { return this.pixels(this.canvas); }
  async reference() { this.frame(512, 0); const p = await this.pixels(this.canvas); await this.device.queue.onSubmittedWorkDone(); return p; }
  async settle() { const t = performance.now(); this.frame(this.set.steps, 0); await this.device.queue.onSubmittedWorkDone(); return performance.now() - t; }
  switches() { return [{ name: 'march', what: 'The march' }, { name: 'pages', what: 'Page builds' }]; }
  turn(name: string, on: boolean) { if (on) this.off.delete(name); else this.off.add(name); }
  settings(patch: Record<string, unknown>) { this.set = { ...DEFAULTS, ...patch }; }
  async counters() { this.draw(); const v = await this.read(); return { rays: v.length, 'march steps': v.reduce((a, b) => a + b, 0) }; }
  private async read() { const d = this.device, size = this.count.size, b = d.createBuffer({ size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = d.createCommandEncoder(); e.copyBufferToBuffer(this.count, 0, b, 0, size); d.queue.submit([e.finish()]); await b.mapAsync(GPUMapMode.READ); const v = new Uint32Array(b.getMappedRange().slice(0)); b.destroy(); return v; }
  async heat() { this.draw(); return { width: this.canvas.width, height: this.canvas.height, unit: 'march steps', values: await this.read() }; }
  memory() { return null; }
  boot() { return { firstMs: this.first, settledMs: this.first }; }
  close() { this.device.destroy(); }
}
