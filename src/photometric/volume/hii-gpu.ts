/**
 * H II regions in the live march: their prims and table rows, and the GPU
 * build of their front maps (hii-build.wgsl) into one atlas. A region gets a
 * map when it is big enough on screen; the biggest get the finest maps.
 */
import { heard } from '../../core/spawn';
import { computePipeline } from '../gpu/pipelines';
import { atOnce } from '../slices';
import { DIG_HEIGHT_KPC, DIG_REACH_KPC, digKernel, TAU_PER_H } from '../physics/dust/gas-maps';
import { sceneDust, sceneField } from '../physics/gas/birthplace';
import { HA_PER_PHOTON } from '../physics/gas/ionisation';
import { C_II, holdBack, shellVolume, spitzer, type GasDensity } from '../physics/nebular/front';
import { KMS_MYR, readTile, STIR_N } from '../physics/nebular/stir';
import { Shelves } from './shelves';
import { stirNow } from './tiles';
import { haPerMillionLsunR, NEBULA_LOG_AGE } from '../spectra';
import type { GalaxyStructureContext } from '../subsystems/galaxy-field';
import { VT_HII_BUILD_WGSL } from './fill';
import type { SumRegion } from './hii-sum';
import { CRAFT_BLOCK, CRAFT_MIN_MAP, craftRegion, type CraftedRegion } from './crafted-gpu';
import { birthCloud, birthGas, CLOUD_N, CLUSTER_PC, clusterStars, discMean, frontAge, frontPast, frontReach, leakedPhotons, meanFront, lineMix, regionPast, RIM_MEAN, sourceSpread, type BirthCloud, type HiiCluster } from './hii-clusters';
import { Table } from '../../engine/table';
import { HiiRows, VT_FRAME_ROWS, VT_HII_ROWS, VT_SYSTEM_ROWS, VtPrimKind, VtSysRows } from './layout';
import { sumRecord, type RegionLight, type VtPrimSource } from './prims';

type V3 = [number, number, number];
/** Regions with rows of their own at once: those that show most from here (rowShares). */
export const VT_HII_MAX = 4096;
/** Regions that can have them: past this many the faintest are light alone (prims.ts, regionSums). */
const VT_HII_ALL = 32768;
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
  /** Radius where the giant cloud ends; first row of the crafted gas (0: none); how far its light spreads; 1 for the solver of the accepted pictures. */
  more: ['wide', 'craft', 'spread', 'plain'],
  /** Gathered clouds, two rows each: birthplace and pull; reach. */
  gathers: 16,
  light: 4, blast: 4, past: ['on', 'push', 'outside', 'blasts'],
} as const);
const JOB_BYTES = 16 * HiiJobRows.rows;

/** One galaxy's. near: share of its leaked photons that the thin gas takes within reach of their own regions; reach: how far
 * that is, pc, their mean (lightReach); light: starlight that dust near them scatters itself. */
export interface HiiLight { near: number; reach: number; light: number }
export interface HiiScene { /** The light of every region, also of those that are never drawn one by one, and its galaxy. */ lights: { system: number; light: RegionLight }[]; /** By system. */ light: HiiLight[]; /** By their number in the prims. */ regions: Region[]; /** By system. */ prims: VtPrimSource[][]; rows: Float32Array; firstRow: number; /** Photons/s that leak from all its regions, by system. */ leaked: number[] }
/** A region's light. */
interface Lit { c: HiiCluster; stars: number; core: number; system: number; rMax: number; radius: number; pc: number }
/** Mean share of a front's light that its gas takes, before it has a map. */
const ABSORBED = 0.75;
interface Region extends Lit { /** Its light's reach (pc) and halo (rows 8 and 9), photons its halo takes from the wide layer, starlight that dust near it scatters. */ out: number; halo: number; near: number; scatters: number;
  /** Its seat among the rows (-1: none) and how much of it is drawn from there (rowShares). */ row: number; share: number; cloud: BirthCloud; kept: number; /** Height of the disc's midplane there. */ plane: number; spread: number; slot: Slot | null; /** Mean and farthest front of map `known`, pc. */ front?: number; far?: number; known?: number; /** Changes with its map. */ map: number; /** Its crafted gas once asked for; null for none. */ craft?: CraftedRegion | null; gas: () => GasDensity; seed: number; crafted: boolean; /** Eddies by speed and density (stir.ts, eddyStrain). */ live: boolean }
/** Map `i` of size n; its place in the atlas is known once it is used. */
interface Slot { i: number; x: number; y: number; n: number; region: Region | null }



/** Row 6; `at`: the first row of its crafted gas (0: none). */
const craftRow = (r: Region, at = 0) => ({ block: at, walls: at ? r.craft!.walls : 1, light: at ? r.craft!.light : 1, stars: r.stars + (r.c.around ?? 0) });
const mapRow = (r: Region, s: Slot | null) => ({ x: s?.x ?? 0, y: s?.y ?? 0, size: s?.n ?? 0, core: r.core });
const xyz = ([x, y, z]: V3) => ({ x, y, z });

/** How much a region shows from an eye (its galaxy's local units): the root of its light times the area it covers there. */
export function regionScore(r: Pick<Region, 'c' | 'radius' | 'pc'>, eye: V3) {
  const size = Math.max(r.radius, r.c.gather?.radius ?? 0), c = r.c.centre, d = Math.max(size, r.pc * Math.hypot(c[0] - eye[0], c[1] - eye[1], c[2] - eye[2]));
  return size * Math.sqrt(r.c.q / 1e49) / (d * d);
}
/**
 * Share of each region that is drawn from rows of its own: none at the score of the last that gets rows and below, all from 1.5
 * times that. It follows the eye, not the clock, so nothing appears at once, a jump needs no time, and a region gets or gives up its
 * rows only while it is drawn as its summed light alone.
 */
export function rowShares(scores: Float64Array, most: number): Float32Array {
  if (scores.length <= most) return new Float32Array(scores.length).fill(1);
  const cut = Float64Array.from(scores).sort()[scores.length - most - 1]!;
  return Float32Array.from(scores, s => { const t = Math.min(1, Math.max(0, 2 * (s / cut - 1))); return t * t * (3 - 2 * t); });
}

/** Line light (1e6 Lsun r) of 1e49 photons/s. */
const LINE = HA_PER_PHOTON * 1e49 / haPerMillionLsunR(NEBULA_LOG_AGE, 0);

/** Prims and first table rows of a galaxy's regions (system-local coordinates are the galaxy's own). */
export const hiiScene = (galaxies: { ctx: GalaxyStructureContext; kept: number }[], firstRow: number): HiiScene => atOnce(hiiSceneSteps(galaxies, firstRow));
/** The light of one galaxy's regions, worked out from that galaxy alone; hiiSceneSteps numbers them. */
interface GalaxyRegions { all: Lit[]; /** Those bright enough to be drawn one by one, were it alone. */ regions: Region[]; leaked: number }
function* galaxyRegions({ ctx, kept }: { ctx: GalaxyStructureContext; kept: number }, system: number): Generator<void, GalaxyRegions> {
  const regions: Region[] = [], all: Lit[] = [];
  if (!ctx.hii || !ctx.gas) return { all, regions, leaked: 0 };
  const faintest = faintestDrawn(ctx.hii.clusters.map(c => c.q));
  const pc = 1000 * ctx.gas.kpcPerUnit, dust = sceneDust(ctx), field = sceneField(dust), mean = discMean(ctx, ctx.gas);
  for (const c of ctx.hii.clusters) {
    yield;
    const lit: Lit = { c, system, pc, stars: ctx.gas.ionised.mappedStars * c.massMsun / ctx.hii.mass, core: ctx.params.enableCameraStars === false ? 1 : 1 - clusterStars(c, ctx.params.seed >>> 0, pc).share, rMax: frontReach(c), radius: spitzer(c.q, 100, c.ageMyr) };
    all.push(lit);
    if (c.q >= faintest) regions.push({ ...lit, cloud: birthCloud(c, pc, field, mean, kept), kept, out: 0, halo: 0, near: 0, scatters: 0, row: -1, share: 0, plane: dust.plane(c.centre[0], c.centre[1]), spread: sourceSpread(c, pc), slot: null, map: 0,
      gas: () => birthGas(c, pc, field, mean, kept).density, seed: ctx.params.seed >>> 0, crafted: ctx.params.craftedGas === true, live: ctx.params.liveEddies !== false });
  }
  const reaches = lightReach(all), halos = yield* haloLight(all, reaches), at = new Map(all.map((r, i) => [r.c, i]));
  for (const r of regions) {
    yield;
    const i = at.get(r.c)!; r.out = reaches[i]!; r.halo = halos[i]!;
    r.near = leakedPhotons(r.c) * nearShare(r.out) * haloKept(r, r.out, r.halo);
    // Of the light scattered in the dust layer, 120 pc deep with a path of some 500 pc out of it, what falls within reach.
    r.scatters = (r.stars + (r.c.around ?? 0)) * Math.min(1, Math.max(0, 8 / 15 * r.out - hiiLit(r)) / 500);
  }
  return { all, regions, leaked: all.reduce((a, r) => a + leakedPhotons(r.c), 0) };
}
/** The least light of a region that is drawn by itself: the brightest VT_HII_ALL are. */
const faintestDrawn = (light: number[]) => light.length > VT_HII_ALL ? light.sort((a, b) => b - a)[VT_HII_ALL - 1]! * (1 + 1e-12) : 0;
/** What a node's sum counts of a region (prims.ts). */
function summed(r: Lit, own: boolean): RegionLight {
  const m = lineMix(r.c), g = r.c.gather, used = 0.7 * r.c.q / 1e49 * ABSORBED * LINE;
  return { at: r.c.centre, light: [m.high * used, used, m.low * used, m.rim * used, r.stars * r.core], radius: r.radius / r.pc, core: CLUSTER_PC / r.pc, own,
    from: Math.max(Math.min(r.rMax, 4 * r.radius) / 3, g ? 0.12 * g.reach : 0, r.c.cloudGas ? 1e30 : 0) / r.pc };
}

export function* hiiSceneSteps(galaxies: { ctx: GalaxyStructureContext; kept: number }[], firstRow: number): Generator<void, HiiScene> {
  const parts: GalaxyRegions[] = [];
  for (const [system, g] of galaxies.entries()) parts.push(yield* galaxyRegions(g, system));
  // Together they may be more than are drawn one by one: the faintest of all galaxies then go to the sums.
  const prims: VtPrimSource[][] = galaxies.map(() => []), faintest = faintestDrawn(parts.flatMap(p => p.all.map(r => r.c.q)));
  const regions = parts.flatMap(p => p.regions.filter(r => r.c.q >= faintest)), whole = new Set(regions.map(r => r.c));
  yield;
  const lights: HiiScene['lights'] = [], counted = (r: Lit, own: boolean) => { const light = summed(r, own); lights.push({ system: r.system, light }); return light; };
  for (const { all } of parts) for (const r of all) if (!whole.has(r.c)) prims[r.system]!.push({ kind: VtPrimKind.HII, centre: r.c.centre, lo: r.c.centre, hi: r.c.centre, sum: counted(r, false) });
  for (const [i, r] of regions.entries()) {
    yield;
    const g = r.c.gather, c = r.c.centre, reach = 1.2 * r.rMax, e = (r.c.cloudGas || g ? Math.max(reach, Math.hypot(...r.cloud.giantAt) + r.cloud.wide + (g?.pad ?? 0)) : reach) / r.pc, sum = counted(r, true), one = sumRecord([sum], 0);
    prims[r.system]!.push({ kind: VtPrimKind.HII, centre: c, sum, rows: one.rows, params: [i, r.pc, e, r.plane], params2: one.params,
      lo: c.map(x => x - e) as V3, hi: c.map(x => x + e) as V3 });
  }
  // Seats by number until the eye is known; with no more regions than seats that never changes.
  const rows = new Float32Array(4 * VT_HII_ROWS * Math.min(regions.length, VT_HII_MAX));
  for (const [i, r] of regions.slice(0, VT_HII_MAX).entries()) { yield; r.row = i; r.share = regions.length > VT_HII_MAX ? 0 : 1; rows.set(regionRows(r), 4 * VT_HII_ROWS * i); }
  const scene: HiiScene = { lights, light: [], leaked: parts.map(p => p.leaked), regions, prims, rows, firstRow };
  scene.light = hiiLight(scene);
  return scene;
}
/** What the regions drawn from rows of their own do to the light near them, by system. */
function hiiLight({ leaked, regions }: Pick<HiiScene, 'leaked' | 'regions'>): HiiLight[] {
  return leaked.map((total, system) => {
    let near = 0, light = 0, reach = 0, n = 0;
    for (const r of regions) if (r.system === system) { near += r.share * r.near; light += r.share * r.scatters; reach += r.out; n++; }
    return { near: near / Math.max(total, 1), reach: reach / Math.max(n, 1), light };
  });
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

/** Hydrogen in a swept wall is a third of the front's radius times the cloud's 100 cm^-3, on the four fifths of the sky it covers. */
const WALL_TAU = 0.8 * 100 / 3;
/** How far a region's light goes on beyond it, pc: there it has fallen to the mean light of all of them (that of a slab lit
 *  from inside, L / 2 A), below which it is the smooth light of the disc's young stars. */
function lightReach(regions: Lit[]) {
  const of = new Map<number, { total: number; area: number }>();
  for (const o of regions) { const g = of.get(o.system) ?? { total: 0, area: 0 }; g.total += o.stars; g.area += o.stars * ((o.c.centre[0] * o.pc) ** 2 + (o.c.centre[1] * o.pc) ** 2); of.set(o.system, g); }
  return regions.map(r => { const g = of.get(r.system)!; return Math.min(700, Math.max(1.5 * hiiLit(r), 2 * Math.sqrt(r.stars * g.area / g.total / g.total))); });
}
/** No front of a mapped region goes beyond this radius, pc (hii_lit). */
const hiiLit = (r: Lit) => 1.3 * Math.min(2.6 * r.radius, 1.2 * r.rMax);
/** Share of the leaked photons that the thin gas takes within R pc: the layer's own spreading length is 1 kpc. */
const nearShare = (R: number) => 1 - Math.exp(-R / (1000 * DIG_REACH_KPC));
/** ... and of those the share that shows: hii_shine is soft at the region itself and caps the halo (HII_HALO_MAX); the rest stays in the wide layer. */
function haloKept(r: Lit, R: number, light: number) {
  const soft = (0.925 * hiiLit(r)) ** 2 / 4 + 1, n = 200;
  let all = 0, kept = 0;
  for (let k = 0; k < n; k++) {
    const d2 = ((k + 0.5) / n * R) ** 2, w = light * (1 - d2 / R ** 2) ** 2, x = w / (d2 + soft);
    all += w; kept += x / (1 + x / 20) * d2;
  }
  return kept / all;
}
/** Those photons over the layer's own there, times r^2 (pc^2). */
function* haloLight(regions: Lit[], reach: number[]): Generator<void, number[]> {
  const out: number[] = [];
  for (const [i, r] of regions.entries()) {
    yield;
    // The layer's photons a cubic pc at this place: what every region leaks, spread as spreadDig does it, over twice its height.
    let column = 0;
    for (const o of regions) if (o.system === r.system) column += leakedPhotons(o.c)
      * digKernel((((o.c.centre[0] - r.c.centre[0]) ** 2 + (o.c.centre[1] - r.c.centre[1]) ** 2) * r.pc ** 2) / 1e6, DIG_REACH_KPC) / 1e6;
    const R = reach[i]!;
    out.push(nearShare(R) * leakedPhotons(r.c) / (4 * Math.PI * R * 8 / 15) / (column / (2000 * DIG_HEIGHT_KPC)));
  }
  return out;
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
    this.scene = scene; this.built = 0; this.from = '';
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
    const seen = sc.regions.filter(r => r.row >= 0 && r.share > 0).map(r => {
      const e = eyes[r.system]!, c = r.c.centre;
      return { r, px: r.radius / r.pc / Math.max(pix * Math.hypot(c[0] - e[0], c[1] - e[1], c[2] - e[2]), 1e-12) };
    }).filter(s => s.px > SIZES[SIZES.length - 1]!.px).sort((a, b) => b.px - a.px);
    const room = new Map<number, number>(SIZES.map(s => [s.n, s.count])), want = new Map<Region, number>();
    for (const { r, px } of seen) for (const s of SIZES) {
      // A held map stays until its region is well below the size's threshold: no rebuilding back and forth.
      if (px < s.px * (r.slot?.n === s.n ? 0.7 : 1) || !room.get(s.n)) continue;
      room.set(s.n, room.get(s.n)! - 1); want.set(r, s.n); break;
    }
    const Q = this.device.queue, rowAt = (r: Region) => sc.firstRow + VT_HII_ROWS * r.row;
    const lost: Region[] = [];
    for (const s of this.slots) if (s.region && want.get(s.region) !== s.n) { lost.push(s.region); s.region.slot = null; s.region = null; }
    const jobs: Region[] = [];
    let crafted = 0, texels = 0;
    this.waiting = false;
    for (const [r, n] of want) if (!r.slot) {
      // One whose map only changes size is built at once: it is on screen already.
      if (texels + n * n > TEXELS_A_FRAME && !lost.includes(r)) { this.waiting = true; continue; }
      if (r.crafted && r.craft === undefined && n >= CRAFT_MIN_MAP) { if (crafted++ >= CRAFT_A_FRAME) continue; r.craft = this.craftOf(r); }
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
        giant: { ...xyz(cloud.giantAt), sigma: c.cloudPc }, more: { wide: cloud.wide, craft: at, spread: r.spread, plain: +!!c.plain } }, F, o);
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
