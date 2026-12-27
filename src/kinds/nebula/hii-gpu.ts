import type { HiiScene, Region, Slot } from '../../engine/volume/hii-scene';
/**
 * H II regions in the live march: their prims and table rows, and the GPU
 * build of their front maps (hii-build.wgsl) into one atlas. A region gets a
 * map when it is big enough on screen; the biggest get the finest maps.
 */
import { heard } from '../../core/spawn';
import { computePipeline } from '../../engine/gpu/pipelines';
import { atOnce } from '../../makers/galaxy/slices';
import { TAU_PER_H } from '../../makers/galaxy/physics/dust/gas-maps';
import { C_II, holdBack, shellVolume } from '../../makers/galaxy/physics/nebular/front';
import { KMS_MYR, readTile, STIR_N } from '../../makers/galaxy/physics/nebular/stir';
import { Shelves } from '../../engine/volume/shelves';
import { stirNow } from '../../engine/volume/tiles';
import type { GalaxyStructureContext } from '../../makers/galaxy/subsystems/galaxy-field';
import { VT_HII_BUILD_WGSL } from '../../engine/volume/fill';
import type { SumRegion } from './hii-sum';
import { CRAFT_BLOCK, CRAFT_MIN_MAP, craftRegion } from './crafted-gpu';
import { CLOUD_N, frontAge, frontPast, meanFront, lineMix, regionPast, RIM_MEAN } from '../../makers/galaxy/scene/hii-clusters';
import { Table } from '../../engine/table';
import { mapSizes } from '../../engine/visible';
import { HiiRows, VT_FRAME_ROWS, VT_HII_ROWS, VT_SYSTEM_ROWS, VtPrimKind, VtSysRows } from '../../engine/volume/layout';
import { sumRecord } from '../../engine/volume/prims';
import type { VtPrimSource } from '../../engine/volume/prim-source';
import { type GalaxyRegions, galaxyRegions, faintestDrawn, summed, hiiLight, ABSORBED, LINE, WALL_TAU, VT_HII_ALL, rowShares, regionScore } from '../../engine/volume/hii-light';

type V3 = [number, number, number];
/** Regions with rows of their own at once: those that show most from here (rowShares). */
export const VT_HII_MAX = 4096;
/** Atlas cells: maps of each size, and the radius in pixels from which a region wants that size. */
const ATLAS_WIDTH = 2048;
// The march reads no finer than HII_ANGLE (hii-march.wgsl), a texel of the 128 map; what is finer comes from the dust field.
const SIZES = [{ n: 128, count: 52, px: 20 }, { n: 64, count: 100, px: 3 }] as const;
const MAX_N = SIZES[0].n, WORK_FLOATS = 32 * 32 * 48 + 10 * MAX_N ** 2 + 8 * MAX_N ** 2 * 4 / 3 + 64;
const CELLS = Math.ceil((1.5 * MAX_N + 4) / 32) * 32 * (MAX_N + 8) * 2;
/** HiiJob (hii-build.wgsl): the uniform of one step of a map. */
export const HiiJobRows = new Table('HB_JOB', {
  star: ['x', 'y', 'z', 'pc'], cloud: ['x', 'y', 'z', 'sigma'], front: ['q49', 'age', 'rMax', 'd2g'], gas: ['peak', 'tau', 'openX', 'level:u32'],
  grid: ['n:u32', 'system:u32', 'rowWords:u32', 'giantPeak'], giant: ['x', 'y', 'z', 'sigma'],
  /** Radius where the giant cloud ends; first row of the crafted gas (0: none); how far its light spreads. */
  more: ['wide', 'craft', 'spread'],
  /** Gathered clouds, two rows each: birthplace and pull; reach. */
  gathers: 16,
  light: 4, blast: 4, past: ['on', 'push', 'outside', 'blasts'],
} as const);
const JOB_BYTES = 16 * HiiJobRows.rows;

/** Row 6; `at`: the first row of its crafted gas (0: none). */
const craftRow = (r: Region, at = 0) => ({ block: at, walls: at ? r.craft!.walls : 1, light: at ? r.craft!.light : 1, stars: r.stars + (r.c.around ?? 0) });
const mapRow = (r: Region, s: Slot | null) => ({ x: s?.x ?? 0, y: s?.y ?? 0, size: s?.n ?? 0, core: r.core });
const xyz = ([x, y, z]: V3) => ({ x, y, z });

/** Prims and first table rows of a galaxy's regions (system-local coordinates are the galaxy's own). */
export const hiiScene = (galaxies: { ctx: GalaxyStructureContext; kept: number }[], firstRow: number): HiiScene => atOnce(hiiSceneSteps(galaxies, firstRow));

export function* hiiSceneSteps(galaxies: { ctx: GalaxyStructureContext; kept: number }[], firstRow: number): Generator<void, HiiScene> {
  const parts: GalaxyRegions[] = [];
  for (const [system, g] of galaxies.entries()) parts.push(yield* galaxyRegions(g, system));
  // Together they may be more than are drawn one by one: the faintest of all galaxies then go to the sums.
  const prims: VtPrimSource[][] = galaxies.map(() => []), faintest = faintestDrawn(parts.flatMap(p => p.all.map(r => r.c.q)));
  const regions = parts.flatMap(p => p.regions.filter(r => r.c.q >= faintest)), whole = new Set(regions.map(r => r.c));
  yield;
  for (const { all } of parts) for (const r of all) if (!whole.has(r.c)) prims[r.system]!.push({ kind: VtPrimKind.HII, centre: r.c.centre, lo: r.c.centre, hi: r.c.centre, sum: summed(r, false) });
  for (const [i, r] of regions.entries()) {
    yield;
    const g = r.c.gather, c = r.c.centre, reach = 1.2 * r.rMax, e = (r.c.cloudGas || g ? Math.max(reach, Math.hypot(...r.cloud.giantAt) + r.cloud.wide + (g?.pad ?? 0)) : reach) / r.pc, sum = summed(r, true), one = sumRecord([sum], 0);
    prims[r.system]!.push({ kind: VtPrimKind.HII, centre: c, sum, rows: one.rows, params: [i, r.pc, e, r.plane], params2: one.params,
      lo: c.map(x => x - e) as V3, hi: c.map(x => x + e) as V3 });
  }
  // Seats by number until the eye is known; with no more regions than seats that never changes.
  const rows = new Float32Array(4 * VT_HII_ROWS * Math.min(regions.length, VT_HII_MAX));
  for (const [i, r] of regions.slice(0, VT_HII_MAX).entries()) { yield; r.row = i; r.share = regions.length > VT_HII_MAX ? 0 : 1; rows.set(regionRows(r), 4 * VT_HII_ROWS * i); }
  const scene: HiiScene = { light: [], leaked: parts.map(p => p.leaked), regions, prims, rows, firstRow };
  scene.light = hiiLight(scene);
  return scene;
}
/** A region's rows before it has a map (hii-march.wgsl). */
function regionRows(r: Region): Float32Array {
  const q49 = r.c.q / 1e49, within = 1.2 * r.rMax, g = r.c.gather, b = r.cloud, tau = TAU_PER_H * 10 ** r.c.logZ, m = lineMix(r.c);
  return HiiRows.write({
    front: { radius: r.radius, used: 0.7 * q49, absorbed: ABSORBED, widest: 0.85 * r.rMax },
    map: mapRow(r, null),
    cloud: { ...xyz(b.at), sigma: b.sigma },
    light: { peak: b.peak * tau, tau, line: LINE, stars: r.stars },
    giant: { ...xyz(b.giantAt), sigma: g ? g.pull : r.c.cloudPc },
    // From afar one column through the field holds the complex's whole gas.
    giantGas: r.c.cloudGas ? { peak: b.giantPeak * tau, radius: b.wide, through: b.giantPeak * tau * r.c.cloudGas / (2 * Math.PI * CLOUD_N * r.c.cloudPc ** 2), within }
      : { peak: 0, radius: g && g.pull > 0 ? g.reach : 0, through: g?.pad ?? 0, within },
    craft: craftRow(r),
    lines: { high: m.high, low: m.low, edge: m.edge, mean: m.mean },
    place: { ...xyz(r.c.centre), reach: r.out },
    own: { pc: r.pc, system: r.system, halo: r.halo, wall: WALL_TAU * r.radius * tau },
    sum: { held: 0, coming: 0, push: r.live ? r.c.eddy / (C_II / 1e5) : 0, drift: r.live ? r.c.eddy * KMS_MYR * Math.max(r.c.ageMyr, 0.02) : 0 },
    rim: { sulphur: m.rim / RIM_MEAN, nitrogen: m.meanLow },
  });
}

const ENTRIES = ['hb_sample', 'hb_mean', 'hb_march', 'hb_fill', 'hb_shape', 'hb_mip', 'hb_store', 'cb_pair', 'cb_smooth', 'cb_mip', 'cb_store'] as const;
/** Rows of vt_tables from the first region on: every seat, then a block of crafted gas per atlas cell. */
const OWN_ROWS = VT_HII_ROWS * VT_HII_MAX + CRAFT_BLOCK * SIZES.reduce((a, s) => a + (s.n >= CRAFT_MIN_MAP ? s.count : 0), 0);
/** ... then, with more regions than seats, each region's first row (0: none), four a row, and each seat's share. */
export const HII_TABLE_ROWS = OWN_ROWS + VT_HII_ALL / 4 + VT_HII_MAX / 4;
/** The frame's row on the regions (layout.ts VtFrameRows). */
export const hiiFrameRow = (s: HiiScene) => ({ first: s.firstRow, seats: Math.min(s.regions.length, VT_HII_MAX), list: s.regions.length > VT_HII_MAX ? s.firstRow + OWN_ROWS : 0, shares: s.firstRow + OWN_ROWS + VT_HII_ALL / 4 });
/** Regions whose crafted gas is worked out per frame: up to about 60 ms each, once. */
const CRAFT_A_FRAME = 1;
/** Map texels built a frame: four large maps or sixteen small ones, the largest on screen first. All 152 at once would be one long hold of the GPU. */
const TEXELS_A_FRAME = 4 * 128 ** 2;

export class VtHii {
  readonly atlas: Shelves;
  readonly ready: Promise<void>;
  private readonly slots: Slot[] = [];
  private readonly layout: GPUBindGroupLayout;
  private pipes!: Record<(typeof ENTRIES)[number], GPUComputePipeline>;
  private work: GPUBuffer | null = null; private cells!: GPUBuffer; private state!: GPUBuffer; private jobs!: GPUBuffer;
  private bind!: GPUBindGroup;
  private scene: HiiScene | null = null;
  /** Maps built for the current scene. */
  built = 0;
  /** Some regions wait for a later frame's maps. */
  waiting = false;
  omitted = 0;

  constructor(private device: GPUDevice, group: GPUBindGroupLayout) {
    this.atlas = new Shelves(device, 'hii front maps', ATLAS_WIDTH, 3);
    for (const { n, count } of SIZES) for (let i = 0; i < count; i++) this.slots.push({ i, x: 0, y: 0, n, region: null });
    const C = GPUShaderStage.COMPUTE;
    this.layout = device.createBindGroupLayout({ label: 'hii build', entries: [
      { binding: 0, visibility: C, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: JOB_BYTES } },
      ...[1, 2, 3].map(binding => ({ binding, visibility: C, buffer: { type: 'storage' as const } }))] });
    const module = device.createShaderModule({ code: VT_HII_BUILD_WGSL, label: 'hii-build' });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [this.layout, group] });
    this.ready = Promise.all(ENTRIES.map(entryPoint => computePipeline(device, `regions ${entryPoint}`, { layout, compute: { module, entryPoint } })))
      .then(p => { this.pipes = Object.fromEntries(ENTRIES.map((e, i) => [e, p[i]!])) as typeof this.pipes; });
  }

  /**
   * `stays`: for each galaxy of the new scene, its number in the scene before, where it is the same galaxy. Its regions keep their maps, which lie in
   * an atlas that outlives the scene. `tables` holds the old rows until `write` puts the new ones there; what the card itself found of a front, and the
   * rows that name its map, are brought across.
   */
  setScene(scene: HiiScene | null, tables?: GPUBuffer, write: () => void = () => {}, stays: readonly (number | undefined)[] = []) {
    const before = this.scene, held = new Map<string, Region>(), kept: { from: number; r: Region }[] = [];
    if (before && scene && tables) for (const r of before.regions) if (r.slot && r.row >= 0) held.set(`${r.system}/${r.c.id}`, r);
    for (const s of this.slots) s.region = null;
    if (held.size) for (const r of scene!.regions) {
      const old = stays[r.system] === undefined ? undefined : held.get(`${stays[r.system]}/${r.c.id}`);
      if (!old) continue;
      kept.push({ from: before!.firstRow + VT_HII_ROWS * old.row, r });
      r.slot = old.slot; r.slot!.region = r; r.map = old.map; r.known = old.known; r.front = old.front; r.far = old.far; r.craft = old.craft;
    }
    this.scene = scene; this.built = this.omitted = 0; this.from = '';
    if (!kept.length) { this.atlas.clear(); write(); return; }
    // With more regions than seats, those were given by number, before the eye is known: one that has a map takes the seat of one that has none.
    const late = kept.filter(k => k.r.row < 0), spare = late.length ? scene!.regions.filter(r => r.row >= 0 && !r.slot) : [];
    for (const { r } of late) { const out = spare.pop()!; r.row = out.row; r.share = out.share; out.row = -1; out.share = 0; }
    const d = this.device, Q = d.queue, aside = d.createBuffer({ label: 'hii fronts kept', size: 16 * kept.length, usage: GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
    const copy = (each: (enc: GPUCommandEncoder, k: (typeof kept)[number], i: number) => void) => { const enc = d.createCommandEncoder({ label: 'hii fronts kept' }); kept.forEach((k, i) => { each(enc, k, i); }); Q.submit([enc.finish()]); };
    copy((enc, k, i) => { enc.copyBufferToBuffer(tables!, HiiRows.byte(k.from, 'front'), aside, 16 * i, 16); });
    write();
    for (const { r } of late) Q.writeBuffer(tables!, 16 * this.rowAt(r), regionRows(r) as Float32Array<ArrayBuffer>);
    copy((enc, { r }, i) => { enc.copyBufferToBuffer(aside, 16 * i, tables!, HiiRows.byte(this.rowAt(r), 'front'), 16); });
    for (const { r } of kept) {
      const at = r.craft && r.slot!.n >= CRAFT_MIN_MAP ? this.craftAt(r.slot!) : 0;
      if (at) Q.writeBuffer(tables!, 16 * at, r.craft!.rows);
      Q.writeBuffer(tables!, HiiRows.byte(this.rowAt(r), 'craft'), HiiRows.patch({ craft: craftRow(r, at) }).data);
      Q.writeBuffer(tables!, HiiRows.byte(this.rowAt(r), 'map'), HiiRows.patch({ map: mapRow(r, r.slot) }).data);
    }
    aside.destroy();
  }
  private rowAt(r: Region) { return this.scene!.firstRow + VT_HII_ROWS * r.row; }
  /** First row of the crafted gas of this atlas cell. */
  private craftAt(s: Slot) { return this.scene!.firstRow + VT_HII_ROWS * VT_HII_MAX + CRAFT_BLOCK * this.slots.indexOf(s); }

  private allocate() {
    if (this.work) return;
    const S = GPUBufferUsage.STORAGE, d = this.device;
    this.work = d.createBuffer({ label: 'hii work', size: 4 * Math.ceil(WORK_FLOATS), usage: S });
    this.cells = d.createBuffer({ label: 'hii cells', size: 8 * CELLS, usage: S | GPUBufferUsage.COPY_SRC });
    this.state = d.createBuffer({ label: 'hii state', size: 32, usage: S | GPUBufferUsage.COPY_SRC });
    this.jobs = d.createBuffer({ label: 'hii jobs', size: JOB_BYTES * 8 * this.slots.length, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.bind = d.createBindGroup({ layout: this.layout, entries: [
      { binding: 0, resource: { buffer: this.jobs, size: JOB_BYTES } }, { binding: 1, resource: { buffer: this.work } },
      { binding: 2, resource: { buffer: this.cells } }, { binding: 3, resource: { buffer: this.state } }] });
  }

  private from = '';
  /** With more regions than seats: seats for those that show most from here, and how much of each is drawn from its own rows. */
  private seat(tables: GPUBuffer, eyes: V3[]) {
    const sc = this.scene!, R = sc.regions, key = eyes.flat().join();
    if (R.length <= VT_HII_MAX || key === this.from) return;
    this.from = key;
    const share = rowShares(Float64Array.from(R, r => regionScore(r, eyes[r.system]!)), VT_HII_MAX), Q = this.device.queue, base = 16 * (sc.firstRow + OWN_ROWS);
    // One that shows nothing of its own keeps its seat until another needs it.
    const free = [...Array(VT_HII_MAX).keys()], held = new Array<Region | undefined>(VT_HII_MAX);
    R.forEach((r, i) => { r.share = share[i]!; if (r.row >= 0) held[r.row] = r; });
    const spare = free.filter(k => !held[k] || held[k]!.share <= 0), next: number[] = [];
    for (const r of R) if (r.share > 0 && r.row < 0) {
      const k = spare.pop()!, old = held[k];
      if (old) { old.row = -1; if (old.slot) { old.slot.region = null; old.slot = null; } }
      held[k] = r; r.row = k; next.push(k);
    }
    next.sort((a, b) => a - b);
    for (let i = 0; i < next.length;) {
      let j = i + 1; while (j < next.length && next[j] === next[j - 1]! + 1) j++;
      const rows = new Float32Array(4 * VT_HII_ROWS * (j - i));
      for (let k = i; k < j; k++) rows.set(regionRows(held[next[k]!]!), 4 * VT_HII_ROWS * (k - i));
      Q.writeBuffer(tables, 16 * (sc.firstRow + VT_HII_ROWS * next[i]!), rows); i = j;
    }
    Q.writeBuffer(tables, base, Float32Array.from(R, r => r.row < 0 ? 0 : sc.firstRow + VT_HII_ROWS * r.row));
    Q.writeBuffer(tables, base + 4 * VT_HII_ALL, Float32Array.from(held, r => r?.share ?? 0));
    sc.light = hiiLight(sc);
    sc.light.forEach((l, s) => { const pc = R.find(r => r.system === s)?.pc ?? 1; const p = VtSysRows.part(VT_FRAME_ROWS + VT_SYSTEM_ROWS * s, 'hii', { near: l.near, reach: l.reach / pc, light: l.light }); Q.writeBuffer(tables, p.byte, p.data); });
  }

  /**
   * Give maps to the regions that need one from here and build the missing
   * ones. Eyes are per system, in its local units. Returns the maps built.
   */
  encode(enc: GPUCommandEncoder, group: GPUBindGroup, tables: GPUBuffer, eyes: V3[], pix: number): number {
    const sc = this.scene;
    if (!sc) return 0;
    this.seat(tables, eyes);
    const seen = sc.regions.filter(r => r.row >= 0 && r.share > 0);
    const { want, omitted } = mapSizes(SIZES, seen, r => {
      const e = eyes[r.system]!, c = r.c.centre;
      const radiusPx = r.radius / r.pc / Math.max(pix * Math.hypot(c[0] - e[0], c[1] - e[1], c[2] - e[2]), 1e-12);
      return { key: r.system + '/' + r.c.id, radiusPx, held: r.slot?.n ?? 0 };
    });
    this.omitted = omitted;
    const Q = this.device.queue, rowAt = (r: Region) => sc.firstRow + VT_HII_ROWS * r.row;
    const lost: Region[] = [];
    for (const s of this.slots) if (s.region && want.get(s.region) !== s.n) { lost.push(s.region); s.region.slot = null; s.region = null; }
    const jobs: Region[] = [];
    let crafted = 0, texels = 0;
    this.waiting = false;
    for (const [r, n] of want) if (!r.slot) {
      // One whose map only changes size is built at once: it is on screen already.
      if (texels + n * n > TEXELS_A_FRAME && !lost.includes(r)) { this.waiting = true; continue; }
      if (r.crafted && r.craft === undefined && n >= CRAFT_MIN_MAP) {
        if (crafted++ >= CRAFT_A_FRAME) { this.waiting = true; continue; }
        r.craft = this.craftOf(r);
      }
      const s = this.slots.find(x => x.n === n && !x.region)!;
      s.region = r; r.slot = s; jobs.push(r); texels += n * n;
      Object.assign(s, this.atlas.at(String(n), n + n / 2 + 4, n + 8, s.i));
    }
    for (const r of lost) if (!r.slot) Q.writeBuffer(tables, HiiRows.byte(rowAt(r), 'map'), HiiRows.patch({ map: mapRow(r, null) }).data);
    if (!jobs.length) return 0;
    this.allocate(); this.atlas.fit(enc);
    jobs.forEach((r, i) => this.build(enc, group, tables, r, i, rowAt(r)));
    this.built += jobs.length;
    this.measure(tables);
    return jobs.length;
  }

  private craftOf(r: Region) {
    return craftRegion({ q: r.c.q, ...frontAge(r.c), rMax: r.rMax, spread: r.spread, dustToGas: 10 ** r.c.logZ, seed: r.seed, key: r.c.key, massMsun: r.c.massMsun }, r.gas(), this.tile);
  }
  private readonly tile = (u: readonly number[]) => readTile(stirNow(), u.map(x => x + 0.5 / STIR_N));

  private build(enc: GPUCommandEncoder, group: GPUBindGroup, tables: GPUBuffer, r: Region, job: number, row: number) {
    const { c, cloud, pc } = r, s = r.slot!, n = s.n, Q = this.device.queue;
    r.map = ++this.maps;
    const d2g = 10 ** c.logZ, tau = TAU_PER_H * d2g, q49 = c.q / 1e49, width = Math.ceil((n + n / 2 + 4) / 32) * 32;
    const V = shellVolume(-4, 0), levels = Math.log2(n / 8) + 1;
    const block = new ArrayBuffer(JOB_BYTES * 8), F = new Float32Array(block);
    const past = c.pressure === undefined ? null : regionPast(c), before = past && frontPast(c, past);
    // Crafted gas goes to the block of this atlas cell; the pair of distances is built after the map (crafted-build.wgsl).
    const craft = n >= CRAFT_MIN_MAP ? r.craft ?? null : null, at = craft ? this.craftAt(s) : 0;
    for (let l = 0; l < levels; l++) {
      const o = l * HiiJobRows.rows, run = (name: 'gathers' | 'light' | 'blast', v: ArrayLike<number>, from = 0) => F.set(v, 4 * o + HiiJobRows.float(name) + from);
      HiiJobRows.writeSome({
        star: { ...xyz(c.centre), pc }, cloud: { ...xyz(cloud.at), sigma: cloud.sigma }, front: { q49, age: past?.ageMyr ?? Math.max(c.ageMyr, 0.02), rMax: r.rMax, d2g },
        gas: { peak: cloud.peak * tau, tau, openX: (1 - 3 * V) / -4 / V, level: l }, grid: { n, system: r.system, rowWords: width, giantPeak: cloud.giantPeak * tau },
        giant: { ...xyz(cloud.giantAt), sigma: c.cloudPc }, more: { wide: cloud.wide, craft: at, spread: r.spread } }, F, o);
      (c.gathers ?? []).forEach((g, i) => run('gathers', [...g.at, g.pull / pc, g.reach / pc], 8 * i));
      if (past) {
        const [push, outside] = holdBack(before!.outside!);
        run('light', past.light); run('blast', past.blasts.flat());
        HiiJobRows.writeSome({ past: { on: 1, push: push!, outside: outside!, blasts: past.blasts.length } }, F, o);
      }
    }
    if (craft) Q.writeBuffer(tables, 16 * at, craft.rows);
    Q.writeBuffer(tables, HiiRows.byte(row, 'craft'), HiiRows.patch({ craft: craftRow(r, at) }).data);
    Q.writeBuffer(this.jobs, job * block.byteLength, block);
    Q.writeBuffer(tables, HiiRows.byte(row, 'map'), HiiRows.patch({ map: mapRow(r, s) }).data);
    let p = enc.beginComputePass({ label: 'hii front map' });
    p.setBindGroup(1, group);
    const run = (name: (typeof ENTRIES)[number], x: number, y: number, level = 0) => {
      p.setPipeline(this.pipes[name]);
      p.setBindGroup(0, this.bind, [job * block.byteLength + level * JOB_BYTES]);
      p.dispatchWorkgroups(x, y);
    };
    // Twice: the cone of light that a front sees needs the mean front (hb_width; level 1 has it).
    run('hb_sample', 4, 4); run('hb_mean', 1, 1); run('hb_sample', 4, 4, 1); run('hb_mean', 1, 1);
    run('hb_march', n / 8, n / 8); run('hb_fill', n / 8, n / 8); run('hb_shape', n / 8, n / 8);
    for (let l = 1; l < levels; l++) run('hb_mip', Math.ceil((n >> l) / 8), Math.ceil((n >> l) / 8), l);
    for (let l = 0; l < levels; l++) { const g = Math.ceil(((n >> l) + 2) / 8); run('hb_store', g, g, l); }
    p.end();
    const size = [n + n / 2 + 4, n + 6];
    for (const z of [0, 1]) enc.copyBufferToTexture({ buffer: this.cells, offset: 8 * width * (n + 8) * z, bytesPerRow: 8 * width },
      { texture: this.atlas.texture!, origin: [s.x, s.y, z] }, [size[0]!, size[1]!, 1]);
    if (craft) {
      p = enc.beginComputePass({ label: 'hii crafted gas' });
      p.setBindGroup(1, group);
      run('cb_pair', n / 8, n / 8); run('cb_smooth', n / 8, n / 8);
      for (let l = 1; l < levels; l++) run('cb_mip', Math.ceil((n >> l) / 8), Math.ceil((n >> l) / 8), l);
      for (let l = 0; l < levels; l++) { const g = Math.ceil(((n >> l) + 2) / 8); run('cb_store', g, g, l); }
      p.end();
      enc.copyBufferToTexture({ buffer: this.cells, bytesPerRow: 8 * width }, { texture: this.atlas.texture!, origin: [s.x, s.y, 2] }, [size[0]!, size[1]!, 1]);
    }
    enc.copyBufferToBuffer(this.state, 0, tables, HiiRows.byte(row, 'front'), 16);
  }

  private maps = 0;
  /** The regions as the stored sum wants them (hii-sum.ts); map 0: not to be stored. */
  /** Fronts as built (row 0 of each region): the mean the maps found can be four times the law's. */
  private measure(tables: GPUBuffer) {
    const sc = this.scene!, d = this.device, n = sc.rows.byteLength, on = new Map(sc.regions.map(r => [r, [r.map, r.row]]));
    const b = d.createBuffer({ label: 'hii, read', size: n, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }), e = d.createCommandEncoder();
    // After this frame's work, which makes the maps.
    heard(d.queue.onSubmittedWorkDone().then(() => {
      e.copyBufferToBuffer(tables, sc.firstRow * 16, b, 0, n); d.queue.submit([e.finish()]);
      return b.mapAsync(GPUMapMode.READ);
    }).then(() => {
      const f = new Float32Array(b.getMappedRange());
      sc.regions.forEach(r => { const [map, i] = on.get(r)!; if (r.slot && map === r.map && i === r.row) { const at = 4 * VT_HII_ROWS * i!; r.front = f[at + HiiRows.float('front', 'radius')]!; r.far = f[at + HiiRows.float('front', 'widest')]!; r.known = r.map; } });
      this.measured = true;
    }).finally(() => b.destroy()), 'The fronts of the glowing regions could not be read');
  }
  /** Set when fronts have come back since the last look. */
  measured = false;

  sumRegions(): SumRegion[] {
    const sc = this.scene;
    return sc ? sc.regions.filter(r => r.row >= 0).map(r => {
      const front = r.known === r.map && r.front ? r.front : meanFront(r.c), giant = r.c.cloudGas ? r.cloud.wide : 0;
      return { row: sc.firstRow + VT_HII_ROWS * r.row, centre: r.c.centre, pc: r.pc, system: r.system, front, lit: 1.35 * Math.min(2.6 * front, r.far ?? r.rMax),
        own: Math.hypot(...r.cloud.at) + 3.5 * r.cloud.sigma, giantAt: r.cloud.giantAt, giant, giantScale: r.c.cloudPc, light: r.c.q, map: r.slot && !r.craft && r.known === r.map ? r.map : 0 };
    }) : [];
  }

  destroy() { this.atlas.destroy(); for (const b of [this.work, this.cells, this.state, this.jobs]) b?.destroy(); }
}
