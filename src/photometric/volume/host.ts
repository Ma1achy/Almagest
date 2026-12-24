/**
 * Host of the sparse brick tree for the renderer (BRICKS.md sections 2, 6):
 * one scene tree per scene version (S1: one system in the world frame whose
 * components are the scene's galaxies, BRICKS 0.2), its gas maps, tables,
 * prims, pool, residency and fills, and the one bind group every consumer
 * reads the VolumeSampler through (group VT_GROUP, explicit layout).
 *
 * Per frame: residency for the display eye and the eyes predicted along the
 * camera velocity (6.2), new nodes and changed node words uploaded, dust
 * fills and the starlight on the dust (starlight.ts). Everything is encoded before
 * the march that reads it, so a content miss is a bug (gate 0).
 */
import { retire } from '../gpu/retired';
import { VT_BINDINGS, VT_FLOW_BINDINGS, VT_COMP_ROWS, VT_FRAME_BYTES, VT_NEB_FRAME_BYTES, VT_NEB_ROWS, VT_STATS_BYTES, VtStatsWord } from './bindings';
import { DIR_BLOCKS, DIR_ROWS, DUST_Q_PAH_DEFAULT, dustIrFluxScale, dustIrTable } from './dust-ir';
import { VT_FILL_COMP_FLOATS, type VtIsm, vtFillComp, vtFillData, vtFillRows, vtGasBlock, vtSolarLayer, vtSystemComps, vtSystemRows } from './fill-tables';
import { VtFill, type FillPieces } from './fill';
import { VtGasMaps } from './gas';
import { vtCellSize, vtLevel, vtRootLevel } from './lattice';
import { VT_COLOUR_ROWS, VT_EMPTY, VT_FRAME_ROWS, VT_GAS_BLOCK_ROWS, VT_EYE_ROWS, VT_NODE_WORDS, VT_SHELL_ROWS, VT_SYSTEM_FLOATS, VT_SYSTEM_ROWS, VtBandRows, VtFrameRow, VtFrameRows, VtNodeWord, VtPartRows, VtSysRows, VtSystemFloat } from './layout';
import type { FlowScene } from './flow';
import { VtPool, type VtPoolBudget } from './pool';
import { attachPrims, cavityPrim, cloudPrims, fineCentre, type VtPrimSource } from './prims';
import { VtResidency, discContent, type V3, type VtContent, type VtEye } from './residency';
import { VtTree } from './tree';
import { GasParams } from '../physics/dust/gas-rows';
import { KPC, TAU_V_PER_H } from '../physics/spectrum/domain';
import { localCavity } from '../subsystems/local-ism';
import { SUN_POSITION } from '../milky-way';
import type { VtPlace } from './placement';
import { type CarriedField } from './carried';
import { carriedContent, carriedKey, CarriedBricks, hangBricks } from './carried-gpu';
import { rayParts, unsound } from './sound';
import { originIn, placedFrame, systemAnchor, viewSystems } from './origin';
import type { Frame } from '../../core/frames';
import { sceneFrame } from '../scene/frames';
import type { GalaxyStructureContext } from '../subsystems/galaxy-field';
import { clusterPrims, placeCluster } from './cluster';
import { VtPrimKind } from './layout';
import { Starlight, type StarlightRegion, type StarlightScene, eyeRows, mappedStars, starlightBudget } from './starlight';
import { breath, inSlices } from '../slices';
import { hiiFrameRow, hiiSceneSteps, HII_TABLE_ROWS, VtHii, type HiiScene } from './hii-gpu';
import { sumOn, VtSum, type SumRegion } from './hii-sum';
import { pnGalaxy, PN_TABLE_ROWS, VtPn } from './pn-gpu';
import { VtTiles } from './tiles';
import { shellScene, VtShells } from './remnant-gpu';
import { SHELLS_MAX } from './remnants';
import { reviveGas } from './revive';
import type { AnalyticDiscGas } from '../physics/gas/gas-field';

/** Where the numbers of a galaxy's gas parameters stand; warm: rms height of warm HI in the first radial row. */
const AT = { rMin: GasParams.float('geom', 'rMin'), lnSpan: GasParams.float('geom', 'lnSpan'), lifted: GasParams.float('misc', 'lifted'), warm: GasParams.float('profile') + 2,
  count: GasParams.float('clouds', 'count'), near: GasParams.float('clouds', 'near') } as const;
const rgb = (c: ArrayLike<number>) => ({ r: c[0]!, g: c[1]!, b: c[2]! });

/**
 * Content levels. The sampler reads the gas maps directly (ruling 2), so the
 * bricks hold only the smooth halo, the nebular channels and the node bounds:
 * coarse content measured as accurate as deep content on every spec
 * sightline (abl-cap0-r5) with 15x fewer slots.
 */
export const VT_CONTENT_CAP = 0;
/** Prefetch horizon (s) of the predicted eyes along the camera velocity (6.2). */
export const VT_PREDICT_S = [0.25, 0.5, 1.0] as const;
export const VT_BUDGET: VtPoolBudget = { dustSlots: 768 };
const MAX_NODES = 65536;

export interface VtDebugNode { lo: V3; edge: number; level: number; missing: boolean }
export interface VtGalaxy { ctx: GalaxyStructureContext; place: VtPlace; carried?: CarriedField }
/** What the picture's three channels see of one galaxy, at its own redshift (renderer.ts galaxyBands). */
export interface GalaxyBands {
  /** Extinction over tau_V, single-scattering albedo and asymmetry. */
  k: readonly number[]; albedo: readonly number[]; g: readonly number[];
  /** 21 cm light of one hydrogen atom (spectra.ts hydrogenLineFlux). */
  hydrogenLine: readonly number[];
  /** The compiled band tables: the display's, then each supplementary filter's. */
  tables: readonly Float32Array[];
  /** For each of those, the colours of the nebular line groups and of young stars (spectra.ts nebularGroupLight). */
  nebula: readonly Float32Array[];
}
/** Galaxies one scene holds. */
export const MAX_SYSTEMS = 4;
export interface VtSceneInput {
  /** Changes whenever any input below changes (scene version). */
  key: string;
  galaxies: VtGalaxy[];
  catalogue?: { splats: Float32Array; count: number };
  /** kpc per world unit of the scene. */
  kpcPerUnit: number;
  /** The compiled VolumetricUniform (all floats). */
  vol: Float32Array;
  ism: VtIsm;
}

/**
 * The volumetric uniform a tree is built from: with the dust's own strength
 * (float 3) whatever the display's dust switch says. The switch acts per frame
 * (writeFrame), so it never rebuilds the tree.
 */
export function vtSceneVolume(vol: Float32Array, dust: number): Float32Array {
  const out = vol.slice();
  out[3] = Math.max(dust, 0);
  return out;
}

/** Explicit layout of group VT_GROUP. */
export function vtBindGroupLayout(device: GPUDevice): GPUBindGroupLayout {
  const C = GPUShaderStage.COMPUTE, B = VT_BINDINGS;
  const ro = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: C, buffer: { type: 'read-only-storage' } });
  const un = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: C, buffer: { type: 'uniform' } });
  const t3 = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: C, texture: { viewDimension: '3d' } });
  return device.createBindGroupLayout({ label: 'vt group', entries: [
    ro(B.systems), ro(B.nodes), ro(B.prims), ro(B.tables), un(B.comp), un(B.frame),
    t3(B.c1), t3(B.gamerLut), t3(B.tiles),
    { binding: B.sampler, visibility: C, sampler: { type: 'filtering' } },
    { binding: B.stats, visibility: C, buffer: { type: 'storage' } },
    un(B.neb), un(B.nebFrame), un(B.dustIr),
    { binding: B.gas, visibility: C, texture: { viewDimension: '2d-array' } },
    { binding: B.hii, visibility: C, texture: { viewDimension: '2d-array' } }, { binding: B.shell, visibility: C, texture: { viewDimension: '2d' } },
    { binding: B.gasSampler, visibility: C, sampler: { type: 'filtering' } },
    un(VT_FLOW_BINDINGS.flows), t3(VT_FLOW_BINDINGS.texture),
    { binding: VT_FLOW_BINDINGS.map, visibility: C, texture: { viewDimension: '3d', sampleType: 'uint' } },
    { binding: VT_FLOW_BINDINGS.sampler, visibility: C, sampler: { type: 'filtering' } },
  ] });
}

/** Union of the components' disc content in the system (world) frame, plus the halo ellipsoid. */
function sceneContent(parts: { content: VtContent; R: number[]; s: number; c: V3 }[], halo: { c: V3; r: number; z: number } | null, cap: number): VtContent {
  const toCanon = (p: (typeof parts)[number], lo: V3, e: number): { lo: V3; e: number } => {
    const h = e / 2, mid = [lo[0] + h, lo[1] + h, lo[2] + h];
    const q = [0, 1, 2].map(r => (p.R[3 * r]! * (mid[0]! - p.c[0]) + p.R[3 * r + 1]! * (mid[1]! - p.c[1]) + p.R[3 * r + 2]! * (mid[2]! - p.c[2])) / p.s);
    const ext = [0, 1, 2].map(r => (Math.abs(p.R[3 * r]!) + Math.abs(p.R[3 * r + 1]!) + Math.abs(p.R[3 * r + 2]!)) * h / p.s);
    const m = Math.max(...ext);
    return { lo: [q[0]! - m, q[1]! - m, q[2]! - m], e: 2 * m };
  };
  const inHalo = (lo: V3, e: number) => {
    if (!halo) return false;
    const d = [0, 1, 2].map(k => Math.max(lo[k]! - halo.c[k]!, 0, halo.c[k]! - lo[k]! - e));
    return (d[0]! * d[0]! + d[1]! * d[1]!) / (halo.r * halo.r) + d[2]! * d[2]! / (halo.z * halo.z) < 1;
  };
  return {
    holds: (lo, e) => inHalo(lo, e) || parts.some(p => { const b = toCanon(p, lo, e); return p.content.holds(b.lo, b.e); }),
    level: (lo, e) => Math.min(cap, Math.max(-64, ...parts.map(p => { const b = toCanon(p, lo, e); return p.content.holds(b.lo, b.e) ? p.content.level(b.lo, b.e) : -64; }))),
    full: () => parts.length > 1,
  };
}

/** Gas in the disc, Msun: its profiles over the plane. */
function gasMass(gas: AnalyticDiscGas): number {
  const { profiles, maxR } = gas.tables, n = 256;
  let m = 0;
  for (let i = 0; i < n; i++) {
    const r = maxR * (i + .5) / n;
    m += (profiles.sigmaHI(r) + profiles.sigmaH2(r)) * r;
  }
  return m * 2 * Math.PI * 1e6 * maxR / n;
}

interface VtScene {
  key: string; hii: HiiScene;
  tree: VtTree; pool: VtPool; res: VtResidency; fill: VtFill; gas: VtGasMaps;
  content: VtContent[]; prims: VtPrimSource[][];
  /** The prims that do not depend on the view; planetary nebulae join them (pn-gpu.ts). */
  fixed: VtPrimSource[][];
  /** The catalogue the cluster prims index. */
  records?: Float32Array;
  fillData: GPUBuffer; kpcPerUnit: number; light: StarlightScene;
  /** Gas mass of each galaxy, relative (its share of the dust where galaxies overlap). */
  gasMass: number[];
  eyeRow: number; bandsKey: string; tableKey: string; primsAt: number; maxLevel: number;
  /** The scene's frame, each galaxy's in it, and where they are placed. */
  frame: Frame; frames: Frame[]; places: VtPlace[]; tables: Float32Array;
  /** Group VT_GROUP for the march (origin-relative transforms) and for the fills (the tree's own). */
  bg?: GPUBindGroup; fillBg?: GPUBindGroup;
  carried: CarriedBricks | null;
  /** Writes this scene's rows into the buffers every scene shares. Only for the scene that is shown. */
  commit: () => void;
}

export class VtHost {
  readonly layout: GPUBindGroupLayout;
  private systems: GPUBuffer; private viewSystems: GPUBuffer; private nodes: GPUBuffer; private prims: GPUBuffer; private tables: GPUBuffer;
  private comp: GPUBuffer; private frame: GPUBuffer; private stats: GPUBuffer; private neb: GPUBuffer; private nebFrame: GPUBuffer;
  private dustIr: GPUBuffer; private dustIrAll: GPUBuffer;
  private sampler: GPUSampler; private gasSampler: GPUSampler;
  private starlight: Starlight;
  private readonly hii: VtHii;
  private readonly sum: VtSum;
  private sumRegions: SumRegion[] = [];
  /** Remnants and wind shells, planetary nebulae, and the texture of small 3d tiles. */
  private readonly shells: VtShells;
  private readonly pn: VtPn;
  private readonly tiles: VtTiles;
  private tilesAt = -1;
  /** Colours of the regions' lines and stars (VtSysRow.colour): 4 band tables of each galaxy. */
  private coloursAll: GPUBuffer;
  private scene: VtScene | null = null;
  /** A scene with no gas-bearing galaxy: no tree (the march walks nothing). */
  private emptyKey = '';
  private building = '';
  /** Fill jobs encoded for the current scene (the march's mean restarts when content changes). */
  private fills = 0;
  private frameIndex = 0;
  /** The camera origin (scene units, doubles). */
  private origin: V3 = [0, 0, 0];
  private flatMaps: GPUTexture;
  private flatAtlas: GPUTexture;
  private lastIr = '';
  private irBlocks = 0;
  private irSystems = 0;
  private tableRows = new Float32Array(4 * VT_FRAME_ROWS);
  /** Exact footprint-banded GAMER LUT upper bounds [all4, 1band, 2bands, 3bands] in vt_tables[0]. Fail closed until LUT arrives. */
  private gamerBounds: [number, number, number, number] = [1e30, 1e30, 1e30, 1e30];
  setGamerBounds(b: readonly [number, number, number, number]) { this.gamerBounds = [b[0], b[1], b[2], b[3]]; }
  /** CPU-side misses: content a view wanted that could not get a brick (with the GPU counter: contentMiss). */
  get missed(): number { return this.scene?.res.missed ?? 0; }
  readonly ready: Promise<void>;
  /** Called when a scene finishes building (the viewer redraws). */
  onReady?: () => void;

  /** Which stored flows the nodes and the bind group hold (FlowScene.version, FlowLibrary.version). */
  private flowsAt = -1;
  private libraryAt = -1;

  constructor(private device: GPUDevice, private lut: GPUTexture, private wisp: GPUTextureView, private wispSampler: GPUSampler, private flows: FlowScene, march: (layout: GPUBindGroupLayout) => Promise<void> = async () => {}) {
    flows.holds = f => this.flowSystem(f) >= 0;
    const S = GPUBufferUsage.STORAGE, CD = GPUBufferUsage.COPY_DST, U = GPUBufferUsage.UNIFORM, CS = GPUBufferUsage.COPY_SRC;
    const buf = (label: string, size: number, usage: number) => device.createBuffer({ label, size, usage });
    this.layout = vtBindGroupLayout(device);
    this.systems = buf('vt systems', 256 * 4, S | CD);
    this.viewSystems = buf('vt systems (view)', 256 * 4, S | CD);
    this.nodes = buf('vt nodes', MAX_NODES * VT_NODE_WORDS * 4, S | CD | CS);
    this.prims = buf('vt prims', 96 * 4096, S | CD);
    this.tables = buf('vt tables', 16 * (VT_FRAME_ROWS + MAX_SYSTEMS * (VT_SYSTEM_ROWS + VT_EYE_ROWS + VT_GAS_BLOCK_ROWS) + HII_TABLE_ROWS + VT_SHELL_ROWS * 2 * SHELLS_MAX + PN_TABLE_ROWS), S | CD | CS);
    // First in the queue: nothing of a galaxy shows without it.
    const marched = march(this.layout);
    this.hii = new VtHii(device, this.layout);
    this.tiles = new VtTiles(device);
    this.sum = new VtSum(device, this.layout, this.tiles);
    this.shells = new VtShells(device, this.layout);
    this.pn = new VtPn(device, this.tiles);
    this.pn.onMap = () => { this.fills++; this.onReady?.(); };
    this.comp = buf('vt comp', 16 * VT_COMP_ROWS, U | CD);
    this.frame = buf('vt frame', VT_FRAME_BYTES, U | CD);
    this.stats = buf('vt stats', VT_STATS_BYTES, S | CD | CS);
    this.neb = buf('vt neb', 16 * VT_NEB_ROWS, U | CD);
    this.nebFrame = buf('vt neb frame', VT_NEB_FRAME_BYTES, U | CD);
    this.dustIr = buf('vt dust ir', MAX_SYSTEMS * DIR_BLOCKS * 16 * DIR_ROWS, U | CD);
    this.dustIrAll = buf('vt dust ir blocks', MAX_SYSTEMS * 4 * 16 * DIR_ROWS, CS | CD);
    this.coloursAll = buf('vt nebula colours', MAX_SYSTEMS * 4 * 16 * VT_COLOUR_ROWS, CS | CD);
    this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.gasSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'repeat' });
    this.flatMaps = device.createTexture({ size: [1, 1, 2], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING });
    this.flatAtlas = device.createTexture({ size: [1, 1, 1], dimension: '3d', format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC });
    this.starlight = new Starlight(device, this.layout);
    this.ready = Promise.all([marched, this.starlight.ready, this.hii.ready, this.sum.ready, this.shells.ready, this.tiles.ready]).then(() => undefined);
  }

  private built: Promise<void> = Promise.resolve();
  /** Resolves when the scene last passed to setScene is built (or superseded). */
  async whenBuilt(): Promise<void> {
    for (;;) {
      const b = this.built;
      await b;
      if (b === this.built) return;
    }
  }

  /** The scene is built and its pinned set filled: the march reads the tree. */
  get active(): boolean { return this.scene !== null || this.emptyKey !== ''; }
  /** A scene is being built, or could not be: drawing again shows nothing new until onReady. */
  get awaiting(): boolean { return this.building !== this.sceneKey; }
  get sceneKey(): string { return this.scene?.key ?? this.emptyKey; }
  /** Built and lit: what a converged capture waits for. */
  get settled(): boolean { return this.active && this.building === this.sceneKey && !this.sum.busy && !this.hii.waiting && !this.shells.waiting && !this.pn.pending; }
  /** Changes whenever what the march reads changes (scene, filled bricks). */
  get version(): string { return `${this.sceneKey}|${this.again}.${this.fills}${this.flows.active ? `|${this.flows.version}` : ''}`; }

  /** Start building a scene version (asynchronous: the gas maps); the previous one renders until it is ready. */
  setScene(inp: VtSceneInput): void {
    if (inp.key === this.building) return;
    this.building = inp.key;
    this.input = inp;
    // Cluster prims name catalogue records, whose light the march reads from
    // the current catalogue's packets. Until the new tree is ready the old
    // prims would shine with other records' light: leave them out.
    const old = this.scene;
    if (old && old.records !== inp.catalogue?.splats) {
      const others = (l: VtPrimSource[]) => l.filter(p => p.kind !== VtPrimKind.CLUSTER);
      old.prims = old.prims.map(others);
      old.fixed = old.fixed.map(others);
      old.primsAt = -1;
    }
    this.built = this.build(inp).then(sc => {
      if (this.building !== inp.key) { if (sc) this.destroyScene(sc); return; }
      if (this.scene) this.destroyScene(this.scene);
      // Builds overlap and can finish out of order, and the previous scene
      // renders meanwhile: the shared buffers change with the swap, not before.
      sc?.commit();
      this.scene = sc;
      this.failed = null;
      this.emptyKey = sc ? '' : inp.key;
      this.fills = 0;
      this.onReady?.();
    }).catch(e => { if (this.building === inp.key) this.failed = `the scene was not built: ${e}`; console.error('vt scene build failed', e); });
    (globalThis as { __vtReady?: boolean }).__vtReady = false;
  }

  private input: VtSceneInput | null = null;
  private again = 0;
  /** Bricks, maps and tables recorded as filled were not: build the scene anew. The old one is drawn until then. */
  forget(): void {
    if (this.scene) this.scene.tableKey = this.scene.bandsKey = '';
    this.again++;
    if (!this.input) return;
    this.building = '';
    this.setScene(this.input);
  }

  private async build(inp: VtSceneInput): Promise<VtScene | null> {
    const dev = this.device, Q = dev.queue;
    await this.ready;
    const found = inp.galaxies.filter(g => g.ctx.gas).slice(0, MAX_SYSTEMS);
    // Gas-free galaxies (no equilibrium gas profiles) have no dust source in the tree.
    if (!found.length) return null;
    const gals = found.map(g => ({ ...g, ctx: reviveGas(g.ctx) }));
    await breath();
    const gas = await VtGasMaps.build(dev, gals.map(g => ({ gas: g.ctx.gas!, ctx: g.ctx })), 512);

    const vol = inp.vol, k = inp.kpcPerUnit;
    const ss = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
    // The halo ellipsoid (dust-volume-common halo_extent), centred on u_vol ambient_cfg.
    const haloR = Math.max(vol[35] ?? 0, 4.8), haloZ = 1.15 + 1.10 * ss((vol[39] ?? 0) / .04);
    const haloC: V3 = [vol[36] ?? 0, vol[37] ?? 0, vol[38] ?? 0];
    const comps = new Float32Array(VT_FILL_COMP_FLOATS * gals.length);
    const parts: { content: VtContent; R: number[]; s: number; c: V3 }[] = [];
    let half = 0;
    gals.forEach((g, i) => {
      const c = g.place;
      vtFillComp(comps, i, { rotation: c.rotation, scale: c.scale, centre: c.centre, layer: i, primary: i === 0 });
      const P = gas.layers[i]!.params, rMax = g.ctx.gas!.tables.maxR / g.ctx.gas!.tables.kpcPerUnit;
      const rowAt = (r: number) => {
        const u = Math.log(Math.max(r, 1e-9) / P[AT.rMin]!) / P[AT.lnSpan]!, x = Math.min(Math.max(u * 64 - .5, 0), 63);
        const j = Math.min(Math.floor(x), 62), f = x - j;
        return P[AT.warm + 8 * j]! + f * (P[AT.warm + 8 * (j + 1)]! - P[AT.warm + 8 * j]!);
      };
      parts.push({ R: c.rotation, s: c.scale, c: c.centre, content: discContent({
        rMin: P[AT.rMin]!, lnSpan: P[AT.lnSpan]!, nR: 512, nPhi: 512, rMax, heights: r => ({ warm: rowAt(r), lifted: P[AT.lifted]! }),
        haloZ: Math.max(8 * P[AT.lifted]!, 0.05), haloR: 0, midplane: (r0, r1) => gas.midplaneRange(i, r0, r1), coarse: -64 }) });
      half = Math.max(half, Math.hypot(c.centre[0], c.centre[1]) + rMax * c.scale);
    });
    half = Math.max(half, haloR + Math.hypot(haloC[0], haloC[1]));
    const zHalf = Math.max(haloZ + Math.abs(haloC[2]), ...parts.map(p => Math.abs(p.c[2]) + 0.6 * p.s));
    const tree = new VtTree(), maxLevel = 10;
    const carried = CarriedBricks.of(gals.map(g => g.carried));
    const eyeRow = VT_FRAME_ROWS + VT_SYSTEM_ROWS * gals.length;
    const gasRow = eyeRow + VT_EYE_ROWS * gals.length;
    const hiiRow = gasRow + VT_GAS_BLOCK_ROWS * gals.length;
    // Over a second of work for a large spiral: in slices.
    const hii = await inSlices(hiiSceneSteps(gals.map((g, i) => ({ ctx: g.ctx, kept: gas.layers[i]!.kept })), hiiRow));
    await breath();
    const shellRow = hiiRow + HII_TABLE_ROWS, shells = shellScene(gals.map(g => g.ctx), shellRow), pnRow = shellRow + shells.rows.length / 4;
    const pn = gals.map(g => pnGalaxy(g.ctx));
    await breath();
    const tables = new Float32Array(4 * pnRow);
    tables.set(shells.rows, 4 * shellRow);
    tables.set(hii.rows, 4 * hiiRow);
    const prims: VtPrimSource[][] = [];
    const content: VtContent[] = [];
    const clusters = inp.catalogue ? clusterPrims(inp.catalogue.splats, inp.catalogue.count) : [];
    const identity = [1,0,0,0,1,0,0,0,1];
    const fills = gals.map(({ctx,place}, i) => {
      const {rotation:R, scale, centre} = place;
      const rotate = (v: number[]) => [0,1,2].map(j =>
        R[3*j]! * v[0]! + R[3*j+1]! * v[1]! + R[3*j+2]! * v[2]!) as V3;
      const transform = (v:V3) => rotate(v.map((x,j)=>(x-centre[j]!)/scale));
      const single = gals.length === 1;
      const own = gals[i]!.carried;
      const radius = Math.max(single ? half : Math.max(4.8,ctx.gas!.tables.maxR / ctx.gas!.tables.kpcPerUnit), ...own ? [...own.lo, ...own.hi].map(Math.abs) : []);
      const height = own ? Math.max(single ? zHalf : 2.25, Math.abs(own.lo[2]), Math.abs(own.hi[2])) : single ? zHalf : 2.25;
      const hc: V3 = single ? haloC : [0,0,0];
      const hr = single ? haloR : 4.8;
      const rootLevel = vtRootLevel(radius);
      const tableRow = VT_FRAME_ROWS + VT_SYSTEM_ROWS*i;
      const layer = gas.layers[i]!;
      const comp = new Float32Array(VT_FILL_COMP_FLOATS);
      vtFillComp(comp,0,{rotation:identity, scale:1, centre:[0,0,0], layer:i, primary:true});
      const sysRows = vtSystemRows({ctx,ism:inp.ism,lutReady:true,gasParams:layer.params,localPerWorld:1/scale,
        rootLevel,maxLevel,halo:{z:hc[2],height:.78,r:hr,zExt:inp.ism.softHaloEdge===false?-haloZ:haloZ}});
      if (own) comp[VtPartRows.float('geom', 'amplitude')] = own.left;
      if (ctx.gasFree) comp[VtPartRows.float('geom', 'amplitude')] = 0;
      vtSystemComps(sysRows,comp,l=>gasRow+VT_GAS_BLOCK_ROWS*l);
      const lit=hii.light[i]!;
      VtSysRows.writeSome({ hii: { near: lit.near, reach: lit.reach/(1000*ctx.gas!.kpcPerUnit), light: lit.light } }, sysRows);
      tables.set(sysRows,4*tableRow);
      tables.set(vtGasBlock(layer.params,layer.hydrogen),4*(gasRow+VT_GAS_BLOCK_ROWS*i));
      tree.addSystem({rotation:R,scale,translation:transform([0,0,0]),aabbLo:[-radius,-radius,-height],
        aabbHi:[radius,radius,height],rootLevel,maxLevel,kpcPerUnit:k,tableRow,eyeRow:eyeRow+i*VT_EYE_ROWS,...own && {key:carriedKey(i,own)}});
      if (own) { hangBricks(tree, i, own, carried!.first[i]!, {c:hc,r:hr,z:haloZ}); content.push(carriedContent(own, {c:hc,r:hr,z:haloZ})); }
      else content.push(ctx.gasFree ? sceneContent([],null,-1) : sceneContent([{content:parts[i]!.content,R:identity,c:[0,0,0],s:1}],{c:hc,r:hr,z:haloZ},single?VT_CONTENT_CAP:-1));
      const list:VtPrimSource[]=[];
      const solar = vtSolarLayer(ctx);
      if (solar && single) {
        const cav=cavityPrim(localCavity(k,inp.ism.localIsm??0,inp.ism.localBubble),solar);
        if(cav)list.push(cav);
        list.push(...cloudPrims(layer.clouds,layer.params[AT.count]!,cav?[...SUN_POSITION] as V3:null,layer.params[AT.near]!));
      }
      for(const q of clusters){
        if(Math.min(gals.length-1,q.params![2]!)===i)list.push(placeCluster(q,place));
      }
      list.push(...hii.prims[i]!);
      list.push(...shells.prims.filter(q => q.params![3] === i));
      prims.push(list);
      const rows=vtFillRows({ctx,ism:inp.ism,halo:{strength:vol[3]??0,centre:hc,agn:vol[39]??0,
        cone:[vol[24]??0,vol[25]??0,vol[26]??1,vol[27]??1],bound:hr},wisp:{frequency:.34,on:true}});
      return {rows,comps:comp};
    });
    const packed = vtFillData(fills,gals.map((_,i)=>gas.layers[i]!.params));
    const fillData = dev.createBuffer({label:'vt fill data',size:packed.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
    Q.writeBuffer(fillData,0,packed as Float32Array<ArrayBuffer>);
    const pool = new VtPool(dev, VT_BUDGET);
    const res = new VtResidency(tree, pool, maxLevel);
    const fill = new VtFill(dev, pool);
    await fill.ready;
    // The stars' light through the mean dust, before the scene is shown.
    const regions: StarlightRegion[] = [], lit: VtPrimSource[] = [];
    prims.forEach((list, system) => { for (const q of list) if (q.kind === VtPrimKind.CLUSTER) {
      lit.push(q);
      regions.push({ row: q.params![1]!, system, centre: q.centre, sigma: q.rows!.reduce((t, r) => t * Math.hypot(...r), 1) ** (-1 / 3) });
    } });
    const budget = starlightBudget(inp.catalogue?.splats ?? new Float32Array(0), inp.catalogue?.count ?? 0, gals.length, gals.map(g => mappedStars(g.ctx)));
    const light = await this.starlight.fill(gals, inp.catalogue, gas, budget, regions, () => this.building !== inp.key, !this.scene);
    if (!light) { pool.destroy(); fill.destroy(); gas.destroy(); fillData.destroy(); return null; }
    // The march's region_glow reads the dust and the heating light from the prim.
    light.glow.forEach((g, i) => { lit[i]!.params!.splice(2, 2, g.kappa, g.heat); lit[i]!.params2 = [regions[i]!.system, g.reach2, 0, 0]; });
    const commit = () => {
      Q.writeBuffer(this.tables, 0, tables);
      this.hii.setScene(hii);
      this.sum.reset(); this.sumRegions = this.hii.sumRegions();
      this.shells.setScene(shells);
      this.pn.setScene(pn, pnRow);
      Q.writeBuffer(this.systems, 0, tree.systemBuffer() as Float32Array<ArrayBuffer>);
      Q.writeBuffer(this.stats, 0, new Uint32Array(VT_STATS_BYTES / 4));
      this.writeOrigin(scene);
    };
    const frame = sceneFrame(k);
    const places = gals.map(g => g.place);
    const scene: VtScene = { key: inp.key, records: inp.catalogue?.splats, frame, places, tables, hii, frames: places.map((p, i) => placedFrame(frame, p, `scene/${i}`)), tree, pool, res, fill, gas, content, prims, fixed: prims, fillData, kpcPerUnit: k, light,
      gasMass: gals.map(g => gasMass(g.ctx.gas!)), eyeRow, bandsKey: '', tableKey: '', primsAt: -1, maxLevel, commit, carried };
    return scene;
  }

  /**
   * Move the camera origin. Only the march's transforms and the anchor rows
   * change: no tree, table, page or key depends on the origin.
   */
  setOrigin(origin: V3) {
    this.lost = unsound({ 'camera origin': origin });
    if (this.lost) return;
    if (origin.every((x, i) => x === this.origin[i])) return;
    this.origin = [...origin];
    if (this.scene) this.writeOrigin(this.scene);
  }
  private writeOrigin(sc: VtScene) {
    const Q = this.device.queue, local = sc.frames.map(f => originIn(sc.frame, f, this.origin));
    this.misplaced = unsound(Object.fromEntries(sc.places.flatMap((p, i) => [
      [`place of galaxy ${i} from the camera`, p.centre.map((c, k) => c - this.origin[k]!)], [`camera in the frame of galaxy ${i}`, local[i]!]])));
    if (this.misplaced) return;
    Q.writeBuffer(this.viewSystems, 0, viewSystems(sc.tree.systemBuffer().subarray(0, sc.places.length * VT_SYSTEM_FLOATS), sc.places, local, this.origin) as Float32Array<ArrayBuffer>);
    local.forEach((l, i) => {
      Q.writeBuffer(this.tables, VtFrameRows.byte(2 * i, 'places'), Float32Array.of(...l, 0, ...fineCentre(l)[0]!, 0));
      const row = VT_FRAME_ROWS + VT_SYSTEM_ROWS * i;
      const anchor = systemAnchor(sc.tables.subarray(4 * row, 4 * (row + VT_SYSTEM_ROWS)), l);
      Q.writeBuffer(this.tables, VtSysRows.byte(row, 'anchor'), anchor as Float32Array<ArrayBuffer>);
    });
  }

  private destroyScene(sc: VtScene) {
    sc.pool.destroy(); sc.fill.destroy(); sc.gas.destroy(); sc.fillData.destroy(); sc.light.destroy();
  }

  /**
   * What the picture's bands see of each galaxy (its band rows), and the frame rows: the bounds over all of them.
   * `light` holds the multiple-scattering factor and boost.
   */
  writeFrame(galaxies: readonly GalaxyBands[], dustOn: number, light: { fMs: number; boost: number }, stepK = 0) {
    const Q = this.device.queue, sc = this.scene, n = sc?.content.length ?? 0;
    const seen = Array.from({ length: Math.max(n, 1) }, (_, i) => galaxies[Math.min(i, galaxies.length - 1)]!);
    const r = this.tableRows, over = (f: (...x: number[]) => number) => [0, 1, 2].map((c) => f(...seen.map((g) => g.k[c]!)));
    r.fill(0);
    const [all, one, two, three] = this.gamerBounds;
    VtFrameRows.writeSome({ gamer: { all, one, two, three }, steps: { least: stepK, hydrogen: seen.some((g) => g.hydrogenLine.some((x) => x > 0)) ? 1 : 0 },
      extLeast: rgb(over(Math.min)), extMost: rgb(over(Math.max)), ...sc?.hii.regions.length ? { regions: hiiFrameRow(sc.hii) } : {} }, r);
    Q.writeBuffer(this.tables, 0, r as Float32Array<ArrayBuffer>, 0, 4 * VtFrameRow.places);
    if (!sc) return;
    // Line light per hydrogen atom, times the atoms of one unit of dust depth over a world unit squared.
    const atoms = (KPC * sc.kpcPerUnit) ** 2 / TAU_V_PER_H;
    seen.forEach((g, i) => {
      const row = VT_FRAME_ROWS + VT_SYSTEM_ROWS * i;
      Q.writeBuffer(this.tables, VtSysRows.byte(row, 'bands'), VtBandRows.patch({
        ext: { ...rgb(g.k), dust: dustOn }, albedo: { ...rgb(g.albedo), more: light.fMs }, phase: rgb(g.g),
        warm: { none: 0, power: dustIrFluxScale(sc.kpcPerUnit), pah: DUST_Q_PAH_DEFAULT, on: dustOn > 0 ? 1 : 0 },
        line: { boost: light.boost, ...rgb(g.hydrogenLine.map((x) => x * atoms)) } }).data);
      Q.writeBuffer(this.tables, VtSysRows.byte(row, 'colour'), g.nebula[0] as Float32Array<ArrayBuffer>);
    });
  }

  /** The dust IR rows of each galaxy: of the display's band table (block 0) and of each supplementary filter's. */
  setLuts(galaxies: readonly GalaxyBands[], key: string) {
    if (key === this.lastIr) return;
    this.lastIr = key;
    this.irBlocks = Math.min(galaxies[0]!.tables.length, 4);
    this.irSystems = Math.min(galaxies.length, MAX_SYSTEMS);
    const row = 16 * DIR_ROWS;
    galaxies.slice(0, MAX_SYSTEMS).forEach((g, s) => g.nebula.slice(0, 4).forEach((c, i) =>
      this.device.queue.writeBuffer(this.coloursAll, (4 * s + i) * 16 * VT_COLOUR_ROWS, c as Float32Array<ArrayBuffer>)));
    galaxies.slice(0, MAX_SYSTEMS).forEach((g, s) => g.tables.slice(0, 4).forEach((t, i) => {
      const rows = dustIrTable(t) as Float32Array<ArrayBuffer>, at = DIR_BLOCKS * s * row;
      // The single-filter case never changes blocks inside a submission.
      if (this.irBlocks === 1) { this.device.queue.writeBuffer(this.dustIr, at, rows); return; }
      this.device.queue.writeBuffer(this.dustIrAll, (4 * s + i) * row, rows);
      this.device.queue.writeBuffer(this.dustIr, at + (i + 1) * row, rows);
    }));
  }

  /** The rows l_nebula reads, for a march that carries several layers: those of every galaxy, one after another. */
  copyNebula(enc: GPUCommandEncoder, block: number, to: GPUBuffer, at: number) {
    const bytes = 16 * VT_COLOUR_ROWS;
    for (let s = 0; s < MAX_SYSTEMS; s++) enc.copyBufferToBuffer(this.coloursAll, (4 * s + Math.min(block, Math.max(this.irBlocks, 1) - 1)) * bytes, to, at + s * bytes, bytes);
  }

  /** Select the dust IR rows of band table `block` for the marches encoded next. */
  selectIr(enc: GPUCommandEncoder, block: number) {
    if (this.irBlocks <= 1) return;
    const row = 16 * DIR_ROWS;
    for (let s = 0; s < this.irSystems; s++)
      enc.copyBufferToBuffer(this.dustIrAll, (4 * s + Math.min(block, this.irBlocks - 1)) * row, this.dustIr, DIR_BLOCKS * s * row, row);
    const colours = 16 * VT_COLOUR_ROWS;
    for (let s = 0; s < this.irSystems; s++)
      enc.copyBufferToBuffer(this.coloursAll, (4 * s + Math.min(block, this.irBlocks - 1)) * colours, this.tables, VtSysRows.byte(VT_FRAME_ROWS + VT_SYSTEM_ROWS * s, 'colour'), colours);
  }

  /**
   * Residency and fills for this frame (encoded before the march). `eye` is
   * the display eye (world), `ahead` and `half` where it looks and the angle to
   * the frame's corners, `velocity` world units per second, `pix` the
   * footprint per unit distance, `sinceS` seconds since the last frame (Infinity: none).
   */
  encode(enc: GPUCommandEncoder, eye: V3, ahead: V3, half: number, velocity: V3, pix: number, sinceS: number, flagsCount = false, obs: ArrayLike<number> | null = null, by?: FillPieces) {
    const sc = this.scene;
    const f = new Uint32Array(12), ff = new Float32Array(f.buffer);
    ff[4] = pix; ff[5] = 1e-7;
    f[8] = 1; f[9] = this.frameIndex; f[10] = sc?.content.length ?? 0; f[11] = flagsCount ? 0x80000000 : 0;
    // A camera that is nowhere sees no galaxies: rays from it have no end.
    const bad = this.lost ?? this.misplaced ?? unsound({ eye, 'camera velocity': velocity, 'pixel size': [pix], ...(obs && rayParts(obs)) });
    if (bad) { f[10] = 0; ff[4] = 1; }
    if (bad && bad !== this.refused) console.error(`vt: no galaxies drawn, ${bad}`);
    this.refused = bad;
    this.device.queue.writeBuffer(this.frame, 0, f);
    if (bad) return;
    if (this.frameIndex % 120 === 119) void this.watch();
    if (!sc) { (globalThis as { __vtReady?: boolean }).__vtReady = this.settled; return; }
    const frame = ++this.frameIndex;
    const eyes: VtEye[] = [{ eye, pix }];
    for (const t of VT_PREDICT_S) eyes.push({ eye: [eye[0] + velocity[0] * t, eye[1] + velocity[1] * t, eye[2] + velocity[2] * t], pix });
    const jobs = sc.content.flatMap((c,i)=>{
      const m=sc.tree.systems[i]!;
      const local=eyes.map(e=>({...e,eye:[0,1,2].map(j=>m[j]!*e.eye[0]+m[j+4]!*e.eye[1]+m[j+8]!*e.eye[2]+m[j+12]!) as V3}));
      return sc.res.select(i,c,local,{frame});
    });
    this.upload(sc);
    const at = sc.tree.systems.map(m => [0, 1, 2].map(j => m[j]! * eye[0] + m[j + 4]! * eye[1] + m[j + 8]! * eye[2] + m[j + 12]!) as V3);
    const maps = this.hii.encode(enc, this.bindGroup()!, this.tables, at, pix);
    this.fills += maps;
    // What is made here goes alone: each kind has a most a frame, and together with a march they would not fit.
    if (maps) by?.cut(0);
    if (this.hii.measured) { this.hii.measured = false; this.sumRegions = this.hii.sumRegions(); }
    if (this.sum.encode(enc, this.bindGroup()!, sc.tree, this.tables, sumOn() ? this.sumRegions : [],
      (centre, system) => pix * Math.hypot(...at[system]!.map((x, a) => x - centre[a]!)),
      r => r.front / r.pc / Math.max(pix * Math.hypot(...at[r.system]!.map((x, a) => x - r.centre[a]!)), 1e-12), velocity.some(Boolean) ? sinceS : Infinity)) this.fills++;
    const shells = this.shells.built;
    this.objects(enc, sc, eye, ahead, half, pix);
    if (this.shells.built > shells) by?.cut(0);
    ff[6] = this.sum.fade;
    this.device.queue.writeBuffer(this.frame, 0, f);
    const dust = jobs.filter(j => j.kind === 0);
    this.fills += dust.length;
    if (dust.length) {
      sc.fill.encode(enc, dust, { systems: this.systems, tables: this.tables, data: sc.fillData, gasMaps: sc.gas.maps,
        gasBounds: sc.gas.bounds, wisp: this.wisp, wispSampler: this.wispSampler, nodes: this.nodes }, by);
    }
    (globalThis as { __vtReady?: boolean }).__vtReady = this.settled;
    (globalThis as { __vtLight?: unknown }).__vtLight = this.starlightStats;
  }

  /** Remnants, bubbles and planetary nebulae for this eye: their prims, rows and maps, and the tree's new nodes and prims. */
  private objects(enc: GPUCommandEncoder, sc: VtScene, eye: V3, ahead: V3, half: number, pix: number) {
    const local = sc.frames.map(f => originIn(sc.frame, f, eye));
    const looks = sc.tree.systems.map((m, i) => {
      const a = [0, 1, 2].map(j => m[j]! * ahead[0] + m[j + 4]! * ahead[1] + m[j + 8]! * ahead[2]), l = Math.hypot(...a);
      return { eye: local[i]!, ahead: a.map(x => x / l) as V3, half };
    });
    const nebulae = this.pn.choose(this.tables, local);
    if (nebulae) { sc.prims = sc.fixed.map((p, i) => [...p, ...nebulae[i]!]); sc.primsAt = -1; this.fills++; }
    this.pn.maps(this.tables, local, pix);
    this.upload(sc);
    const shells = this.shells.encode(enc, this.bindGroup()!, this.tables, looks, pix);
    this.fills += shells.built;
    this.device.queue.writeBuffer(this.tables, VtFrameRows.byte(0, 'shells'), Float32Array.of(shells.least));
  }
  /** Every map this view asks for, built now: a capture does not wait for the next frames to bring them. */
  async whenMapped(eye: V3, ahead: V3, half: number, pix: number): Promise<void> {
    for (let k = 0; k < 64 && this.scene && !this.refused; k++) {
      const enc = this.device.createCommandEncoder({ label: 'vt maps' });
      this.objects(enc, this.scene, eye, ahead, half, pix);
      this.device.queue.submit([enc.finish()]);
      if (!this.shells.waiting && !this.pn.pending) return;
      if (this.pn.pending) await this.pn.arrived();
    }
  }

  private upload(sc: VtScene) {
    const t = sc.tree, Q = this.device.queue;
    if (t.count > MAX_NODES) throw Error('vt: node capacity exceeded');
    if (t.count > t.uploaded) {
      Q.writeBuffer(this.nodes, t.uploaded * VT_NODE_WORDS * 4, t.nodes as Uint32Array<ArrayBuffer>, t.uploaded * VT_NODE_WORDS, (t.count - t.uploaded) * VT_NODE_WORDS);
      t.uploaded = t.count;
    }
    for (const i of t.dirty) Q.writeBuffer(this.nodes, 4 * i, t.nodes as Uint32Array<ArrayBuffer>, i, 1);
    t.dirty.clear();
    if (sc.prims.length && (t.count !== sc.primsAt || this.flows.version !== this.flowsAt)) {
      sc.primsAt = t.count;
      this.flowsAt = this.flows.version;
      let offset=0;
      const chunks=sc.prims.map((ps,i)=>{const a=attachPrims(t,i,[...ps,...this.flows.prims.filter(f=>this.flowSystem(f)===i).map(f=>this.flowBox(t.systems[i]!,f))],offset);offset+=a.length/24;return a;});
      const pr=new Float32Array(offset*24);
      let at=0;
      for(const a of chunks){new Uint32Array(pr.buffer).set(new Uint32Array(a.buffer),at);at+=a.length;}
      if (pr.byteLength > this.prims.size) {
        // Passes of this frame, recorded before the list grew, still read the old one.
        retire(this.device, this.prims);
        this.prims = this.device.createBuffer({ label: 'vt prims', size: pr.byteLength,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        sc.bg = sc.fillBg = undefined;
      }
      if (pr.byteLength) Q.writeBuffer(this.prims, 0, pr as Float32Array<ArrayBuffer>);
      // attachPrims wrote prim words on nodes the GPU already holds.
      for (const i of t.dirty) Q.writeBuffer(this.nodes, 4 * i, t.nodes as Uint32Array<ArrayBuffer>, i, 1);
      t.dirty.clear();
    }
  }

  /** The shown scene has carried gas: the march needs its kernels for that (carried-wgsl.ts). */
  get carries(): boolean { return !!this.scene?.carried; }

  /** A stored flow belongs to the first galaxy whose box holds all of it (-1: none, and its light stays with its points). */
  private flowSystem(f: VtPrimSource): number {
    return this.scene ? this.scene.tree.systems.slice(0, this.scene.content.length).findIndex(m => {
      const q = this.flowBox(m, f);
      return q.lo.every((x, a) => x >= m[VtSystemFloat.aabbLo + a]!) && q.hi.every((x, a) => x <= m[VtSystemFloat.aabbHi + a]!);
    }) : -1;
  }
  /** Its bounding box in a system's frame. */
  private flowBox(m: Float32Array, f: VtPrimSource): VtPrimSource {
    const L = VtSystemFloat.localFromView, place = (p: V3) => [0, 1, 2].map(j => m[L + j]! * p[0] + m[L + j + 4]! * p[1] + m[L + j + 8]! * p[2] + m[L + j + 12]!) as V3;
    const lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < 8; k++) {
      // Single precision places the box in the tree: allow for its rounding.
      place([0, 1, 2].map(a => (k >> a & 1 ? f.hi : f.lo)[a]!) as V3).forEach((x, a) => {
        const e = 1e-6 * (1 + Math.abs(x));
        lo[a] = Math.min(lo[a]!, x - e);
        hi[a] = Math.max(hi[a]!, x + e);
      });
    }
    return { ...f, centre: place(f.centre), lo, hi };
  }

  /**
   * The starlight on the dust for this eye (world) and these bands, in the
   * march's own pass: every dispatch after it reads this eye's table. `peak` holds the populations' band light (stellar-spectra.wgsl);
   * `bands` changes whenever it or the frame's rows do.
   */
  lightFrame(p: GPUComputePassEncoder, peak: GPUBuffer, bands: string, eye: V3) {
    const sc = this.scene;
    if (!sc) return;
    const table = `${bands}|${eye}`;
    if (sc.tableKey === table) return;
    sc.tableKey = table;
    // The eye in each galaxy's frame.
    sc.frames.forEach((f, i) => {
      const local = originIn(sc.frame, f, eye);
      this.device.queue.writeBuffer(this.tables, 16 * (sc.eyeRow + i * VT_EYE_ROWS), eyeRows(local, sc.gasMass[i]) as Float32Array<ArrayBuffer>);
    });
    if (sc.bandsKey !== bands) {
      sc.bandsKey = bands;
      this.starlight.encodeBands(p, sc.light, peak, this.bindGroup()!);
    }
    this.starlight.encodeEye(p, sc.light, peak, this.bindGroup()!);
  }
  /** Whether any galaxy has H II regions of its own (region_froxel). */
  get regions(): boolean { return !!this.scene?.hii.regions.length && !this.refused; }
  /** The table the march reads the dust's own light from. */
  get eyeLight(): GPUTexture { return this.scene?.light.eye ?? this.flatAtlas; }
  /** The last fill of the starlight tables and its memory. */
  get starlightStats() { const l = this.scene?.light; return l ? { ...l.stats, systems: l.systems, total: l.budget.total, compact: l.budget.compact, gasMass: this.scene!.gasMass } : null; }

  /** Group VT_GROUP for this scene (or the empty tree before the first build). `fill`: points in the scene frame, not relative to the camera origin. */
  bindGroup(fill = false): GPUBindGroup | null {
    const sc = this.scene, library = this.flows.library, F = VT_FLOW_BINDINGS;
    sc?.carried?.keep(this.device, this.tiles);
    // A piece that arrives brings a new texture: both groups of the scene must be made again.
    if (this.libraryAt !== library.version) { this.libraryAt = library.version; if (sc) sc.bg = sc.fillBg = undefined; }
    if (this.tilesAt !== this.tiles.version) { this.tilesAt = this.tiles.version; if (sc) sc.bg = sc.fillBg = undefined; }
    const held = fill ? sc?.fillBg : sc?.bg;
    if (held) return held;
    const B = VT_BINDINGS, v3 = (t: GPUTexture) => t.createView({ dimension: '3d' });
    const atlas = sc ? sc.pool : null;
    const bg = this.device.createBindGroup({ label: 'vt', layout: this.layout, entries: [
      { binding: B.systems, resource: { buffer: fill ? this.systems : this.viewSystems } }, { binding: B.nodes, resource: { buffer: this.nodes } },
      { binding: B.prims, resource: { buffer: this.prims } }, { binding: B.tables, resource: { buffer: this.tables } },
      { binding: B.comp, resource: { buffer: this.comp } }, { binding: B.frame, resource: { buffer: this.frame } },
      { binding: B.c1, resource: v3(atlas?.c1 ?? this.flatAtlas) },
      { binding: B.gamerLut, resource: v3(this.lut) },
      { binding: B.sampler, resource: this.sampler }, { binding: B.stats, resource: { buffer: this.stats } },
      { binding: B.neb, resource: { buffer: this.neb } }, { binding: B.nebFrame, resource: { buffer: this.nebFrame } },
      { binding: B.dustIr, resource: { buffer: this.dustIr } },
      { binding: B.gas, resource: (sc?.gas.maps ?? this.flatMaps).createView({ dimension: '2d-array' }) },
      { binding: B.gasSampler, resource: this.gasSampler },
      { binding: B.hii, resource: this.hii.atlas.createView({ dimension: '2d-array' }) }, { binding: B.tiles, resource: v3(this.tiles.texture) },
      { binding: B.shell, resource: (this.shells.atlas ?? this.flatMaps).createView({ dimension: '2d', arrayLayerCount: 1 }) },
      { binding: F.flows, resource: { buffer: library.uniforms } }, { binding: F.texture, resource: v3(library.texture) },
      { binding: F.map, resource: v3(library.map) }, { binding: F.sampler, resource: library.sampler },
    ] });
    if (sc) sc[fill ? 'fillBg' : 'bg'] = bg;
    return bg;
  }

  /** What was wrong with the camera, with a galaxy's place from it, and with the last frame. */
  private lost: string | null = null;
  private misplaced: string | null = null;
  private refused: string | null = null;
  private failed: string | null = null;
  /** Why galaxies are missing from the picture, if they are: an empty sky may not pass for a view. */
  get trouble(): string | null { return this.refused ?? this.failed; }
  /** Galaxies the march reads. */
  get galaxies(): number { return this.refused ? 0 : this.scene?.content.length ?? 0; }
  private cut = 0;
  private watching = false;
  /** Rays the march gave up on are a fault somewhere before it. They are said aloud, now and then. */
  private async watch() {
    if (this.watching) return;
    this.watching = true;
    try {
      const { walkCut, singleCut, stepCut } = await this.readStats(), cut = walkCut + singleCut;
      if (cut > this.cut) console.error(`vt: ${cut} rays were cut short: their walk through the tree did not end (${stepCut} more by their steps)`);
      this.cut = cut;
    } catch { /* The device is gone. */ } finally { this.watching = false; }
  }

  /** Telemetry: the GPU counters (bindings.ts VtStatsWord). */
  async readStats(): Promise<Record<keyof typeof VtStatsWord | 'cpuMissed', number>> {
    const rb = this.device.createBuffer({ size: VT_STATS_BYTES, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const e = this.device.createCommandEncoder();
    e.copyBufferToBuffer(this.stats, 0, rb, 0, VT_STATS_BYTES);
    this.device.queue.submit([e.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const s = new Uint32Array(rb.getMappedRange().slice(0));
    rb.destroy();
    const words = Object.fromEntries(Object.entries(VtStatsWord).map(([k, i]) => [k, s[i]!])) as Record<keyof typeof VtStatsWord, number>;
    return { ...words, cpuMissed: this.missed };
  }
  resetStats() { this.cut = 0; this.device.queue.writeBuffer(this.stats, 0, new Uint32Array(VT_STATS_BYTES / 4)); if (this.scene) this.scene.res.missed = 0; }

  /** The scene's one tree, open to contents the march does not read (the dark matter view's clumps). None before it is built or without gas. */
  get sceneTree(): VtTree | undefined { return this.scene?.tree; }

  /**
   * The tree for the diagnostics overlay: every node holding content in
   * `channel`, with its level and whether it holds a brick (`held`: filled
   * for the display or a predicted eye, or kept by LRU) or was wanted
   * without a slot (`missing`). Dust and ionised gas share the dust brick
   * in S1; gas is read from the maps, so its nodes are the non-empty
   * leaves. World frame (S1: one system, identity).
   */
  /** The tree's root level (the octree view and the Level of detail shader view count levels from it). */
  get rootLevel(): number | null {
    const sc = this.scene;
    return sc ? sc.tree.level(sc.tree.roots[0]!.first) : null;
  }

  debugTree(channel: 'dust' | 'gas' | 'ionised'): VtDebugNode[] {
    const sc = this.scene;
    if (!sc) return [];
    const t = sc.tree, out: VtDebugNode[] = [];
    const missing = sc.res.missing.dust;
    const held = (n: number) => {
      const empty = (t.word(n, VtNodeWord.dust) & VT_EMPTY) !== 0;
      return channel === 'gas' ? !empty && t.word(n, VtNodeWord.child) === 0 : !!sc.res.slotOf(n);
    };
    for (let n = 0; n < t.count; n++) {
      const h = held(n);
      if (!h && !missing.has(n)) continue;
      // The finest held node per region: the one the march reads there.
      const c = t.word(n, VtNodeWord.child);
      if (h && c) { let finer = false; for (let k = 0; k < 8 && !finer; k++) finer = held(c + k); if (finer) continue; }
      const { lo, edge } = t.box(n);
      out.push({ lo, edge, level: t.level(n), missing: !h });
    }
    return out;
  }

  /**
   * What the march reads along one ray (diagnostics cursor): at the first
   * non-empty node it meets, the pixel-footprint level there (floor of
   * vt_level; the march's step footprint is max(that, cfg.x * step), not
   * modelled here) and the content level (the finest node holding a brick on
   * the descent to that level). `pix` is the footprint per unit distance.
   */
  probe(o: V3, d: V3, pix: number): { distance: number; contentLevel: number; footprintLevel: number; rootLevel: number } | null {
    const sc = this.scene;
    if (!sc) return null;
    const t = sc.tree, root = t.roots[0]!;
    const len = Math.hypot(d[0], d[1], d[2]) || 1;
    const u = [d[0] / len, d[1] / len, d[2] / len];
    const r0 = t.box(root.first);
    const lo = r0.lo, hi = [0, 1, 2].map(k => lo[k]! + root.dims[k]! * r0.edge);
    let t0 = 0, t1 = Infinity;
    for (let k = 0; k < 3; k++) {
      const inv = 1 / (Math.abs(u[k]!) > 1e-12 ? u[k]! : 1e-12);
      const a = (lo[k]! - o[k]!) * inv, b = (hi[k]! - o[k]!) * inv;
      t0 = Math.max(t0, Math.min(a, b)); t1 = Math.min(t1, Math.max(a, b));
    }
    if (!(t0 < t1)) return null;
    const rootLevel = t.level(root.first);
    const inBox = (p: number[], b: { lo: V3; edge: number }) => [0, 1, 2].every(k => p[k]! >= b.lo[k]! && p[k]! < b.lo[k]! + b.edge);
    for (let s = t0 + 1e-6 * (t1 - t0), k = 0; k < 8192 && s < t1; k++) {
      const p = [o[0] + u[0]! * s, o[1] + u[1]! * s, o[2] + u[2]! * s];
      const foot = Math.floor(vtLevel(pix * s, rootLevel, sc.maxLevel));
      let n = -1;
      for (let i = 0; i < root.dims[0] * root.dims[1] * root.dims[2]; i++) if (inBox(p, t.box(root.first + i))) { n = root.first + i; break; }
      if (n < 0) break;
      let content = sc.res.slotOf(n) ? n : -1;
      while (t.level(n) < foot) {
        const c = t.word(n, VtNodeWord.child);
        if (!c) break;
        const b = t.box(n), h = b.edge / 2;
        n = c + (p[0]! >= b.lo[0] + h ? 1 : 0) + (p[1]! >= b.lo[1] + h ? 2 : 0) + (p[2]! >= b.lo[2] + h ? 4 : 0);
        if (sc.res.slotOf(n)) content = n;
      }
      if ((t.word(n, VtNodeWord.dust) & VT_EMPTY) === 0 && content >= 0) {
        return { distance: s, contentLevel: t.level(content) - rootLevel, footprintLevel: foot - rootLevel, rootLevel };
      }
      s += t.box(n).edge * 0.25;
    }
    return null;
  }

  /** Pool use (slots) and residency for telemetry. */
  poolStats() { return this.scene ? { sum: this.sum.bricks(), ...this.scene.pool.bytes(), nodes: this.scene.tree.count, evicted: this.scene.res.evicted, select: this.scene.res.stats, starlight: this.starlightStats } : null; }

  destroy() {
    this.building = ''; this.input = null;
    if (this.scene) this.destroyScene(this.scene);
    this.hii.destroy(); this.sum.destroy(); this.shells.destroy(); this.pn.destroy(); this.tiles.destroy();
    for (const b of [this.coloursAll, this.systems, this.viewSystems, this.nodes, this.prims, this.tables, this.comp, this.frame, this.stats, this.neb, this.nebFrame, this.dustIr, this.dustIrAll]) b.destroy();
  }
}

export { vtCellSize };
