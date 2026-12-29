/**
 * Host of the sparse brick tree for the renderer (BRICKS.md sections 2, 6):
 * one scene tree per scene version (S1: one system in the world frame whose
 * components are the scene's galaxies, BRICKS 0.2), its gas maps, tables,
 * prims, pool, residency and fills, and the one bind group every consumer
 * reads the VolumeSampler through (group VT_GROUP, explicit layout).
 *
 * Per frame: residency for the display eye and the eyes predicted along the
 * camera velocity (6.2), new nodes and changed node words uploaded, dust
 * fills, then (once per version, after the stellar grid's first deposit) the
 * frozen light groups and the light bricks (6.4). Everything is encoded before
 * the march that reads it, so a content miss is a bug (gate 0).
 */
import { VolumeKind } from '../types';
import { metaArchetype, Word, RADIATIVE_SPLAT_3D_FLOATS, SplatArchetype } from '../generated/abi';
import type { Hvic } from './hvic';
import { VT_BINDINGS, VT_COMP_ROWS, VT_FRAME_BYTES, VT_NEB_FRAME_BYTES, VT_NEB_ROWS, VT_STATS_BYTES } from './bindings';
import { DIR_ROWS, DUST_ABS_BOL_OVER_V, DUST_Q_PAH_DEFAULT, dustIrFluxScale, dustIrTable } from './dust-ir';
import { VT_FILL_COMP_FLOATS, type VtIsm, vtFillComp, vtFillData, vtFillRows, vtGasBlock, vtSolarLayer, vtSystemComps, vtSystemRows } from './fill-tables';
import { VT_FILL_WGSL, VtFill } from './fill';
import { VtGasMaps } from './gas';
import { VT_LIGHT_STORED, vtCellSize, vtLevel, vtRootLevel } from './lattice';
import { VT_EMPTY, VT_FRAME_ROWS, VT_GAS_BLOCK_ROWS, VT_LIGHT_GROUPS, VT_LIGHT_ROWS, VT_NODE_WORDS, VT_SYSTEM_ROWS, VtNodeWord } from './layout';
import { VtPool, type VtPoolBudget } from './pool';
import { attachPrims, cavityPrim, cloudPrims, type VtPrimSource } from './prims';
import { VtResidency, discContent, type V3, type VtContent, type VtEye, type VtFillJob } from './residency';
import { VtTree } from './tree';
import { GAS_PARAM_VEC4 } from '../physics/dust/gas-maps';
import { localCavity } from '../subsystems/local-ism';
import { SUN_POSITION } from '../milky-way';
import type { VtPlace } from './placement';
import type { GalaxyStructureContext } from '../subsystems/galaxy-field';
import { clusterPrims } from './cluster';
import { reviveGas } from './revive';

/**
 * Content levels. The sampler reads the gas maps directly (ruling 2), so the
 * bricks hold only the smooth halo, the nebular channels and the node bounds:
 * coarse content measured as accurate as deep content on every spec
 * sightline (abl-cap0-r5) with 15x fewer slots. Light bricks (shadows, 8^3
 * per node) are filled down to VT_LIGHT_LEVEL and inherited below it.
 */
export const VT_CONTENT_CAP = 0;
export const VT_LIGHT_LEVEL = 1;
/** Bolometric over rest r-band luminosity of a star-forming disc (SED grid, luminosity-weighted ages); interim until S3 node stats. */
export const VT_BOL_PER_LR = 2.0;
/** Prefetch horizon (s) of the predicted eyes along the camera velocity (6.2). */
export const VT_PREDICT_S = [0.25, 0.5, 1.0] as const;
export const VT_BUDGET: VtPoolBudget = { dustSlots: 768, lightSlots: 1536 };
const MAX_NODES = 65536;

export interface VtDebugNode { lo: V3; edge: number; level: number; missing: boolean }
export interface VtGalaxy { ctx: GalaxyStructureContext; place: VtPlace }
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
  /** Stellar bolometric luminosity of the scene (1e6 L_sun). */
  lBol: number;
}

/** Explicit layout of group VT_GROUP (shared by the march and the light fill). */
export function vtBindGroupLayout(device: GPUDevice): GPUBindGroupLayout {
  const C = GPUShaderStage.COMPUTE, B = VT_BINDINGS;
  const ro = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: C, buffer: { type: 'read-only-storage' } });
  const un = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: C, buffer: { type: 'uniform' } });
  const t3 = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: C, texture: { viewDimension: '3d' } });
  return device.createBindGroupLayout({ label: 'vt group', entries: [
    ro(B.systems), ro(B.nodes), ro(B.prims), ro(B.tables), un(B.comp), un(B.frame),
    t3(B.c1), t3(B.l0), t3(B.l1), t3(B.gamerLut),
    { binding: B.sampler, visibility: C, sampler: { type: 'filtering' } },
    { binding: B.stats, visibility: C, buffer: { type: 'storage' } },
    un(B.neb), un(B.nebFrame), un(B.dustIr),
    { binding: B.gas, visibility: C, texture: { viewDimension: '2d-array' } },
    { binding: B.gasSampler, visibility: C, sampler: { type: 'filtering' } },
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

/**
 * The disc grid's share at an eye in galaxy units: 1 outside a galaxy, 0
 * inside its lit dust layer (HVIC's receivers: 3.2 wide, 0.25 high). The
 * grid's cells hold one direction to the eye each, which fails close to it;
 * the screen grid's depth steps fail far away. Both hold between the limits.
 */
export function discShare(eye: V3): number {
  const d = Math.hypot(Math.max(0, Math.abs(eye[0]) - 3.2), Math.max(0, Math.abs(eye[1]) - 3.2), Math.max(0, Math.abs(eye[2]) - 0.25));
  const x = Math.min(1, Math.max(0, (d - 0.1) / 0.4));
  return x * x * (3 - 2 * x);
}

export interface VtHvicInputs {
  froxelBg: () => GPUBindGroup | null;
  encodeSpectra: (enc: GPUCommandEncoder, systems: number) => void;
  waitSources: () => Promise<void>;
}

interface VtScene {
  packets: number[][][];
  key: string;
  tree: VtTree; pool: VtPool; res: VtResidency; fill: VtFill; gas: VtGasMaps;
  content: VtContent[]; prims: VtPrimSource[][]; fillData: GPUBuffer; kpcPerUnit: number; lBol: number;
  lightRow: number; lightsFrozen: boolean; pendingLight: VtFillJob[]; primsAt: number; maxLevel: number;
  bg?: GPUBindGroup;
  hvicBank?: number;
  hvicBands?: string;
  /** Writes this scene's rows into the buffers every scene shares. Only for the scene that is shown. */
  commit: () => void;
}

export class VtHost {
  readonly layout: GPUBindGroupLayout;
  private systems: GPUBuffer; private nodes: GPUBuffer; private prims: GPUBuffer; private tables: GPUBuffer;
  private comp: GPUBuffer; private frame: GPUBuffer; private stats: GPUBuffer; private neb: GPUBuffer; private nebFrame: GPUBuffer;
  private dustIr: GPUBuffer; private dustIrAll: GPUBuffer; private lgParams: GPUBuffer[]; private lightStaging: GPUBuffer;
  private sampler: GPUSampler; private gasSampler: GPUSampler;
  private lightGroupsPipe!: GPUComputePipeline; private fillLightPipe!: GPUComputePipeline;
  private lgLayout: GPUBindGroupLayout; private flLayout: GPUBindGroupLayout;
  private scene: VtScene | null = null;
  /** A scene with no gas-bearing galaxy: no tree (the march walks nothing). */
  private emptyKey = '';
  private building = '';
  /** Fill jobs encoded for the current scene (the march's mean restarts when content changes). */
  private fills = 0;
  private frameIndex = 0;
  private flatMaps: GPUTexture;
  private flatAtlas: GPUTexture;
  private lastIr = '';
  private irBlocks = 0;
  private readonly lightBindings = new WeakMap<GPUBuffer, GPUBindGroup[]>();
  private tableRows = new Float32Array(4 * VT_FRAME_ROWS);
  /** Exact footprint-banded GAMER LUT upper bounds [all4, 1band, 2bands, 3bands] in vt_tables[5]. Fail closed until LUT arrives. */
  private gamerBounds: [number, number, number, number] = [1e30, 1e30, 1e30, 1e30];
  setGamerBounds(b: readonly [number, number, number, number]) { this.gamerBounds = [b[0], b[1], b[2], b[3]]; }
  /** CPU-side misses: content a view wanted that could not get a brick (with the GPU counter: contentMiss). */
  get missed(): number { return this.scene?.res.missed ?? 0; }
  readonly ready: Promise<void>;
  /** Called when a scene finishes building (the viewer redraws). */
  onReady?: () => void;

  constructor(private device: GPUDevice, private lut: GPUTexture, private wisp: GPUTextureView, private wispSampler: GPUSampler) {
    const S = GPUBufferUsage.STORAGE, CD = GPUBufferUsage.COPY_DST, U = GPUBufferUsage.UNIFORM, CS = GPUBufferUsage.COPY_SRC;
    const buf = (label: string, size: number, usage: number) => device.createBuffer({ label, size, usage });
    this.layout = vtBindGroupLayout(device);
    this.systems = buf('vt systems', 256 * 4, S | CD);
    this.nodes = buf('vt nodes', MAX_NODES * VT_NODE_WORDS * 4, S | CD | CS);
    this.prims = buf('vt prims', 96 * 4096, S | CD);
    this.tables = buf('vt tables', 16 * (VT_FRAME_ROWS + 4 * (VT_SYSTEM_ROWS + VT_LIGHT_ROWS + VT_GAS_BLOCK_ROWS)), S | CD);
    this.comp = buf('vt comp', 16 * VT_COMP_ROWS, U | CD);
    this.frame = buf('vt frame', VT_FRAME_BYTES, U | CD);
    this.stats = buf('vt stats', VT_STATS_BYTES, S | CD | CS);
    this.neb = buf('vt neb', 16 * VT_NEB_ROWS, U | CD);
    this.nebFrame = buf('vt neb frame', VT_NEB_FRAME_BYTES, U | CD);
    this.dustIr = buf('vt dust ir', 16 * DIR_ROWS, U | CD);
    this.dustIrAll = buf('vt dust ir blocks', 4 * 16 * DIR_ROWS, CS | CD);
    this.lgParams = [buf('vt light params', 32, U | CD), buf('vt light params (frozen)', 32, U | CD)];
    this.lightStaging = buf('vt light staging', 2 * 4 * 6400 * 128, S | CS);
    this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.gasSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'repeat' });
    this.flatMaps = device.createTexture({ size: [1, 1, 2], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING });
    this.flatAtlas = device.createTexture({ size: [1, 1, 1], dimension: '3d', format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING });
    const C = GPUShaderStage.COMPUTE;
    this.lgLayout = device.createBindGroupLayout({ label: 'vt light groups', entries: [
      { binding: 12, visibility: C, buffer: { type: 'read-only-storage' } }, { binding: 13, visibility: C, buffer: { type: 'uniform' } },
      { binding: 14, visibility: C, buffer: { type: 'storage' } }, { binding: 15, visibility: C, buffer: { type: 'read-only-storage' } }] });
    this.flLayout = device.createBindGroupLayout({ label: 'vt fill light', entries: [
      { binding: 0, visibility: C, buffer: { type: 'read-only-storage' } }, { binding: 1, visibility: C, buffer: { type: 'storage' } }] });
    const module = device.createShaderModule({ code: VT_FILL_WGSL, label: 'vt-fill (light)' });
    this.ready = Promise.all([
      device.createComputePipelineAsync({ layout: device.createPipelineLayout({ bindGroupLayouts: [this.lgLayout] }), compute: { module, entryPoint: 'light_groups' } }),
      device.createComputePipelineAsync({ layout: device.createPipelineLayout({ bindGroupLayouts: [this.flLayout, this.layout] }), compute: { module, entryPoint: 'fill_light' } }),
    ]).then(([a, b]) => { this.lightGroupsPipe = a; this.fillLightPipe = b; });
  }

  private built: Promise<void> = Promise.resolve();
  private bandBuilt: Promise<void> = Promise.resolve();
  private hvicLock: Promise<void> = Promise.resolve();
  private bandGen = 0;
  private bandSolvingKey = '';
  hvicInputs?: VtHvicInputs;

  /** Resolves when the scene last passed to setScene (and any in-flight band re-solve) is built. */
  async whenBuilt(): Promise<void> {
    for (;;) {
      const b = this.built;
      const bb = this.bandBuilt;
      await b;
      await bb;
      if (b === this.built && bb === this.bandBuilt) return;
    }
  }

  /** Current optical/band key for HVIC caching (independent of camera pose and exposure). */
  currentBandsKey(): string {
    return String(this.lastIr) + '|' + this.tableRows.slice(0, 11).join(',');
  }

  private withHvicLock<T>(fn: () => Promise<T>): Promise<T> {
    const prev = this.hvicLock;
    let release!: () => void;
    this.hvicLock = new Promise<void>(r => { release = r; });
    return prev.then(fn).finally(release);
  }

  /** The scene is built and its pinned set filled: the march reads the tree. */
  get active(): boolean { return this.scene !== null || this.emptyKey !== ''; }
  get sceneKey(): string { return this.scene?.key ?? this.emptyKey; }
  get lightsFrozen(): boolean { return this.scene?.lightsFrozen ?? true; }
  /** Built, lit and every requested light brick filled: what a converged capture waits for. */
  get settled(): boolean { return this.active && this.building === this.sceneKey && this.lightsFrozen && (!this.scene || (!this.bandSolvingKey && !this.hvic?.pending)) && !(this.scene?.pendingLight?.length); }
  /** Changes whenever what the march reads changes (scene, light groups, filled bricks). */
  get version(): string { return `${this.sceneKey}|${this.lightsFrozen}|${this.fills}`; }

  get systemCount(): number { return Math.max(1, this.scene?.tree.roots.length ?? 1); }

  /** Each system's share of light read from its disc-aligned grid, for a world eye (DustVolume.setShares). */
  discShares(eye: V3): number[] {
    return (this.scene?.tree.systems ?? []).map(m =>
      discShare([0, 1, 2].map(j => m[j]! * eye[0] + m[j + 4]! * eye[1] + m[j + 8]! * eye[2] + m[j + 12]!) as V3));
  }

  /** Start building a scene version (asynchronous: gas maps + pre-commit HVIC solve); the previous one renders until ready. */
  setScene(inp: VtSceneInput): void {
    if (inp.key === this.building) return;
    this.building = inp.key;
    this.bandGen++;
    this.bandSolvingKey = '';
    this.built = this.build(inp).then(sc => {
      if (this.building !== inp.key) { if (sc) this.destroyScene(sc); return; }
      if (this.scene) this.destroyScene(this.scene);
      // Builds overlap and can finish out of order, and the previous scene
      // renders meanwhile: the shared buffers and active HVIC bank change atomically with the swap.
      sc?.commit();
      if (this.hvic) {
        if (sc && sc.hvicBank !== undefined && sc.hvicBands !== undefined) {
          this.hvic.activate(sc, sc.hvicBands, sc.hvicBank);
        } else if (!sc) {
          this.hvic.deactivate();
        }
      }
      this.scene = sc;
      this.emptyKey = sc ? '' : inp.key;
      this.fills = 0;
      this.bandGen++;
      this.bandSolvingKey = '';
      (globalThis as { __vtReady?: boolean }).__vtReady = this.settled;
      this.onReady?.();
    }).catch(e => { console.error('vt scene build failed', e); });
    (globalThis as { __vtReady?: boolean }).__vtReady = false;
  }

  private async build(inp: VtSceneInput): Promise<VtScene | null> {
    const dev = this.device, Q = dev.queue;
    await this.ready;
    const found = inp.galaxies.filter(g => g.ctx.gas).slice(0, 4);
    // Gas-free galaxies (no equilibrium gas profiles) have no dust source in the tree.
    if (!found.length) return null;
    const gals = found.map(g => ({ ...g, ctx: reviveGas(g.ctx) }));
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
        const u = Math.log(Math.max(r, 1e-9) / P[0]!) / P[1]!, x = Math.min(Math.max(u * 64 - .5, 0), 63);
        const j = Math.min(Math.floor(x), 62), f = x - j;
        return P[16 + 8 * j + 2]! + f * (P[16 + 8 * (j + 1) + 2]! - P[16 + 8 * j + 2]!);
      };
      parts.push({ R: c.rotation, s: c.scale, c: c.centre, content: discContent({
        rMin: P[0]!, lnSpan: P[1]!, nR: 512, nPhi: 512, rMax, heights: r => ({ warm: rowAt(r), lifted: P[12]! }),
        haloZ: Math.max(8 * P[12]!, 0.05), haloR: 0, midplane: (r0, r1) => gas.midplaneRange(i, r0, r1), coarse: -64 }) });
      half = Math.max(half, Math.hypot(c.centre[0], c.centre[1]) + rMax * c.scale);
    });
    half = Math.max(half, haloR + Math.hypot(haloC[0], haloC[1]));
    const zHalf = Math.max(haloZ + Math.abs(haloC[2]), ...parts.map(p => Math.abs(p.c[2]) + 0.6 * p.s));
    const tree = new VtTree(), maxLevel = 10;
    const lightRow = VT_FRAME_ROWS + VT_SYSTEM_ROWS * gals.length;
    const gasRow = lightRow + VT_LIGHT_ROWS * gals.length;
    const tables = new Float32Array(4 * (gasRow + VT_GAS_BLOCK_ROWS * gals.length));
    const prims: VtPrimSource[][] = [];
    const packets: number[][][] = [];
    const content: VtContent[] = [];
    const clusters = inp.catalogue ? clusterPrims(inp.catalogue.splats, inp.catalogue.count) : [];
    const identity = [1,0,0,0,1,0,0,0,1];
    const fills = gals.map(({ctx,place}, i) => {
      const {rotation:R, scale, centre} = place;
      const rotate = (v: number[]) => [0,1,2].map(j =>
        R[3*j]! * v[0]! + R[3*j+1]! * v[1]! + R[3*j+2]! * v[2]!) as V3;
      const transform = (v:V3) => rotate(v.map((x,j)=>(x-centre[j]!)/scale));
      const single = gals.length === 1;
      const radius = single ? half : Math.max(4.8,ctx.gas!.tables.maxR / ctx.gas!.tables.kpcPerUnit);
      const height = single ? zHalf : 2.25;
      const hc: V3 = single ? haloC : [0,0,0];
      const hr = single ? haloR : 4.8;
      const rootLevel = vtRootLevel(radius);
      const tableRow = VT_FRAME_ROWS + VT_SYSTEM_ROWS*i;
      const layer = gas.layers[i]!;
      const comp = new Float32Array(VT_FILL_COMP_FLOATS);
      vtFillComp(comp,0,{rotation:identity, scale:1, centre:[0,0,0], layer:i, primary:true});
      const sysRows = vtSystemRows({ctx,ism:inp.ism,lutReady:true,gasParams:layer.params,localPerWorld:1/scale,
        rootLevel,maxLevel,halo:{z:hc[2],height:.78,r:hr,zExt:haloZ}});
      vtSystemComps(sysRows,comp,l=>gasRow+VT_GAS_BLOCK_ROWS*l);
      tables.set(sysRows,4*tableRow);
      tables.set(vtGasBlock(layer.params),4*(gasRow+VT_GAS_BLOCK_ROWS*i));
      tree.addSystem({rotation:R,scale,translation:transform([0,0,0]),aabbLo:[-radius,-radius,-height],
        aabbHi:[radius,radius,height],rootLevel,maxLevel,kpcPerUnit:k,tableRow,lightRow:lightRow+i*VT_LIGHT_ROWS});
      content.push(sceneContent([{content:parts[i]!.content,R:identity,c:[0,0,0],s:1}],{c:hc,r:hr,z:haloZ},single?VT_CONTENT_CAP:-1));
      const list:VtPrimSource[]=[];
      const solar = vtSolarLayer(ctx);
      if (solar && single) {
        const cav=cavityPrim(localCavity(k,inp.ism.localIsm??0,inp.ism.localBubble),solar);
        if(cav)list.push(cav);
        list.push(...cloudPrims(layer.clouds,layer.params[4*(GAS_PARAM_VEC4-1)]!,cav?[...SUN_POSITION] as V3:null));
      }
      for(const q of clusters){
        const c=transform(q.centre);
        if(Math.min(gals.length-1,q.params![2]!)!==i)continue;
        const e=Math.hypot(...q.hi.map((x,a)=>x-q.centre[a]!))/scale;
        list.push({...q,centre:c,rows:q.rows!.map(r=>rotate(r).map(x=>x*scale)),params:[q.params![0]!*scale*scale,q.params![1]!,0,0],
          lo:c.map(x=>x-e) as V3,hi:c.map(x=>x+e) as V3});
      }
      prims.push(list);
      const sources: number[][] = [];
      const catalogue = inp.catalogue;
      if (this.hvic && catalogue) {
        const records = catalogue.splats;
        const words = new Uint32Array(records.buffer, records.byteOffset, records.length);
        for (let j=0; j<catalogue.count; ++j) {
          const o = j * RADIATIVE_SPLAT_3D_FLOATS;
          const kind = metaArchetype(words[o + Word.meta]!);
          if (kind !== VolumeKind.CLUSTER && kind !== SplatArchetype.HII_NEBULA) continue;
          if (Math.min(gals.length-1, words[o + Word.seed_id]! >>> 24) !== i) continue;
          const c = transform([records[o]!, records[o+1]!, records[o+2]!]);
          const radius = Math.hypot(...records.subarray(o+Word.scale,o+Word.scale+3))/(scale*Math.sqrt(3));
          sources.push([...c, radius, j, records[o+12]!, 0, 0]);
        }
      }
      packets.push(sources);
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

    // Solve HVIC completely into the inactive bank BEFORE swapping the scene in,
    // using private staging vt buffers so the currently displayed scene's shared
    // tables/systems/nodes/prims and active HVIC bank remain untouched.
    let hvicBank: number | undefined;
    let hvicBands: string | undefined;
    if (this.hvic && this.hvicInputs) {
      const inputs = this.hvicInputs;
      const cancelled = () => this.building !== inp.key;
      if (cancelled()) {
        pool.destroy(); fill.destroy(); gas.destroy(); fillData.destroy();
        return null;
      }
      const solved = await this.withHvicLock(async () => {
        if (cancelled()) return null;
        await inputs.waitSources();
        if (cancelled()) return null;
        const bandsKey = this.currentBandsKey();
        const S = GPUBufferUsage.STORAGE, CD = GPUBufferUsage.COPY_DST;
        const sysData = tree.systemBuffer();
        const stageSystems = dev.createBuffer({ label: 'vt stage systems', size: Math.max(sysData.byteLength, 256 * 4), usage: S | CD });
        Q.writeBuffer(stageSystems, 0, sysData as Float32Array<ArrayBuffer>);

        // Attach prims to root nodes for hv_medium's named-cloud lookup (tree.dirty cleared on upload after commit).
        let primOff = 0;
        const primChunks = prims.map((ps, i) => { const a = attachPrims(tree, i, ps, primOff); primOff += a.length / 24; return a; });
        const pr = new Float32Array(Math.max(primOff * 24, 24));
        let at = 0;
        for (const a of primChunks) { new Uint32Array(pr.buffer).set(new Uint32Array(a.buffer), at); at += a.length; }
        const stagePrims = dev.createBuffer({ label: 'vt stage prims', size: Math.max(pr.byteLength, 96), usage: S | CD });
        Q.writeBuffer(stagePrims, 0, pr as Float32Array<ArrayBuffer>);

        const nodeWords = Math.max(tree.count, 1) * VT_NODE_WORDS;
        const stageNodes = dev.createBuffer({ label: 'vt stage nodes', size: nodeWords * 4, usage: S | CD });
        Q.writeBuffer(stageNodes, 0, tree.nodes as Uint32Array<ArrayBuffer>, 0, nodeWords);
        tree.dirty.clear();

        tables.set(this.tableRows, 0);
        const stageTables = dev.createBuffer({ label: 'vt stage tables', size: Math.max(tables.byteLength, 16 * VT_FRAME_ROWS), usage: S | CD });
        Q.writeBuffer(stageTables, 0, tables as Float32Array<ArrayBuffer>);

        const stageStats = dev.createBuffer({ label: 'vt stage stats', size: VT_STATS_BYTES, usage: S | CD });
        const stageFrame = dev.createBuffer({ label: 'vt stage frame', size: VT_FRAME_BYTES, usage: GPUBufferUsage.UNIFORM | CD });
        const sf = new Uint32Array(12), sff = new Float32Array(sf.buffer);
        sff[4] = 1e-3; sff[5] = 1e-7; sf[8] = 1; sf[10] = gals.length;
        Q.writeBuffer(stageFrame, 0, sf);
        const B = VT_BINDINGS, v3 = (t: GPUTexture) => t.createView({ dimension: '3d' });
        const stageBg = dev.createBindGroup({ label: 'vt stage', layout: this.layout, entries: [
          { binding: B.systems, resource: { buffer: stageSystems } },
          { binding: B.nodes, resource: { buffer: stageNodes } },
          { binding: B.prims, resource: { buffer: stagePrims } },
          { binding: B.tables, resource: { buffer: stageTables } },
          { binding: B.comp, resource: { buffer: this.comp } },
          { binding: B.frame, resource: { buffer: stageFrame } },
          { binding: B.c1, resource: v3(pool.c1) },
          { binding: B.l0, resource: v3(pool.l0) },
          { binding: B.l1, resource: v3(pool.l1) },
          { binding: B.gamerLut, resource: v3(this.lut) },
          { binding: B.sampler, resource: this.sampler },
          { binding: B.stats, resource: { buffer: stageStats } },
          { binding: B.neb, resource: { buffer: this.neb } },
          { binding: B.nebFrame, resource: { buffer: this.nebFrame } },
          { binding: B.dustIr, resource: { buffer: this.dustIr } },
          { binding: B.gas, resource: gas.maps.createView({ dimension: '2d-array' }) },
          { binding: B.gasSampler, resource: this.gasSampler },
        ] });

        try {
          const bank = await this.hvic!.solveAll(
            { tree, packets, key: inp.key },
            () => { const g = inputs.froxelBg(); return g && [g, stageBg]; },
            {
              encodeSpectra: enc => inputs.encodeSpectra(enc, gals.length),
              cancelled,
            },
          );
          return bank === null ? null : { bank, bandsKey };
        } finally {
          stageSystems.destroy();
          stagePrims.destroy();
          stageNodes.destroy();
          stageTables.destroy();
          stageStats.destroy();
          stageFrame.destroy();
        }
      });
      if (!solved || cancelled()) {
        pool.destroy(); fill.destroy(); gas.destroy(); fillData.destroy();
        return null;
      }
      hvicBank = solved.bank;
      hvicBands = solved.bandsKey;
    }

    const commit = () => {
      // Preserve live frame rows [0..VT_FRAME_ROWS-1] in this.tables; only write scene rows.
      Q.writeBuffer(this.tables, VT_FRAME_ROWS * 16, tables as Float32Array<ArrayBuffer>, VT_FRAME_ROWS * 4);
      Q.writeBuffer(this.systems, 0, tree.systemBuffer() as Float32Array<ArrayBuffer>);
      Q.writeBuffer(this.stats, 0, new Uint32Array(4));
      for (const [i, b] of this.lgParams.entries()) {
        Q.writeBuffer(b, 0, new Uint32Array([lightRow, gals.length, VT_LIGHT_GROUPS, i]));
        Q.writeBuffer(b, 16, new Float32Array([inp.lBol, 0, 0, 0]));
      }
    };
    return { key: inp.key, packets, tree, pool, res, fill, gas, content, prims, fillData, kpcPerUnit: k, lBol: inp.lBol,
      lightRow, lightsFrozen: false, pendingLight: [], primsAt: -1, maxLevel, hvicBank, hvicBands, commit };
  }

  private destroyScene(sc: VtScene) {
    sc.pool.destroy(); sc.fill.destroy(); sc.gas.destroy(); sc.fillData.destroy();
  }

  /**
   * Frame rows (bands, scattering, dust IR) and the dust IR table: from the
   * frame's band k(lambda), the volumetric uniform and the compiled band LUT.
   */
  writeFrame(kExt: ArrayLike<number>, dustOn: number, vol: Float32Array) {
    const r = this.tableRows;
    r.fill(0);
    r.set([kExt[0]!, kExt[1]!, kExt[2]!, dustOn], 0);
    r.set([vol[4] ?? 0, vol[5] ?? 0, vol[6] ?? 0, vol[0] ?? 0], 4);
    r.set([vol[8] ?? 0, vol[9] ?? 0, vol[10] ?? 0, VT_LIGHT_GROUPS], 8);
    r.set([DUST_ABS_BOL_OVER_V, dustIrFluxScale(this.scene?.kpcPerUnit ?? 1), DUST_Q_PAH_DEFAULT, dustOn > 0 ? 1 : 0], 12);
    r.set([vol[2] ?? 0, 0, 0, 0], 16);
    r.set(this.gamerBounds, 20);
    this.device.queue.writeBuffer(this.tables, 0, r as Float32Array<ArrayBuffer>);
  }

  /** The band tables of the display (block 0) and each supplementary filter: their dust IR rows. */
  setLuts(tables: Float32Array[], key: string) {
    if (key === this.lastIr) return;
    this.lastIr = key;
    this.irBlocks = Math.min(tables.length, 4);
    // The single-filter case never changes blocks inside a submission.
    if (this.irBlocks === 1) {
      this.device.queue.writeBuffer(this.dustIr, 0, dustIrTable(tables[0]!) as Float32Array<ArrayBuffer>);
      return;
    }
    tables.slice(0, 4).forEach((t, i) => this.device.queue.writeBuffer(this.dustIrAll, i * 16 * DIR_ROWS, dustIrTable(t) as Float32Array<ArrayBuffer>));
  }

  /** Select the dust IR rows of band table `block` for the marches encoded next. */
  selectIr(enc: GPUCommandEncoder, block: number) {
    if (this.irBlocks <= 1) return;
    enc.copyBufferToBuffer(this.dustIrAll, Math.min(block, this.irBlocks - 1) * 16 * DIR_ROWS, this.dustIr, 0, 16 * DIR_ROWS);
  }

  /**
   * Residency and fills for this frame (encoded before the march). `eye` is
   * the display eye (world), `velocity` world units per second, `pix` the
   * footprint per unit distance. `radiation` is the stellar grid's 16 regions,
   * valid once `deposited` (light groups freeze on the first).
   */
  encode(enc: GPUCommandEncoder, eye: V3, velocity: V3, pix: number, radiation: GPUBuffer | null, deposited: boolean, radiationValid: boolean, flagsCount = false, primary = true) {
    const sc = this.scene;
    const f = new Uint32Array(12), ff = new Float32Array(f.buffer);
    ff[4] = pix; ff[5] = 1e-7;
    f[8] = 1; f[9] = this.frameIndex; f[10] = sc?.tree.roots.length ?? 0; f[11] = flagsCount ? 0x80000000 : 0;
    this.device.queue.writeBuffer(this.frame, 0, f);
    if (!sc) { (globalThis as { __vtReady?: boolean }).__vtReady = this.settled; return; }
    const frame = ++this.frameIndex;
    const eyes: VtEye[] = [{ eye, pix }];
    for (const t of VT_PREDICT_S) eyes.push({ eye: [eye[0] + velocity[0] * t, eye[1] + velocity[1] * t, eye[2] + velocity[2] * t], pix });
    const jobs = sc.content.flatMap((c,i)=>{
      const m=sc.tree.systems[i]!;
      const local=eyes.map(e=>({...e,eye:[0,1,2].map(j=>m[j]!*e.eye[0]+m[j+4]!*e.eye[1]+m[j+8]!*e.eye[2]+m[j+12]!) as V3}));
      return sc.res.select(i,c,local,{frame,lightLevel:sc.content.length>1?0:VT_LIGHT_LEVEL});
    });
    if (primary && this.hvic && this.hvicInputs && this.building === sc.key) {
      const bandsKey = this.currentBandsKey();
      const fullKey = sc.key + '|' + bandsKey;
      if (!this.hvic.matches(sc.tree, fullKey) && this.bandSolvingKey !== fullKey) {
        this.scheduleBandSolve(sc, bandsKey);
      }
    }
    this.upload(sc);
    const dust = jobs.filter(j => j.kind === 0);
    this.fills += dust.length;
    sc.pendingLight.push(...jobs.filter(j => j.kind === 2));
    if (dust.length) {
      sc.fill.encode(enc, dust, { systems: this.systems, tables: this.tables, data: sc.fillData, gasMaps: sc.gas.maps,
        gasBounds: sc.gas.bounds, wisp: this.wisp, wispSampler: this.wispSampler, nodes: this.nodes });
    }
    // Every deposit rewrites the groups' band flux (each filter deposits its
    // own bands); the first also places them, and they then hold (the light
    // bricks' shadows are filled from those centres).
    if ((deposited || !sc.lightsFrozen) && radiation && radiationValid) {
      const p = enc.beginComputePass({ label: 'vt light groups' });
      p.setPipeline(this.lightGroupsPipe);
      let bindings = this.lightBindings.get(radiation);
      if (!bindings) {
        bindings = [];
        this.lightBindings.set(radiation, bindings);
      }
      const phase = sc.lightsFrozen ? 1 : 0;
      p.setBindGroup(0, bindings[phase] ??= this.device.createBindGroup({ layout: this.lgLayout, entries: [
        { binding: 12, resource: { buffer: radiation } }, { binding: 13, resource: { buffer: this.lgParams[phase]! } },
        { binding: 14, resource: { buffer: this.tables } }, { binding: 15, resource: { buffer: this.systems } }] }));
      p.dispatchWorkgroups(sc.content.length);
      p.end();
      sc.lightsFrozen = true;
    }
    if (sc.lightsFrozen && sc.pendingLight.length) {
      this.fills += sc.pendingLight.length;
      this.encodeLight(enc, sc, sc.pendingLight);
      sc.pendingLight = [];
    }
    (globalThis as { __vtReady?: boolean }).__vtReady = this.settled;
  }

  hvic?: Hvic;

  /**
   * Re-solve HVIC in the background for a same-scene band/IR/dust-optics change.
   * Keeps the active bank displaying complete old lighting until the inactive bank
   * finishes, then swaps atomically (no crossfade, no fallback to 8-group light).
   */
  private scheduleBandSolve(sc: VtScene, bandsKey: string): void {
    const fullKey = sc.key + '|' + bandsKey;
    const gen = ++this.bandGen;
    this.bandSolvingKey = fullKey;
    const inputs = this.hvicInputs!;
    const hvic = this.hvic!;
    this.bandBuilt = this.withHvicLock(async () => {
      // Yield a microtask so the current frame's spectra/writeFrame submit lands first.
      await Promise.resolve();
      const cancelled = () => this.scene !== sc || this.bandGen !== gen;
      if (cancelled()) return;
      const bank = await hvic.solveAll(
        { tree: sc.tree, packets: sc.packets, key: sc.key },
        () => { const g = inputs.froxelBg(), vt = this.bindGroup(); return g && vt && [g, vt]; },
        {
          encodeSpectra: enc => inputs.encodeSpectra(enc, sc.tree.roots.length),
          cancelled,
        },
      );
      if (bank === null || cancelled()) return;
      hvic.activate(sc, bandsKey, bank);
      this.fills++;
      if (this.bandGen === gen) this.bandSolvingKey = '';
      (globalThis as { __vtReady?: boolean }).__vtReady = this.settled;
      this.onReady?.();
    }).catch(e => {
      if (this.bandGen === gen) this.bandSolvingKey = '';
      console.error('hvic band solve failed', e);
    });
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
    if (sc.prims.length && t.count !== sc.primsAt) {
      sc.primsAt = t.count;
      let offset=0;
      const chunks=sc.prims.map((ps,i)=>{const a=attachPrims(t,i,ps,offset);offset+=a.length/24;return a;});
      const pr=new Float32Array(offset*24);
      let at=0;
      for(const a of chunks){new Uint32Array(pr.buffer).set(new Uint32Array(a.buffer),at);at+=a.length;}
      if (pr.byteLength > this.prims.size) {
        this.prims.destroy();
        this.prims = this.device.createBuffer({ label: 'vt prims', size: pr.byteLength,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
        sc.bg = undefined;
      }
      if (pr.byteLength) Q.writeBuffer(this.prims, 0, pr as Float32Array<ArrayBuffer>);
      // attachPrims wrote prim words on nodes the GPU already holds.
      for (const i of t.dirty) Q.writeBuffer(this.nodes, 4 * i, t.nodes as Uint32Array<ArrayBuffer>, i, 1);
      t.dirty.clear();
    }
  }

  private encodeLight(enc: GPUCommandEncoder, sc: VtScene, jobs: VtFillJob[]) {
    const d = this.device;
    for (let s = 0; s < jobs.length; s += 128) {
      const batch = jobs.slice(s, s + 128);
      const jb = d.createBuffer({ size: 16 * batch.length, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      d.queue.writeBuffer(jb, 0, new Uint32Array(batch.flatMap(j => [j.node, j.slot, j.kind, j.system])));
      const p = enc.beginComputePass({ label: 'vt fill light' });
      p.setPipeline(this.fillLightPipe);
      p.setBindGroup(0, d.createBindGroup({ layout: this.flLayout, entries: [
        { binding: 0, resource: { buffer: jb } }, { binding: 1, resource: { buffer: this.lightStaging } }] }));
      p.setBindGroup(1, this.bindGroup()!);
      p.dispatchWorkgroups(batch.length);
      p.end();
      batch.forEach((j, i) => {
        const o = sc.pool.origin({ group: 'light', slot: j.slot & 0xFFFFF, sub: 0, flat: false });
        [sc.pool.l0, sc.pool.l1].forEach((tex, a) => enc.copyBufferToTexture(
          { buffer: this.lightStaging, offset: (2 * i + a) * 6400 * 4, bytesPerRow: 256, rowsPerImage: VT_LIGHT_STORED },
          { texture: tex, origin: o }, [VT_LIGHT_STORED, VT_LIGHT_STORED, VT_LIGHT_STORED]));
      });
      sc.fill.applyNodes(enc, jb, this.nodes);
    }
  }

  /** Group VT_GROUP for this scene (or the empty tree before the first build). */
  bindGroup(): GPUBindGroup | null {
    const sc = this.scene;
    if (sc?.bg) return sc.bg;
    const B = VT_BINDINGS, v3 = (t: GPUTexture) => t.createView({ dimension: '3d' });
    const atlas = sc ? sc.pool : null;
    const bg = this.device.createBindGroup({ label: 'vt', layout: this.layout, entries: [
      { binding: B.systems, resource: { buffer: this.systems } }, { binding: B.nodes, resource: { buffer: this.nodes } },
      { binding: B.prims, resource: { buffer: this.prims } }, { binding: B.tables, resource: { buffer: this.tables } },
      { binding: B.comp, resource: { buffer: this.comp } }, { binding: B.frame, resource: { buffer: this.frame } },
      { binding: B.c1, resource: v3(atlas?.c1 ?? this.flatAtlas) },
      { binding: B.l0, resource: v3(atlas?.l0 ?? this.flatAtlas) },
      { binding: B.l1, resource: v3(atlas?.l1 ?? this.flatAtlas) }, { binding: B.gamerLut, resource: v3(this.lut) },
      { binding: B.sampler, resource: this.sampler }, { binding: B.stats, resource: { buffer: this.stats } },
      { binding: B.neb, resource: { buffer: this.neb } }, { binding: B.nebFrame, resource: { buffer: this.nebFrame } },
      { binding: B.dustIr, resource: { buffer: this.dustIr } },
      { binding: B.gas, resource: (sc?.gas.maps ?? this.flatMaps).createView({ dimension: '2d-array' }) },
      { binding: B.gasSampler, resource: this.gasSampler },
    ] });
    if (sc) sc.bg = bg;
    return bg;
  }

  /** Telemetry: the GPU counters (content misses, overlap drops, spans, samples). */
  async readStats(): Promise<{ contentMiss: number; overlapDrop: number; stepCaps: number; spans: number; samples: number; cpuMissed: number }> {
    const rb = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const e = this.device.createCommandEncoder();
    e.copyBufferToBuffer(this.stats, 0, rb, 0, 16);
    this.device.queue.submit([e.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const s = new Uint32Array(rb.getMappedRange().slice(0));
    rb.destroy();
    // The march adds 0x10000 to word 1 per ray that hit its step cap (hang guard telemetry).
    return { contentMiss: s[0]!, overlapDrop: s[1]! & 0xffff, stepCaps: s[1]! >>> 16, spans: s[2]!, samples: s[3]!, cpuMissed: this.missed };
  }
  resetStats() { this.device.queue.writeBuffer(this.stats, 0, new Uint32Array(4)); if (this.scene) this.scene.res.missed = 0; }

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

  debugTree(channel: 'dust' | 'gas' | 'ionised' | 'light'): VtDebugNode[] {
    const sc = this.scene;
    if (!sc) return [];
    const t = sc.tree, out: VtDebugNode[] = [];
    const missing = channel === 'light' ? sc.res.missing.light : sc.res.missing.dust;
    const held = (n: number) => {
      const empty = (t.word(n, VtNodeWord.dust) & VT_EMPTY) !== 0;
      return channel === 'light' ? !!sc.res.lightOf(n)
        : channel === 'gas' ? !empty && t.word(n, VtNodeWord.child) === 0 : !!sc.res.slotOf(n);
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
  poolStats() { return this.scene ? { ...this.scene.pool.bytes(), nodes: this.scene.tree.count, evicted: this.scene.res.evicted, select: this.scene.res.stats } : null; }

  destroy() {
    if (this.scene) this.destroyScene(this.scene);
    this.hvic?.buffer.destroy();
    for (const b of [this.systems, this.nodes, this.prims, this.tables, this.comp, this.frame, this.stats, this.neb, this.nebFrame, this.dustIr, this.dustIrAll, ...this.lgParams, this.lightStaging]) b.destroy();
  }
}

export { vtCellSize };
