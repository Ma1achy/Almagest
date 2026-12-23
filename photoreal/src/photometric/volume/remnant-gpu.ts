/**
 * Remnants, pulsar nebulae and wind bubbles in the live march: their prims and table rows, and the GPU build of their
 * maps (remnant-build.wgsl) into one atlas. Same scheme as hii-gpu.ts: big on screen gets a map, the biggest the finest.
 */
import { haPerMillionLsunR, nebulaGroupRatio, NEBULA_LOG_AGE } from '../spectra';
import type { GalaxyStructureContext } from '../subsystems/galaxy-field';
import { VT_SHELL_BUILD_WGSL } from './fill';
import { VT_SHELL_ROWS, VtPrimKind } from './layout';
import type { VtPrimSource } from './prims';
import { aroundRows, paces } from '../physics/nebular/surroundings';
import { ShellKind, SHELLS_MAX, type Shell } from './remnants';

type V3 = [number, number, number];
export const SHELL_ATLAS = { width: 2048, height: 1456 };
export const SHELL_SIZES = [{ n: 512, count: 2, px: 160 }, { n: 256, count: 10, px: 50 }, { n: 128, count: 30, px: 3 }] as const;
/** Steps the front is carried in (remnant-build.wgsl), over a factor 4 in radius. */
export const shellSteps = (n: number) => n >= 256 ? 72 : 40;
/** The front's own grid: coarser than the map, which adds the wrinkles. */
export const shellFront = (n: number) => n >= 256 ? 128 : 64;
/** Map texels built in one frame: one map of 512, four of 256 or sixteen of 128. */
const BUILD_TEXELS = 512 * 512;
const JOB_BYTES = 256, JOB_USED = 256;

interface Placed { s: Shell; system: number; pc: number; slot: Slot | null }
interface Slot { x: number; y: number; n: number; shell: Placed | null }
export interface ShellScene { shells: Placed[]; prims: VtPrimSource[]; rows: Float32Array; firstRow: number }

/** [O III] 4959 comes with 5007 at 1/2.98; both, with everything else in the high-ion colour row, per H-alpha there. */
export const O3_DOUBLET = 1 + 1 / 2.98;

const phase = (key: number): V3 => [0.6180339, 0.7548777, 0.5698403].map(x => 97 * ((key * x) % 1)) as V3;

export function shellRows(s: Shell): Float32Array {
  const ha = haPerMillionLsunR(NEBULA_LOG_AGE, 0), { high, nitrogen, sulphur } = nebulaGroupRatio(), red = nitrogen + sulphur;
  return Float32Array.of(s.radiusPc, 0.4 * s.radiusPc, 1.8 * s.radiusPc, 0, 0, 0, 0, s.slope,
    s.ha / ha, s.o3 * O3_DOUBLET / (high * ha), s.synchrotron, s.low / (red * ha), ...s.field, s.along, ...phase(s.key).map(x => x % 1), s.radiusPc);
}

/** Prims and rows of every galaxy's shells (system-local coordinates are the galaxy's own). */
export function shellScene(galaxies: readonly GalaxyStructureContext[], firstRow: number): ShellScene {
  const shells: Placed[] = [];
  galaxies.forEach((ctx, system) => {
    if (ctx.gas) for (const s of ctx.remnants?.shells ?? []) if (shells.length < 2 * SHELLS_MAX) shells.push({ s, system, pc: 1000 * ctx.gas.kpcPerUnit, slot: null });
  });
  const rows = new Float32Array(4 * VT_SHELL_ROWS * shells.length);
  const prims = shells.map(({ s, system, pc }, i): VtPrimSource => {
    rows.set(shellRows(s), 4 * VT_SHELL_ROWS * i);
    // Room for the Gaussian it is from afar: 5 of its sigmas.
    const e = 5 / Math.sqrt(3) * s.radiusPc / pc;
    return { kind: VtPrimKind.SHELL, centre: s.centre, params: [firstRow + VT_SHELL_ROWS * i, pc, e, system],
      lo: s.centre.map(x => x - e) as V3, hi: s.centre.map(x => x + e) as V3 };
  });
  return { shells, prims, rows, firstRow };
}

const ENTRIES = ['rb_mean', 'rb_init', 'rb_push', 'rb_grow', 'rb_ease', 'rb_sum_depth', 'rb_cut', 'rb_light', 'rb_sum_light', 'rb_total', 'rb_norm', 'rb_mip', 'rb_store'] as const;
type Entry = (typeof ENTRIES)[number];
export const shellWorkFloats = (n: number) => Math.ceil(6 * shellFront(n) ** 2 + 8 * n + 16 / 3 * n * n) + 64;

/** One build's passes in order: entry, workgroups x and y, uniform block. Blocks: one per step, then one per map level. */
export function shellPasses(kind: number, n: number): { entry: Entry; x: number; y: number; block: number }[] {
  const g = n / 8, f = shellFront(n) / 8, steps = shellSteps(n), levels = Math.log2(n / 8) + 1, rows = Math.ceil(n / 16), out: ReturnType<typeof shellPasses> = [];
  const add = (entry: Entry, x: number, y: number, block = 0) => out.push({ entry, x, y, block });
  // Threads and ejecta are not fronts in the gas: they start from the plain sphere.
  add('rb_mean', 1, 1); add('rb_init', f, f);
  if (kind !== ShellKind.EJECTA && kind !== ShellKind.THREADS && kind !== ShellKind.BOW) for (let s = 0; s < steps; s++) {
    add('rb_push', f, f, s); add('rb_grow', f, f, s); add('rb_ease', f, f, s);
  }
  add('rb_sum_depth', rows, 1); add('rb_cut', 1, 1); add('rb_light', g, g); add('rb_sum_light', rows, 1); add('rb_total', 1, 1); add('rb_norm', g, g);
  for (let l = 1; l < levels; l++) add('rb_mip', Math.ceil((n >> l) / 8), Math.ceil((n >> l) / 8), steps + l);
  for (let l = 0; l < levels; l++) { const w = Math.ceil(((n >> l) + 2) / 8); add('rb_store', w, w, steps + l); }
  return out;
}

/** The uniform blocks of one build: one per step, then one per map level. */
export function shellJob(s: Shell, pc: number, system: number, n: number) {
  const width = Math.ceil((n + n / 2 + 4) / 32) * 32, steps = shellSteps(n), blocks = steps + Math.log2(n / 8) + 1;
  const front = s.kind === ShellKind.EJECTA || s.kind === ShellKind.THREADS || s.kind === ShellKind.BOW ? null : paces(s.around, s.radiusPc, steps, s.stretch, s.axis);
  // Speeds on the map are over the plain gas's; the law's is the mean over all directions.
  const speed = front ? s.speed / (front.v.reduce((a, x) => a + x, 0) / front.v.length) : s.speed;
  const block = new ArrayBuffer(JOB_BYTES * blocks), F = new Float32Array(block), U = new Uint32Array(block);
  for (let b = 0; b < blocks; b++) {
    const o = b * JOB_BYTES / 4;
    F.set([...s.centre, pc, ...s.axis, s.stretch, ...s.field, s.along, ...phase(s.key), s.slope, s.radiusPc, s.soft, s.kind === ShellKind.OLD ? s.nitrogen : s.cover, speed], o);
    U.set([s.kind, n, system, Math.min(b, steps), Math.max(0, b - steps), width, steps, shellFront(n)], o + 20);
    F.set(aroundRows(s.around, s.n, front?.paces[b] ?? 0), o + 28);
  }
  return block;
}

export class VtShells {
  readonly atlas: GPUTexture;
  readonly ready: Promise<void>;
  private readonly slots: Slot[] = [];
  private readonly layout: GPUBindGroupLayout;
  private pipes!: Record<Entry, GPUComputePipeline>;
  private work: GPUBuffer | null = null; private cells!: GPUBuffer; private state!: GPUBuffer; private jobs!: GPUBuffer;
  private bind!: GPUBindGroup;
  private scene: ShellScene | null = null;
  /** Maps built for the current scene. */
  built = 0;
  /** Maps still to be built from here. */
  waiting = 0;

  constructor(private device: GPUDevice, group: GPUBindGroupLayout) {
    this.atlas = device.createTexture({ label: 'shell maps', size: [SHELL_ATLAS.width, SHELL_ATLAS.height], format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    let y = 0;
    for (const { n, count } of SHELL_SIZES) {
      const w = n + n / 2 + 4, h = n + 8, across = Math.floor(SHELL_ATLAS.width / w);
      for (let i = 0; i < count; i++) this.slots.push({ x: w * (i % across), y: y + h * Math.floor(i / across), n, shell: null });
      y += h * Math.ceil(count / across);
    }
    if (y > SHELL_ATLAS.height) throw new RangeError(`shell atlas needs ${y} rows`);
    const C = GPUShaderStage.COMPUTE;
    this.layout = device.createBindGroupLayout({ label: 'shell build', entries: [
      { binding: 0, visibility: C, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: JOB_USED } },
      ...[1, 2, 3].map(binding => ({ binding, visibility: C, buffer: { type: 'storage' as const } }))] });
    const module = device.createShaderModule({ code: VT_SHELL_BUILD_WGSL, label: 'remnant-build' });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [this.layout, group] });
    this.ready = Promise.all(ENTRIES.map(entryPoint => device.createComputePipelineAsync({ layout, compute: { module, entryPoint } })))
      .then(p => { this.pipes = Object.fromEntries(ENTRIES.map((e, i) => [e, p[i]!])) as typeof this.pipes; });
  }

  setScene(scene: ShellScene | null) {
    this.scene = scene; this.built = 0; this.waiting = 0;
    for (const s of this.slots) s.shell = null;
    for (const p of scene?.shells ?? []) p.slot = null;
  }

  private allocate() {
    if (this.work) return;
    const S = GPUBufferUsage.STORAGE, d = this.device, n = SHELL_SIZES[0].n;
    this.work = d.createBuffer({ label: 'shell work', size: 4 * shellWorkFloats(n), usage: S });
    this.cells = d.createBuffer({ label: 'shell cells', size: 8 * 800 * (n + 8), usage: S | GPUBufferUsage.COPY_SRC });
    this.state = d.createBuffer({ label: 'shell state', size: 48, usage: S | GPUBufferUsage.COPY_SRC });
    this.jobs = d.createBuffer({ label: 'shell jobs', size: JOB_BYTES * 88 * this.slots.length, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.bind = d.createBindGroup({ layout: this.layout, entries: [
      { binding: 0, resource: { buffer: this.jobs, size: JOB_USED } }, { binding: 1, resource: { buffer: this.work } },
      { binding: 2, resource: { buffer: this.cells } }, { binding: 3, resource: { buffer: this.state } }] });
  }

  /** Give maps to the shells that need one from here and build the missing ones. Returns the maps built. */
  encode(enc: GPUCommandEncoder, group: GPUBindGroup, tables: GPUBuffer, eyes: V3[], pix: number): number {
    const sc = this.scene;
    if (!sc?.shells.length) return 0;
    const seen = sc.shells.map((p, i) => {
      const e = eyes[p.system]!, c = p.s.centre;
      return { p, i, px: p.s.radiusPc / p.pc / Math.max(pix * Math.hypot(c[0] - e[0], c[1] - e[1], c[2] - e[2]), 1e-12) };
    }).filter(s => s.px > SHELL_SIZES[2].px).sort((a, b) => b.px - a.px);
    const room = new Map<number, number>(SHELL_SIZES.map(s => [s.n, s.count])), want = new Map<Placed, number>(), index = new Map<Placed, number>();
    for (const { p, i, px } of seen) for (const s of SHELL_SIZES) {
      // A held map stays until its shell is well below the size's threshold: no rebuilding back and forth.
      if (px < s.px * (p.slot?.n === s.n ? 0.7 : 1) || !room.get(s.n)) continue;
      room.set(s.n, room.get(s.n)! - 1); want.set(p, s.n); index.set(p, i); break;
    }
    const Q = this.device.queue, rowAt = (i: number) => 16 * (sc.firstRow + VT_SHELL_ROWS * i), lost: Placed[] = [], jobs: Placed[] = [];
    for (const s of this.slots) if (s.shell && want.get(s.shell) !== s.n) { lost.push(s.shell); s.shell.slot = null; s.shell = null; }
    let texels = 0;
    this.waiting = 0;
    for (const [p, n] of want) if (!p.slot) {
      // The biggest first; what does not fit in this frame stays a Gaussian of the same light until the next.
      if (texels >= BUILD_TEXELS) { this.waiting++; continue; }
      texels += n * n;
      const s = this.slots.find(x => x.n === n && !x.shell)!;
      s.shell = p; p.slot = s; jobs.push(p);
    }
    for (const p of lost) if (!p.slot) Q.writeBuffer(tables, rowAt(sc.shells.indexOf(p)) + 16, Float32Array.of(0, 0, 0, p.s.slope));
    if (!jobs.length) return 0;
    this.allocate();
    jobs.forEach((p, i) => this.build(enc, group, tables, p, i, rowAt(index.get(p)!)));
    this.built += jobs.length;
    return jobs.length;
  }

  private build(enc: GPUCommandEncoder, group: GPUBindGroup, tables: GPUBuffer, p: Placed, job: number, row: number) {
    const { s, pc } = p, slot = p.slot!, n = slot.n, Q = this.device.queue, width = Math.ceil((n + n / 2 + 4) / 32) * 32;
    const base = job * JOB_BYTES * 88;
    const block = shellJob(s, pc, p.system, n);
    Q.writeBuffer(this.jobs, base, block);
    Q.writeBuffer(tables, row + 16, Float32Array.of(slot.x, slot.y, n, s.kind === ShellKind.THREADS || s.kind === ShellKind.EJECTA ? 0 : s.slope));
    const pass = enc.beginComputePass({ label: 'shell map' });
    pass.setBindGroup(1, group);
    for (const { entry, x, y, block: b } of shellPasses(s.kind, n)) {
      pass.setPipeline(this.pipes[entry]);
      pass.setBindGroup(0, this.bind, [base + b * JOB_BYTES]);
      pass.dispatchWorkgroups(x, y);
    }
    pass.end();
    enc.copyBufferToTexture({ buffer: this.cells, bytesPerRow: 8 * width }, { texture: this.atlas, origin: [slot.x, slot.y] }, [n + n / 2 + 4, n + 6]);
    enc.copyBufferToBuffer(this.state, 0, tables, row, 16);
  }

  destroy() { this.atlas.destroy(); for (const b of [this.work, this.cells, this.state, this.jobs]) b?.destroy(); }
}
