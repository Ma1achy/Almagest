/**
 * Remnants, pulsar nebulae and wind bubbles in the live march: their prims and table rows, and the GPU build of their
 * maps (kinds/remnant/build.wgsl) into two atlases, one of shapes and one of light: big on screen gets maps, the biggest the finest.
 */
import { computePipeline } from '../../engine/gpu/pipelines';
import { haPerMillionLsunR, nebulaGroupRatio, NEBULA_LOG_AGE } from '../../makers/galaxy/spectra';
import type { GalaxyStructureContext } from '../../makers/galaxy/subsystems/galaxy-field';
import { VT_SHELL_BUILD_WGSL } from '../../engine/volume/fill';
import { Table } from '../../engine/table';
import { ShellRows, VT_SHELL_ROWS, VtPrimKind } from '../../engine/volume/layout';
import { fineCentre, type VtPrimSource } from '../../engine/volume/prims';
import { aroundRows, paces } from '../../makers/galaxy/physics/nebular/surroundings';
import { ShellKind, SHELLS_MAX, type Shell } from './population';
import { Shelves } from '../../engine/volume/shelves';
import { retire } from '../../engine/gpu/retired';

type V3 = [number, number, number];
/** Maps held at once: directions per edge of the light's map, how many, and the radius in march pixels that asks for one. */
export const SHELL_SIZES = [{ n: 512, count: 2, px: 80 }, { n: 256, count: 8, px: 36 }, { n: 128, count: 26, px: 14 }, { n: 64, count: 96, px: 3 }] as const;
/** The shape at twice the detail, but for small shells: one plain read of it then does for four smooth ones. */
export const shapeSize = (n: number) => n >= 256 ? 2 * n : n;
/** Texels of one shell in each atlas: the levels of a map side by side, and for the light its strands beside them. */
export const shapeBox = (n: number) => [shapeSize(n) * 1.5 + 4, shapeSize(n) + 6] as const;
export const lightBox = (n: number) => [n * 2.5 + 6, n + 6] as const;
/** Width of the atlas of both, texels. */
export const SHELL_ATLAS_WIDTH = 3088;
/** Texels in a row of the copy buffers: whole 256 bytes (rb_shape_row, rb_light_row). */
export const shapeRow = (n: number) => Math.ceil(shapeBox(n)[0] / 32) * 32;
export const lightRow = (n: number) => Math.ceil(lightBox(n)[0] / 32) * 32;
/** Bytes of the copy buffer of one build. */
export const shellCellBytes = (n: number) => Math.max(8 * shapeRow(n) * shapeBox(n)[1], 8 * lightRow(n) * lightBox(n)[1]);
/** Steps the front is carried in (kinds/remnant/build.wgsl), over a factor 4 in radius. */
export const shellSteps = (n: number) => n >= 256 ? 72 : 40;
/** The front's own grid: coarser than the map, which adds the wrinkles. */
export const shellFront = (n: number) => n >= 256 ? 128 : 64;
/** Map texels built in one frame: one map of 512, four of 256 or sixteen smaller ones. */
const BUILD_TEXELS = 512 * 512, JOBS = 16;
/** Frames without a new map after which the working room is given back. */
const SPARE_FRAMES = 60;
/** RbJob (kinds/remnant/build.wgsl): the uniform of one step of a map. */
export const ShellJobRows = new Table('RB_JOB', {
  centre: ['x', 'y', 'z', 'pc'], axis: ['x', 'y', 'z', 'stretch'], field: ['x', 'y', 'z', 'along'], phase: ['x', 'y', 'z', 'slope'],
  size: ['radius', 'soft', 'cover', 'speed'], what: ['kind:u32', 'n:u32', 'system:u32', 'step:u32'], map: ['level:u32', 'shape:u32', 'steps:u32', 'front:u32'], around: 9,
} as const);
const JOB_BYTES = 16 * ShellJobRows.rows, JOB_USED = JOB_BYTES;

/** `at`: where it is shown. All but a studied one (engine/study/shells.ts) are shown where their gas is. */
interface Placed { s: Shell; at: V3; system: number; pc: number; slot: Slot | null }
/** Map `i` of size n. */
interface Slot { i: number; n: number; shell: Placed | null }
export interface ShellScene { shells: Placed[]; prims: VtPrimSource[]; rows: Float32Array; firstRow: number }

/** [O III] 4959 comes with 5007 at 1/2.98; both, with everything else in the high-ion colour row, per H-alpha there. */
export const O3_DOUBLET = 1 + 1 / 2.98;

/** Where the eye of a system looks (unit), and the angle from there to the frame's corners. */
export interface Look { eye: V3; ahead: V3; half: number }
/** What a shell of `r` at `c` counts for: its radius in pixels where the frame shows it, less and less beyond, so that nothing jumps as it comes in. */
export function shellPx(r: number, c: V3, { eye, ahead, half }: Look, pix: number) {
  const d = c.map((x, i) => x - eye[i]!) as V3, l = Math.hypot(...d), px = r / Math.max(pix * l, 1e-12);
  if (l <= r) return px;
  const off = Math.acos(Math.max(-1, Math.min(1, (d[0] * ahead[0] + d[1] * ahead[1] + d[2] * ahead[2]) / l))) - Math.asin(r / l) - half;
  const t = Math.max(0, Math.min(1, (off - 0.1) / 0.5));
  return px * (1 - t * t * (3 - 2 * t));
}
/** Which size of map each shell gets, the biggest first; `held`: the size it has. `least`: pixels of the largest one left without: shells fade into theirs from there on. */
export function shellMaps(px: readonly number[], held: (i: number) => number) {
  const small = SHELL_SIZES[SHELL_SIZES.length - 1]!.px, room = SHELL_SIZES.map(s => s.count as number), want = new Map<number, number>();
  let least: number = small;
  for (const i of px.map((_, i) => i).filter(i => px[i]! > small * 0.7).sort((a, b) => px[b]! - px[a]!)) {
    // A held map stays until its shell is well below the size's threshold: no rebuilding back and forth.
    const k = SHELL_SIZES.findIndex((s, k) => room[k]! > 0 && px[i]! >= s.px * (held(i) === s.n ? 0.7 : 1));
    if (k >= 0) { room[k]!--; want.set(i, SHELL_SIZES[k]!.n); } else if (px[i]! > small) { least = px[i]!; break; }
  }
  return { want, least };
}

const phase = (key: number): V3 => [0.6180339, 0.7548777, 0.5698403].map(x => 97 * ((key * x) % 1)) as V3;

export function shellRows(s: Shell): Float32Array {
  const ha = haPerMillionLsunR(NEBULA_LOG_AGE, 0), { high, nitrogen, sulphur } = nebulaGroupRatio();
  const [px, py, pz] = phase(s.key).map(x => x % 1), [x, y, z] = s.field;
  return ShellRows.write({ radii: { mean: s.radiusPc, least: 0.4 * s.radiusPc, most: 1.8 * s.radiusPc, behind: 0 }, maps: { shapeX: 0, shapeY: 0, lightX: 0, lightY: 0 }, size: sizeRow(s, 0),
    light: { hydrogen: s.ha / ha, o3: s.o3 * O3_DOUBLET / (high * ha), n2: s.n2 / (nitrogen * ha), s2: s.s2 / (sulphur * ha) },
    field: { x, y, z, along: s.along }, phase: { x: px!, y: py!, z: pz!, smooth: s.synchrotron } });
}
/** Row `size`: sizes of the maps in use (0: none), wrinkle slope, strands per radius (the build writes the map's own). */
export const sizeRow = (s: Shell, n: number) => ({ light: n, slope: s.kind === ShellKind.THREADS || s.kind === ShellKind.EJECTA ? 0 : s.slope, shape: n ? shapeSize(n) : 0, strands: 9 });

/** Prims and rows of every galaxy's shells (system-local coordinates are the galaxy's own). */
export function shellScene(galaxies: readonly GalaxyStructureContext[], firstRow: number, studied: readonly { shell: Shell; at: V3 }[] = []): ShellScene {
  const pc0 = 1000 * (galaxies[0]?.gas?.kpcPerUnit ?? 1), shells: Placed[] = studied.map(({ shell, at }) => ({ s: shell, at, system: 0, pc: pc0, slot: null }));
  galaxies.forEach((ctx, system) => {
    if (ctx.gas) for (const s of ctx.remnants?.shells ?? []) if (shells.length < 2 * SHELLS_MAX) shells.push({ s, at: s.centre, system, pc: 1000 * ctx.gas.kpcPerUnit, slot: null });
  });
  const rows = new Float32Array(4 * VT_SHELL_ROWS * shells.length);
  const prims = shells.map(({ s, at, system, pc }, i): VtPrimSource => {
    rows.set(shellRows(s), 4 * VT_SHELL_ROWS * i);
    // Room for the Gaussian it is from afar: 5 of its sigmas.
    const e = 5 / Math.sqrt(3) * s.radiusPc / pc;
    return { kind: VtPrimKind.SHELL, centre: at, rows: fineCentre(at), params: [firstRow + VT_SHELL_ROWS * i, pc, e, system],
      lo: at.map(x => x - e) as V3, hi: at.map(x => x + e) as V3 };
  });
  return { shells, prims, rows, firstRow };
}

const ENTRIES = ['rb_mean', 'rb_init', 'rb_push', 'rb_grow', 'rb_ease', 'rb_sum_depth', 'rb_calm', 'rb_calmed', 'rb_cut', 'rb_shape', 'rb_sum_shape', 'rb_mean_shape', 'rb_norm_shape', 'rb_mip_shape', 'rb_store_shape', 'rb_light', 'rb_tidy', 'rb_sum_light', 'rb_total', 'rb_norm', 'rb_mip', 'rb_store'] as const;
type Entry = (typeof ENTRIES)[number];
export const shellWorkFloats = (n: number) => { const N = shapeSize(n); return Math.ceil(6 * shellFront(n) ** 2 + 16 * N + 4 / 3 * N * N + 28 / 3 * n * n) + 64; };

/** What one map of size n ends with, copied out before the next: the shape's cells, then the light's. */
export interface ShellPass { entry: Entry; x: number; y: number; block: number }
/** One build's passes in order: entry, workgroups x and y, uniform block. Blocks: one per step, then one per map level. The two parts share the copy buffer. */
export function shellPasses(kind: number, n: number): { shape: ShellPass[]; light: ShellPass[] } {
  const N = shapeSize(n), g = n / 8, f = shellFront(n) / 8, steps = shellSteps(n), shape: ShellPass[] = [], light: ShellPass[] = [];
  const add = (to: ShellPass[], entry: Entry, x: number, y: number, block = 0) => to.push({ entry, x, y, block });
  add(shape, 'rb_mean', 1, 1); add(shape, 'rb_init', f, f);
  // Threads, ejecta and bows are not fronts in the gas.
  if (isFront(kind)) {
    for (let s = 0; s < steps; s++) { add(shape, 'rb_push', f, f, s); add(shape, 'rb_grow', f, f, s); add(shape, 'rb_ease', f, f, s); }
    for (let k = 0; k < 4; k++) { add(shape, 'rb_calm', f, f, k); add(shape, 'rb_calmed', f, f, k); }
  }
  add(shape, 'rb_sum_depth', Math.ceil(n / 16), 1); add(shape, 'rb_cut', 1, 1);
  add(shape, 'rb_shape', N / 8, N / 8); add(shape, 'rb_sum_shape', N / 16, 1); add(shape, 'rb_mean_shape', 1, 1); add(shape, 'rb_norm_shape', N / 8, N / 8);
  for (let l = 1; l <= Math.log2(N / 8); l++) add(shape, 'rb_mip_shape', Math.ceil((N >> l) / 8), Math.ceil((N >> l) / 8), steps + l);
  for (let l = 0; l <= Math.log2(N / 8); l++) { const w = Math.ceil(((N >> l) + 2) / 8); add(shape, 'rb_store_shape', w, w, steps + l); }
  add(light, 'rb_light', g, g); add(light, 'rb_tidy', g, g); add(light, 'rb_sum_light', n / 16, 1); add(light, 'rb_total', 1, 1); add(light, 'rb_norm', g, g);
  for (let l = 1; l <= Math.log2(n / 8); l++) add(light, 'rb_mip', Math.ceil((n >> l) / 8), Math.ceil((n >> l) / 8), steps + l);
  for (let l = 0; l <= Math.log2(n / 8); l++) { const w = Math.ceil(((n >> l) + 2) / 8); add(light, 'rb_store', w, w, steps + l); }
  return { shape, light };
}
const isFront = (kind: number) => kind !== ShellKind.EJECTA && kind !== ShellKind.THREADS && kind !== ShellKind.BOW;

const xyz = (v: readonly number[]) => ({ x: v[0]!, y: v[1]!, z: v[2]! });
/** The uniform blocks of one build: one per step, then one per map level. */
export function shellJob(s: Shell, pc: number, system: number, n: number) {
  const N = shapeSize(n), steps = shellSteps(n), blocks = steps + Math.log2(N / 8) + 1;
  const front = !isFront(s.kind) ? null : paces(s.around, s.radiusPc, steps, s.stretch, s.axis);
  // Speeds on the map are over the plain gas's; the law's is the mean over all directions.
  const speed = front ? s.speed / (front.v.reduce((a, x) => a + x, 0) / front.v.length) : s.speed;
  const block = new ArrayBuffer(JOB_BYTES * blocks), F = new Float32Array(block), [px, py, pz] = phase(s.key);
  for (let b = 0; b < blocks; b++) {
    const o = b * ShellJobRows.rows;
    ShellJobRows.writeSome({ centre: { ...xyz(s.centre), pc }, axis: { ...xyz(s.axis), stretch: s.stretch }, field: { ...xyz(s.field), along: s.along }, phase: { x: px!, y: py!, z: pz!, slope: s.slope },
      size: { radius: s.radiusPc, soft: s.soft, cover: s.kind === ShellKind.OLD ? s.nitrogen : s.cover, speed }, what: { kind: s.kind, n, system, step: Math.min(b, steps) },
      map: { level: Math.max(0, b - steps), shape: N, steps, front: shellFront(n) } }, F, o);
    F.set(aroundRows(s.around, s.n, front?.paces[b] ?? 0), 4 * o + ShellJobRows.float('around'));
  }
  return block;
}

export class VtShells {
  /** None until a shell has a map. */
  readonly maps: Shelves;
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
    this.maps = new Shelves(device, 'shell maps', SHELL_ATLAS_WIDTH);
    for (const { n, count } of SHELL_SIZES) for (let i = 0; i < count; i++) this.slots.push({ i, n, shell: null });
    const C = GPUShaderStage.COMPUTE;
    this.layout = device.createBindGroupLayout({ label: 'shell build', entries: [
      { binding: 0, visibility: C, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: JOB_USED } },
      ...[1, 2, 3].map(binding => ({ binding, visibility: C, buffer: { type: 'storage' as const } }))] });
    const module = device.createShaderModule({ code: VT_SHELL_BUILD_WGSL, label: 'remnant-build' });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [this.layout, group] });
    this.ready = Promise.all(ENTRIES.map(entryPoint => computePipeline(device, `shells ${entryPoint}`, { layout, compute: { module, entryPoint } })))
      .then(p => { this.pipes = Object.fromEntries(ENTRIES.map((e, i) => [e, p[i]!])) as typeof this.pipes; });
  }

  /** `stays`, `tables` and `write` as VtHii.setScene has them: the shells of a galaxy that stays keep their maps, and what the card measured of them. */
  setScene(scene: ShellScene | null, tables?: GPUBuffer, write: () => void = () => {}, stays: readonly (number | undefined)[] = []) {
    const before = this.scene, held = new Map<string, { slot: Slot; from: number }>(), kept: { from: number; p: Placed; to: number }[] = [];
    if (before && scene && tables) before.shells.forEach((p, i) => { if (p.slot) held.set(`${p.system}/${p.s.id}`, { slot: p.slot, from: before.firstRow + VT_SHELL_ROWS * i }); });
    this.scene = scene; this.built = 0; this.waiting = 0;
    for (const s of this.slots) s.shell = null;
    for (const [i, p] of (scene?.shells ?? []).entries()) {
      const old = stays[p.system] === undefined ? undefined : held.get(`${stays[p.system]}/${p.s.id}`);
      p.slot = old?.slot ?? null;
      if (old) { old.slot.shell = p; kept.push({ from: old.from, p, to: scene!.firstRow + VT_SHELL_ROWS * i }); }
    }
    if (!kept.length) { this.maps.clear(); write(); return; }
    const d = this.device, Q = d.queue, aside = d.createBuffer({ label: 'shells kept', size: 32 * kept.length, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    const copy = (each: (enc: GPUCommandEncoder, k: (typeof kept)[number], i: number) => void) => { const enc = d.createCommandEncoder({ label: 'shells kept' }); kept.forEach((k, i) => { each(enc, k, i); }); Q.submit([enc.finish()]); };
    copy((enc, k, i) => { enc.copyBufferToBuffer(tables!, ShellRows.byte(k.from, 'radii'), aside, 32 * i, 16); enc.copyBufferToBuffer(tables!, ShellRows.byte(k.from, 'size', 'strands'), aside, 32 * i + 16, 4); });
    write();
    for (const { p, to } of kept) this.name(tables!, to, p);
    copy((enc, k, i) => { enc.copyBufferToBuffer(aside, 32 * i, tables!, ShellRows.byte(k.to, 'radii'), 16); enc.copyBufferToBuffer(aside, 32 * i + 16, tables!, ShellRows.byte(k.to, 'size', 'strands'), 4); });
    aside.destroy();
  }
  /** Where the two maps of a slot lie: shapes and light. */
  private spots({ i, n }: Slot) { return { shape: this.maps.at(`shape ${n}`, ...shapeBox(n), i), light: this.maps.at(`light ${n}`, ...lightBox(n), i) }; }
  /** Where a shell's map lies, into its rows. */
  private name(tables: GPUBuffer, row: number, { s, slot }: Placed) {
    const { n } = slot!, { shape, light } = this.spots(slot!);
    this.device.queue.writeBuffer(tables, ShellRows.byte(row, 'maps'), ShellRows.patch({ maps: { shapeX: shape.x, shapeY: shape.y, lightX: light.x, lightY: light.y }, size: sizeRow(s, n) }).data);
  }

  /** Working room for maps up to this size. It is given back when none was made for a while. */
  private allocate(n: number) {
    this.idle = 0;
    if (this.work && this.roomFor >= n) return;
    this.release(); this.roomFor = n;
    const S = GPUBufferUsage.STORAGE, d = this.device;
    this.work = d.createBuffer({ label: 'shell work', size: 4 * shellWorkFloats(n), usage: S });
    this.cells = d.createBuffer({ label: 'shell cells', size: shellCellBytes(n), usage: S | GPUBufferUsage.COPY_SRC });
    this.state = d.createBuffer({ label: 'shell state', size: 64, usage: S | GPUBufferUsage.COPY_SRC });
    this.jobs = d.createBuffer({ label: 'shell jobs', size: JOB_BYTES * 88 * JOBS, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.bind = d.createBindGroup({ layout: this.layout, entries: [
      { binding: 0, resource: { buffer: this.jobs, size: JOB_USED } }, { binding: 1, resource: { buffer: this.work } },
      { binding: 2, resource: { buffer: this.cells } }, { binding: 3, resource: { buffer: this.state } }] });
  }

  private roomFor = 0; private idle = 0;
  private release() { if (this.work) retire(this.device, this.work, this.cells, this.state, this.jobs); this.work = null; this.roomFor = 0; }

  /** Give maps to the shells that need one from here and build the missing ones. Returns the maps built. */
  encode(enc: GPUCommandEncoder, group: GPUBindGroup, tables: GPUBuffer, looks: Look[], pix: number): { built: number; least: number } {
    const sc = this.scene;
    if (!sc?.shells.length) return { built: 0, least: 1 };
    const chosen = shellMaps(sc.shells.map(p => shellPx(p.s.radiusPc / p.pc, p.at, looks[p.system]!, pix)), i => sc.shells[i]!.slot?.n ?? 0), least = chosen.least;
    const want = new Map<Placed, number>(), index = new Map<Placed, number>();
    for (const [i, n] of chosen.want) { want.set(sc.shells[i]!, n); index.set(sc.shells[i]!, i); }
    const Q = this.device.queue, rowAt = (i: number) => sc.firstRow + VT_SHELL_ROWS * i, lost: Placed[] = [], jobs: Placed[] = [];
    const free = (s: Slot) => { lost.push(s.shell!); s.shell!.slot = null; s.shell = null; };
    for (const s of this.slots) if (s.shell && !want.has(s.shell)) free(s);
    let texels = 0;
    this.waiting = 0;
    for (const [p, n] of want) if (p.slot?.n !== n) {
      // The biggest first; what does not fit in this frame keeps the map it has, or stays a Gaussian of the same light, until the next.
      const s = this.slots.find(x => x.n === n && !x.shell) ?? this.slots.find(x => x.n === n && want.get(x.shell!) !== n);
      if (texels >= BUILD_TEXELS || jobs.length >= JOBS || !s) { this.waiting++; continue; }
      texels += Math.max(n, 128) ** 2;
      if (s.shell) free(s);
      if (p.slot) p.slot.shell = null;
      s.shell = p; p.slot = s; jobs.push(p);
    }
    for (const p of lost) if (!p.slot) Q.writeBuffer(tables, ShellRows.byte(rowAt(sc.shells.indexOf(p)), 'size'), ShellRows.patch({ size: sizeRow(p.s, 0) }).data);
    if (!jobs.length) { if (this.work && !this.waiting && ++this.idle > SPARE_FRAMES) this.release(); return { built: 0, least }; }
    this.allocate(Math.max(...jobs.map(p => p.slot!.n)));
    for (const p of jobs) this.spots(p.slot!);
    this.maps.fit(enc);
    jobs.forEach((p, i) => this.build(enc, group, tables, p, i, rowAt(index.get(p)!)));
    this.built += jobs.length;
    return { built: jobs.length, least };
  }

  private build(enc: GPUCommandEncoder, group: GPUBindGroup, tables: GPUBuffer, p: Placed, job: number, row: number) {
    const { s, pc } = p, slot = p.slot!, n = slot.n, { shape, light } = this.spots(slot), atlas = this.maps.texture!, Q = this.device.queue, base = job * JOB_BYTES * 88, passes = shellPasses(s.kind, n);
    Q.writeBuffer(this.jobs, base, shellJob(s, pc, p.system, n));
    this.name(tables, row, p);
    const run = (list: ShellPass[]) => {
      const pass = enc.beginComputePass({ label: 'shell map' });
      pass.setBindGroup(1, group);
      for (const { entry, x, y, block } of list) {
        pass.setPipeline(this.pipes[entry]);
        pass.setBindGroup(0, this.bind, [base + block * JOB_BYTES]);
        pass.dispatchWorkgroups(x, y);
      }
      pass.end();
    };
    run(passes.shape);
    enc.copyBufferToTexture({ buffer: this.cells, bytesPerRow: 8 * shapeRow(n) }, { texture: atlas, origin: [shape.x, shape.y] }, [...shapeBox(n)]);
    run(passes.light);
    enc.copyBufferToTexture({ buffer: this.cells, bytesPerRow: 8 * lightRow(n) }, { texture: atlas, origin: [light.x, light.y] }, [...lightBox(n)]);
    enc.copyBufferToBuffer(this.state, 0, tables, ShellRows.byte(row, 'radii'), 16);
    enc.copyBufferToBuffer(this.state, 48, tables, ShellRows.byte(row, 'size', 'strands'), 4);
  }

  destroy() { this.maps.destroy(); for (const b of [this.work, this.cells, this.state, this.jobs]) b?.destroy(); }
}
