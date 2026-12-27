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
import { heard } from '../../core/spawn';
import { UniformWrites } from '../gpu/uniform-writes';
import { retire } from '../gpu/retired';
import { VT_COMP_ROWS, VT_FRAME_BYTES, VT_NEB_FRAME_BYTES, VT_NEB_ROWS, VT_STATS_BYTES, VtStatsWord } from './bindings';
import { DIR_BLOCKS, DIR_ROWS } from './dust-ir';
import type { FillPieces } from './fill';
import { vtCellSize } from '../../universe/lattice';
import { VT_COLOUR_ROWS, VT_FRAME_ROWS, VT_NODE_WORDS, VT_SYSTEM_FLOATS, VT_SYSTEM_ROWS, VtFrameRows, VtSysRows, VtPrimKind } from './layout';
import type { FlowScene } from './flow';
import { fineCentre, type VtPrimSource } from './prim-source';
import type { V3 } from './residency';
import type { CellView } from '../../universe/octree';
import { TreeFrame } from './tree-frame';
import { MAX_NODES, VtTree } from './tree';
import { rayParts, unsound } from './sound';
import { originIn, systemAnchor, viewSystems } from './origin';
import { Starlight, eyeRows } from './starlight';
import type { GalaxyStructureContext } from '../../makers/galaxy/subsystems/galaxy-field';
import { regionScore } from './hii-light';
import { VtHii } from '../../kinds/nebula/hii-gpu';
import { sumOn, VtSum, type SumRegion } from '../../kinds/nebula/hii-sum';
import { VtPn, pnSmooth } from '../../kinds/nebula/pn-gpu';
import { VtTiles } from './tiles';
import { VtShells } from '../../kinds/remnant/maps.gpu';
import { VtStudy } from '../study/study-gpu';
import { type VtBuilt, type VtScene, type VtSceneInput, type GalaxyBands, type VtDebugNode, MAX_SYSTEMS, PN_SMOOTH_ROWS, VT_BUDGET } from './scene';
import { buildScene } from './scene-build';
import { vtBindGroup, vtBindGroupLayout } from './group';
import { debugTree, probe, readStats, wholeTree } from './scene-look';
import { writeFrameRows, writeLuts, copyNebula, selectIr, type LutBuffers } from './frame-rows';
import { VtStore } from './store';
import { eyeRow, PN_ROW, systemRow, TABLE_ROWS } from './table-rows';
import { uploadNodes, packPrims, flowSystem } from './scene-upload';


export class VtHost {
  readonly layout: GPUBindGroupLayout;
  private systems: GPUBuffer; private viewSystems: GPUBuffer; private nodes: GPUBuffer; private prims: GPUBuffer; private tables: GPUBuffer;
  private comp: GPUBuffer; private frame: GPUBuffer; private stats: GPUBuffer; private neb: GPUBuffer; private nebFrame: GPUBuffer;
  private dustIr: GPUBuffer; private dustIrAll: GPUBuffer;
  private sampler: GPUSampler; private gasSampler: GPUSampler;
  private starlight: Starlight;
  /** What outlives a scene. */
  private store: VtStore;
  private readonly hii: VtHii;
  private readonly sum: VtSum;
  private sumRegions: SumRegion[] = [];
  /** Remnants and wind shells, planetary nebulae, and the texture of small 3d tiles. */
  private readonly shells: VtShells;
  private readonly pn: VtPn;
  private readonly tiles: VtTiles;
  /** The one studied nebula of the scene (study/). */
  readonly study: VtStudy;
  private studyAt = -1;
  private studyGroup: GPUTexture | null = null;
  private studyShown = false;
  private tilesAt = -1; private atlasesAt = -1;
  /** Colours of the regions' lines and stars (VtSysRow.colour): 4 band tables of each galaxy. */
  private coloursAll: GPUBuffer;
  scene: VtScene | null = null;
  /** A scene with no gas-bearing galaxy: no tree (the march walks nothing). */
  private emptyKey = '';
  private building = '';
  /** Fill jobs encoded for the current scene (the march's mean restarts when content changes). */
  private fills = 0;
  private frameIndex = 0;
  private sent?: UniformWrites;
  private get uniforms() { return this.sent ??= new UniformWrites(); }
  get rowVersion() { return this.uniforms.version + this.tiles.version + this.hii.atlas.version + this.shells.maps.version; }
  private cutForFrame = new TreeFrame();
  gather(view: CellView, velocity: V3) { this.cutForFrame.gather(this.scene, view, velocity); }
  /** The camera origin (scene units, doubles). */
  private origin: V3 = [0, 0, 0];
  /** The eye, scene units. */
  private eyeAt: V3 = [0, 0, 0];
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
    flows.holds = f => flowSystem(this.scene, f) >= 0;
    const S = GPUBufferUsage.STORAGE, CD = GPUBufferUsage.COPY_DST, U = GPUBufferUsage.UNIFORM, CS = GPUBufferUsage.COPY_SRC;
    const buf = (label: string, size: number, usage: number) => device.createBuffer({ label, size, usage });
    this.layout = vtBindGroupLayout(device);
    this.systems = buf('vt systems', 256 * 4, S | CD);
    this.viewSystems = buf('vt systems (view)', 256 * 4, S | CD);
    this.nodes = buf('vt nodes', MAX_NODES * VT_NODE_WORDS * 4, S | CD | CS);
    this.prims = buf('vt prims', 96 * 4096, S | CD);
    this.tables = buf('vt tables', 16 * TABLE_ROWS, S | CD | CS);
    // First in the queue: nothing of a galaxy shows without it.
    const marched = march(this.layout);
    this.hii = new VtHii(device, this.layout);
    this.tiles = new VtTiles(device);
    this.sum = new VtSum(device, this.layout, this.tiles);
    this.shells = new VtShells(device, this.layout);
    this.pn = new VtPn(device, this.tiles);
    this.study = new VtStudy(device);
    this.study.onReady = () => { this.fills++; this.onReady?.(); };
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
    this.flatMaps = device.createTexture({ label: 'no maps', size: [1, 1, 2], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING });
    this.flatAtlas = device.createTexture({ label: 'no atlas', size: [1, 1, 1], dimension: '3d', format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC });
    this.store = new VtStore(device, VT_BUDGET);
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
  get holding() {
    return this.awaiting && !this.trouble && (!this.active || this.scene?.records !== this.input?.catalogue?.splats);
  }
  get sceneKey(): string { return this.scene?.key ?? this.emptyKey; }
  /** Built and lit: what a converged capture waits for. */
  get settled(): boolean { return this.active && this.building === this.sceneKey && !this.sum.busy && !this.hii.waiting && !this.shells.waiting && !this.pn.pending && !this.study.waiting; }
  /** Changes whenever what the march reads changes (scene, filled bricks). */
  get version(): string { return `${this.sceneKey}|${this.again}.${this.fills}${this.flows.active ? `|${this.flows.version}` : ''}${this.study.id ? `|${this.study.id}.${this.study.version}` : ''}`; }

  /** Start building a scene version (asynchronous: the gas maps); the previous one renders until it is ready. */
  setScene(inp: VtSceneInput): void {
    if (inp.key === this.building) return;
    this.building = inp.key; this.failed = null;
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
    const turn = this.turn = {};
    this.built = this.build(inp, () => this.turn !== turn).then(sc => {
      if (this.turn !== turn) { if (sc) this.destroyScene(sc); return; }
      // Builds overlap and can finish out of order, and the previous scene
      // renders meanwhile: the shared buffers change with the swap, not before.
      // A galaxy that the tree refuses ends it here, with the previous scene whole.
      const old = this.scene; let shown: VtScene | null;
      if (old) this.sum.release(old.tree);
      try { shown = this.store.show(sc); } catch (e) { if (sc) this.destroyScene(sc); throw e; }
      old?.light.destroy();
      shown?.commit();
      this.scene = shown;
      this.cutForFrame = new TreeFrame();
      this.doubted = false;
      this.failed = null;
      this.emptyKey = sc ? '' : inp.key;
      this.fills = 0;
      this.onReady?.();
    }).catch(e => { if (this.turn === turn) { this.failed = `the scene was not built: ${e}`; this.onReady?.(); } console.error('vt scene build failed', e); });
    (globalThis as { __vtReady?: boolean }).__vtReady = false;
  }

  /** The newest build. Its key does not tell it: after a doubt the same scene is made again. */
  private turn: object = {};
  private input: VtSceneInput | null = null;
  private again = 0;
  /** What the card holds may not be what was sent: no galaxy keeps anything until all is made anew. */
  private doubted = false;
  /** Bricks, maps and tables recorded as filled were not: build the scene anew. The old one is drawn until then. */
  forget(): void {
    this.uniforms.forget();
    if (this.scene) this.scene.tableKey = this.scene.bandsKey = '';
    this.again++;
    this.doubted = true;
    if (!this.input) return;
    this.building = '';
    this.setScene(this.input);
  }

  private async build(inp: VtSceneInput, late: () => boolean): Promise<VtBuilt | null> {
    await this.ready;
    return buildScene(this.device, this.store, this.starlight, inp, late, () => !this.scene, scene => this.write(scene), this.doubted ? null : this.scene);
  }
  /** Writes a scene's rows into the buffers every scene shares. Only for the scene that is shown. */
  private write(scene: VtScene): void {
      const { shells, pn } = scene.shared, Q = this.device.queue;
      Q.writeBuffer(this.store.fillData, 0, scene.fillData as Float32Array<ArrayBuffer>);
      // A galaxy that stays keeps its maps. What the card itself found of them stands in the table: read before the new rows come, put back after.
      const { stays } = scene, rows = () => { this.uniforms.forget(this.tables); Q.writeBuffer(this.tables, 0, scene.tables as Float32Array<ArrayBuffer>); };
      this.hii.setScene(scene.hii, this.tables, () => { this.shells.setScene(shells, this.tables, rows, stays); }, stays);
      this.sum.reset(); this.sumRegions = this.hii.sumRegions();
      this.pn.setScene(pn, PN_ROW, stays);
      Q.writeBuffer(this.systems, 0, scene.tree.systemBuffer() as Float32Array<ArrayBuffer>);
      Q.writeBuffer(this.stats, 0, new Uint32Array(VT_STATS_BYTES / 4));
      this.writeOrigin(scene);
    }

  /**
   * Move the camera origin. Only the march's transforms and the anchor rows
   * change: no tree, table, page or key depends on the origin.
   */
  setOrigin(origin: V3, eye: V3 = origin) {
    this.lost = unsound({ 'camera origin': origin, eye });
    if (this.lost) return;
    if (origin.every((x, i) => x === this.origin[i]) && eye.every((x, i) => x === this.eyeAt[i])) return;
    this.origin = [...origin]; this.eyeAt = [...eye];
    if (this.scene) this.writeOrigin(this.scene);
  }
  private writeOrigin(sc: VtScene) {
    const Q = this.uniforms.writer(this.device.queue), local = sc.frames.map(f => originIn(sc.frame, f, this.origin)), eyes = sc.frames.map(f => originIn(sc.frame, f, this.eyeAt));
    this.misplaced = unsound(Object.fromEntries(sc.places.flatMap((p, i) => [
      [`place of galaxy ${i} from the camera`, p.centre.map((c, k) => c - this.origin[k]!)], [`camera in the frame of galaxy ${i}`, local[i]!]])));
    if (this.misplaced) return;
    Q.writeBuffer(this.viewSystems, 0, viewSystems(sc.tree.systemBuffer().subarray(0, sc.places.length * VT_SYSTEM_FLOATS), sc.places, local, this.origin) as Float32Array<ArrayBuffer>);
    local.forEach((l, i) => {
      Q.writeBuffer(this.tables, VtFrameRows.byte(2 * i, 'places'), Float32Array.of(...l, 0, ...fineCentre(l)[0]!, 0));
      const row = systemRow(i);
      const anchor = systemAnchor(sc.tables.subarray(4 * row, 4 * (row + VT_SYSTEM_ROWS)), l, eyes[i]!);
      Q.writeBuffer(this.tables, VtSysRows.byte(row, 'anchor'), anchor as Float32Array<ArrayBuffer>);
    });
  }

  /** One that was built and never shown. What a shown one borrowed is the store's. */
  private destroyScene(sc: VtBuilt) { sc.gas.destroy(); sc.light.destroy(); }

  /**
   * What the picture's bands see of each galaxy (its band rows), and the frame rows: the bounds over all of them.
   * `light` holds the multiple-scattering factor and boost.
   */
  writeFrame(galaxies: readonly GalaxyBands[], dustOn: number, light: { fMs: number; boost: number }, stepK = 0) {
    writeFrameRows(this.uniforms.writer(this.device.queue), this.tables, this.tableRows, this.gamerBounds, this.scene, galaxies, dustOn, light, stepK);
  }

  /** The dust IR rows of each galaxy: of the display's band table (block 0) and of each supplementary filter's. */
  setLuts(galaxies: readonly GalaxyBands[], key: string) {
    if (key === this.lastIr) return;
    this.lastIr = key;
    if (galaxies[0]?.study) this.study.see(galaxies[0].study);
    ({ blocks: this.irBlocks, systems: this.irSystems } = writeLuts(this.device.queue, this.luts, galaxies));
  }
  private get luts(): LutBuffers { return { tables: this.tables, dustIr: this.dustIr, dustIrAll: this.dustIrAll, coloursAll: this.coloursAll }; }

  /** The rows l_nebula reads, for a march that carries several layers: those of every galaxy, one after another. */
  copyNebula(enc: GPUCommandEncoder, block: number, to: GPUBuffer, at: number) { copyNebula(enc, this.luts, this.irBlocks, block, to, at); }

  /** The nebulae's smooth light of the scene shown: made anew when its galaxies are. */
  private smooth: { of: VtScene | null; light: (Float64Array | null)[] } = { of: null, light: [] };
  private get smoothLight() {
    if (this.smooth.of !== this.scene) this.smooth = { of: this.scene, light: this.scene?.shared.pn.map(g => g && pnSmooth(g)) ?? [] };
    return this.smooth.light;
  }
  /** Changes with what smoothNebulae gives, but for the bands. */
  get nebulaKey(): string { return this.smoothLight.map((l, i) => l ? `${l.reduce((s, x) => s + x, 0)} ${this.pn.left[i] ?? ''}` : 0).join(); }
  /** Band light of the nebulae that the old stars of each galaxy carry (stellar-spectra.wgsl spectra_merge): PN_SMOOTH_ROWS rows a galaxy, with the colours of band table `block`. */
  smoothNebulae(galaxies: readonly GalaxyBands[], block: number): Float32Array<ArrayBuffer> {
    const out = new Float32Array(4 * PN_SMOOTH_ROWS * MAX_SYSTEMS);
    this.smoothLight.forEach((l, s) => {
      const left = this.pn.left[s], tables = galaxies[Math.min(s, galaxies.length - 1)]?.nebula, colours = tables?.[Math.min(block, tables.length - 1)];
      if (l && colours) for (let r = 0; r < PN_SMOOTH_ROWS; r++) for (let c = 0; c < 3; c++) for (let a = 0; a < 4; a++) out[4 * (PN_SMOOTH_ROWS * s + r) + c]! += l[4 * r + a]! * (left?.[a] ?? 1) * colours[4 * a + c]!;
    });
    return out;
  }

  /** Select the dust IR rows of band table `block` for the marches encoded next. */
  selectIr(enc: GPUCommandEncoder, block: number) { if (this.irBlocks > 1) this.uniforms.forget(this.tables); selectIr(enc, this.luts, this.irBlocks, this.irSystems, block); }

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
    f[8] = 1; f[10] = sc?.content.length ?? 0; f[11] = flagsCount ? 0x80000000 : 0;
    // A camera that is nowhere sees no galaxies: rays from it have no end.
    const bad = this.lost ?? this.misplaced ?? unsound({ eye, 'camera velocity': velocity, 'pixel size': [pix], ...(obs && rayParts(obs)) });
    if (bad) { f[10] = 0; ff[4] = 1; }
    if (bad && bad !== this.refused) console.error(`vt: no galaxies drawn, ${bad}`);
    this.refused = bad;
    if (bad || !sc) this.uniforms.write(this.device.queue, this.frame, 0, f);
    if (bad) return;
    if (this.frameIndex % 120 === 119) heard(this.watch(), 'The counters of the volume could not be read');
    if (!sc) { (globalThis as { __vtReady?: boolean }).__vtReady = this.settled; return; }
    const frame = ++this.frameIndex;
    const dust = this.cutForFrame.fills(sc, eye, velocity, pix, frame);
    this.upload(sc);
    const at = sc.tree.systems.map(m => [0, 1, 2].map(j => !m ? 0 : m[j]! * eye[0] + m[j + 4]! * eye[1] + m[j + 8]! * eye[2] + m[j + 12]!) as V3);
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
    this.uniforms.write(this.device.queue, this.frame, 0, f);
    this.fills += dust.length;
    if (dust.length) {
      this.store.fill.encode(enc, dust, { systems: this.systems, tables: this.tables, data: this.store.fillData, gasMaps: this.store.gas!.maps,
        gasBounds: this.store.gas!.bounds, wisp: this.wisp, wispSampler: this.wispSampler, nodes: this.nodes }, by);
    }
    (globalThis as { __vtReady?: boolean }).__vtReady = this.settled;
    (globalThis as { __vtLight?: unknown }).__vtLight = this.starlightStats;
  }

  /** Remnants, bubbles and planetary nebulae for this eye: their prims, rows and maps, and the tree's new nodes and prims. */
  private objects(enc: GPUCommandEncoder, sc: VtScene, eye: V3, ahead: V3, half: number, pix: number) {
    const local = sc.frames.map(f => originIn(sc.frame, f, eye));
    const looks = sc.tree.systems.map((m, i) => {
      if (!m) return { eye: local[i]!, ahead, half };
      const a = [0, 1, 2].map(j => m[j]! * ahead[0] + m[j + 4]! * ahead[1] + m[j + 8]! * ahead[2]), l = Math.hypot(...a);
      return { eye: local[i]!, ahead: a.map(x => x / l) as V3, half };
    });
    const nebulae = this.pn.choose(this.tables, local, pix);
    if (nebulae) { sc.prims = sc.fixed.map((p, i) => [...p, ...nebulae[i]!]); sc.primsAt = -1; this.fills++; }
    this.pn.maps(this.tables, local, pix);
    this.study.look(local[0]!, pix, 1000 * sc.kpcPerUnit * sc.places[0]!.scale);
    this.upload(sc);
    const shells = this.shells.encode(enc, this.bindGroup()!, this.tables, looks, pix);
    this.fills += shells.built;
    this.uniforms.write(this.device.queue, this.tables, VtFrameRows.byte(0, 'shells'), Float32Array.of(shells.least));
  }
  /** Every map this view asks for, built now: a capture does not wait for the next frames to bring them. */
  async whenMapped(eye: V3, ahead: V3, half: number, pix: number): Promise<void> {
    for (let k = 0; k < 64 && this.scene && !this.refused; k++) {
      const enc = this.device.createCommandEncoder({ label: 'vt maps' });
      this.objects(enc, this.scene, eye, ahead, half, pix);
      this.device.queue.submit([enc.finish()]);
      if (this.study.waiting) await this.study.ready();
      else if (!this.shells.waiting && !this.pn.pending) return;
      if (this.pn.pending) await this.pn.arrived();
    }
  }

  private upload(sc: VtScene) {
    const t = sc.tree, Q = this.device.queue;
    uploadNodes(Q, this.nodes, t);
    if (sc.prims.length && (t.made !== sc.primsAt || this.flows.version !== this.flowsAt || this.study.version !== this.studyAt)) {
      this.studyAt = this.study.version;
      sc.primsAt = t.made;
      this.flowsAt = this.flows.version;
      const pr = packPrims(sc, this.flows.prims, this.study.id === null ? null : this.study.prim(1000 * sc.kpcPerUnit * sc.places[0]!.scale));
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
  /** It holds a studied nebula, which has kernels of its own too (engine/study/study-wgsl.ts). One with carried gas shows none. */
  get studied(): boolean { return this.study.id !== null && !this.carries; }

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
      this.uniforms.write(this.device.queue, this.tables, 16 * eyeRow(i), eyeRows(local, sc.gasMass[i]));
    });
    if (sc.bandsKey !== bands) {
      sc.bandsKey = bands;
      this.starlight.encodeBands(p, sc.light, peak, this.bindGroup()!);
    }
    this.starlight.encodeEye(p, sc.light, peak, this.bindGroup()!);
  }
  /** Whether any galaxy has H II regions of its own (region_froxel). */
  get regions(): boolean { return !!this.scene?.hii.regions.length && !this.refused; }
  /** The regions drawn from rows of their own and how much each shows from this eye (engine/gpu/dust-shafts.ts). */
  brightRegions(eye: V3): { of: object; seat: number; score: number }[] {
    const sc = this.scene;
    if (!sc || this.refused) return [];
    const at = sc.tree.systems.map(m => m && [0, 1, 2].map(j => m[j]! * eye[0] + m[j + 4]! * eye[1] + m[j + 8]! * eye[2] + m[j + 12]!) as V3 | null);
    return sc.hii.regions.flatMap(r => at[r.system] && r.row >= 0 && r.share > 0 && r.stars > 0 ? [{ of: r, seat: r.row, score: r.share * regionScore(r, at[r.system]!) }] : []);
  }
  /** The table the march reads the dust's own light from. */
  get eyeLight(): GPUTexture { return this.scene?.light.eye ?? this.flatAtlas; }
  /** The last fill of the starlight tables and its memory. */
  get starlightStats() { const l = this.scene?.light; return l ? { ...l.stats, systems: l.systems, total: l.budget.total, compact: l.budget.compact, gasMass: this.scene!.gasMass } : null; }

  /** Group VT_GROUP for this scene (or the empty tree before the first build). `fill`: points in the scene frame, not relative to the camera origin. */
  bindGroup(fill = false, stats = this.stats): GPUBindGroup | null {
    const sc = this.scene, library = this.flows.library;
    sc?.carried?.keep(this.device, this.tiles);
    // A piece that arrives brings a new texture: both groups of the scene must be made again.
    if (this.libraryAt !== library.version) { this.libraryAt = library.version; if (sc) sc.bg = sc.fillBg = undefined; }
    if (this.studyGroup !== this.study.texture) { this.studyGroup = this.study.texture; if (sc) sc.bg = sc.fillBg = undefined; }
    if (this.studyShown !== this.studied) { this.studyShown = this.studied; if (sc) sc.bg = sc.fillBg = undefined; }
    const atlases = this.hii.atlas.version + this.shells.maps.version;
    if (this.atlasesAt !== atlases) { this.atlasesAt = atlases; if (sc) sc.bg = sc.fillBg = undefined; }
    if (this.tilesAt !== this.tiles.version) { this.tilesAt = this.tiles.version; if (sc) sc.bg = sc.fillBg = undefined; }
    const held = fill ? sc?.fillBg : sc?.bg;
    if (held && stats === this.stats) return held;
    const bg = vtBindGroup(this.device, { layout: this.layout, systems: fill ? this.systems : this.viewSystems, nodes: this.nodes, prims: this.prims, tables: this.tables, comp: this.comp, frame: this.frame,
      stats, neb: this.neb, nebFrame: this.nebFrame, dustIr: this.dustIr, sampler: this.sampler, gasSampler: this.gasSampler, lut: this.lut, library: this.studied ? this.study : library,
      c1: sc ? this.store.pool.c1 : this.flatAtlas, gas: this.store.gas?.maps ?? this.flatMaps, hii: this.hii.atlas.texture ?? this.flatMaps, tiles: this.tiles.texture, shell: this.shells.maps.texture ?? this.flatMaps });
    if (sc && stats === this.stats) sc[fill ? 'fillBg' : 'bg'] = bg;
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
  get omitted() {
    return this.scene && !this.refused ? {
      nebulaMaps: this.pn.omitted, regionMaps: this.hii.omitted, remnantMaps: this.shells.omitted, cells: this.scene.tree.refused,
    } : undefined;
  }
  get counts(): Record<string, number> {
    if (!this.scene || this.refused) return {};
    const regions = this.scene.hii.regions.filter(r => r.row >= 0 && r.share > 0).length;
    return { galaxies: this.galaxies, regions, remnants: this.scene.shared.shells.prims.length, remnantMaps: this.shells.count, nebulae: this.pn.count };
  }
  get galaxies(): number { return this.refused ? 0 : this.scene?.content.length ?? 0; }
  private cut = 0; private full: VtTree | null = null;
  private watching = false;
  /** Rays the march gave up on are a fault somewhere before it. They are said aloud, now and then. */
  private async watch() {
    if (this.watching) return;
    this.watching = true;
    try {
      const { walkCut, singleCut, stepCut } = await this.readStats(), cut = walkCut + singleCut;
      if (cut > this.cut) console.error(`vt: ${cut} rays were cut short: their walk through the tree did not end (${stepCut} more by their steps)`);
      this.cut = cut;
      const tree = this.scene?.tree, full = tree?.refused ?? 0;
      if (full && tree !== this.full) { this.full = tree!; console.error(`vt: the tree is full (${tree!.count} of ${tree!.room} nodes), ${full} cells stay coarse`); }
    } finally { this.watching = false; }
  }

  /** Telemetry: the GPU counters (bindings.ts VtStatsWord). */
  async readStats(): Promise<Record<keyof typeof VtStatsWord | 'cpuMissed', number>> { return { ...await readStats(this.device, this.stats), cpuMissed: this.missed }; }
  resetStats() { this.cut = 0; this.device.queue.writeBuffer(this.stats, 0, new Uint32Array(VT_STATS_BYTES / 4)); if (this.scene) this.scene.res.missed = 0; }

  /** The scene's one tree, open to contents the march does not read (the dark matter view's clumps). None before it is built or without gas. */
  get sceneTree(): VtTree | undefined { return this.scene?.tree; }

  /** The tree's root level (the octree view and the Level of detail shader view count levels from it). */
  get rootLevel(): number | null {
    const sc = this.scene;
    return sc ? sc.tree.level(sc.tree.roots[0]!.first) : null;
  }

  /** For the diagnostics overlay (scene-look.ts). */
  debugTree(channel: 'dust' | 'gas' | 'ionised'): VtDebugNode[] { return this.scene ? debugTree(this.scene, channel) : []; }
  wholeTree() { return this.scene ? wholeTree(this.scene) : { nodes: [], bounds: [] }; }

  /** For the diagnostics cursor (scene-look.ts). */
  probe(o: V3, d: V3, pix: number) { return this.scene ? probe(this.scene, o, d, pix) : null; }

  /** The gas model and its tables, of each galaxy whose gas is in the tree (engine/gpu/numbers.ts). */
  get gasLayers(): { ctx: GalaxyStructureContext; params: Float32Array; hydrogen: Float32Array }[] {
    return this.scene?.gas.layers.map((l, i) => ({ ctx: this.scene!.ctxs[i]!, params: l.params, hydrogen: l.hydrogen })) ?? [];
  }

  /** Pool use (slots) and residency for telemetry. */
  poolStats() { return this.scene ? { sum: this.sum.bricks(), ...this.store.pool.bytes(), nodes: this.scene.tree.count, nodeRoom: this.scene.tree.room, coarse: this.scene.tree.refused, evicted: this.scene.res.evicted, select: this.scene.res.stats, starlight: this.starlightStats } : null; }

  destroy() {
    this.building = ''; this.input = null; this.turn = {};
    this.scene?.light.destroy();
    this.store.destroy(); this.hii.destroy(); this.sum.destroy(); this.shells.destroy(); this.pn.destroy(); this.study.destroy(); this.tiles.destroy();
    for (const b of [this.coloursAll, this.systems, this.viewSystems, this.nodes, this.prims, this.tables, this.comp, this.frame, this.stats, this.neb, this.nebFrame, this.dustIr, this.dustIrAll]) b.destroy();
  }
}

export { vtCellSize };
export { MAX_SYSTEMS, vtSceneVolume, VT_BUDGET, VT_CONTENT_CAP, VT_PREDICT_S, type GalaxyBands, type VtGalaxy, type VtSceneInput } from './scene';
