import type { VtTree } from './tree';

export const HV_SOURCES = 16384;
export const HV_LUT_N = 8385;
export const HV_SIDE = 80;
export const HV_PROBES = HV_SIDE * HV_SIDE * 6; // 38,400
export const HV_STRIDE = 15; // 60 bytes per record
export const HV_BANK_WORDS = 4 * HV_PROBES * HV_STRIDE; // 2,304,000 u32 (9,216,000 B)
export const HV_RECORD_BYTES = HV_PROBES * HV_STRIDE * 4; // 2,304,000 B per system
export const HV_RANGES_OFFSET = 48; // after params(16) + build(16) + fade(16)
export const HV_SOURCES_OFFSET = HV_RANGES_OFFSET + 2 * 4 * 16; // 176

// Exact byte size of HvData in hvic.wgsl:
// header(48) + ranges(2*4*16) + sources(2*16384*32) + lut(2*8385*16) + owners(16384*4)
// + sigma(256*256*64*2) + stars(256*256*32*4) + outer(24*24*6*128*4)
// + ms(38400*32) + records(2 banks * 4 systems * 38400 * 60) = 39,590,096 B (< 40 MB).
export const HV_BYTES =
  HV_SOURCES_OFFSET
  + 2 * HV_SOURCES * 32
  + 2 * HV_LUT_N * 16
  + HV_SOURCES * 4
  + 256 * 256 * 64 * 2
  + 256 * 256 * 32 * 4
  + 24 * 24 * 6 * 128 * 4
  + HV_PROBES * 32
  + 2 * 4 * HV_RECORD_BYTES;

const NONE_BANK = 0xffffffff;
/** Probes per hv_gather submit (6 submits per system; each slice owns its own header+submit). */
export const HV_GATHER_SLICE = 6400;

export interface HvicSolveScene {
  tree: VtTree;
  packets: number[][][];
  key: string;
}

export interface HvicSolveOptions {
  encodeSpectra?: (enc: GPUCommandEncoder) => void;
  cancelled?: () => boolean;
}

/** The light grid's and the tree's bind groups, as they stand now. */
export type HvicBindings = () => [GPUBindGroup, GPUBindGroup] | null;

export class Hvic {
  readonly buffer: GPUBuffer;
  private tree?: VtTree;
  generation = '';
  private pipes: Map<string, GPUComputePipeline>;
  systems = 0;

  // Double-buffered generation state: activeBank (ranges, sources, lut, records)
  // remains completely immutable while solveAll writes into the inactive bank.
  private activeBank = NONE_BANK;
  private activeSystems = 0;
  private _solving = false;

  constructor(private device: GPUDevice, module: GPUShaderModule, layouts: GPUBindGroupLayout[]) {
    this.buffer = device.createBuffer({
      label: 'HVIC root channels',
      size: HV_BYTES,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
    });
    const layout = device.createPipelineLayout({ bindGroupLayouts: layouts });
    this.pipes = new Map(
      ['hv_grid', 'hv_lut', 'hv_outer', 'hv_gather', 'hv_ms0', 'hv_even', 'hv_odd', 'hv_pack'].map(entryPoint => [
        entryPoint,
        device.createComputePipeline({ label: entryPoint, layout, compute: { module, entryPoint } }),
      ]),
    );
    this.writeHeader(0, 0, 0, 0, false);
  }

  /** A solve is running into the inactive bank. */
  get pending(): boolean {
    return this._solving;
  }

  /** Byte offset of the currently active generation bank's records inside `buffer`. */
  get activeRecordOffset(): number {
    const recordsOffset = HV_BYTES - 2 * 4 * HV_RECORD_BYTES;
    return recordsOffset + (this.activeBank === 1 ? 4 * HV_RECORD_BYTES : 0);
  }

  /** Byte offset of the currently active generation bank's ranges inside `buffer`. */
  get activeRangesOffset(): number {
    return HV_RANGES_OFFSET + (this.activeBank === 1 ? 4 * 16 : 0);
  }

  /** Byte offset of the currently active generation bank's sources inside `buffer`. */
  get activeSourcesOffset(): number {
    return HV_SOURCES_OFFSET + (this.activeBank === 1 ? HV_SOURCES * 32 : 0);
  }

  get activeBankIndex(): number {
    return this.activeBank;
  }

  /** True iff the active bank already matches this tree and generation key. */
  matches(tree: VtTree, generationKey: string): boolean {
    return this.activeBank !== NONE_BANK && this.tree === tree && this.generation === generationKey;
  }

  private writeHeader(buildBank: number, buildSys: number, sliceStart: number, sliceCount: number, reuseCut: boolean): void {
    const header = new Uint32Array(12);
    header[0] = this.activeBank >>> 0;
    header[1] = this.activeSystems >>> 0;
    header[2] = buildSys >>> 0;
    header[3] = reuseCut ? 1 : 0;
    header[4] = buildBank >>> 0;
    header[5] = sliceStart >>> 0;
    header[6] = sliceCount >>> 0;
    header[7] = NONE_BANK;
    this.device.queue.writeBuffer(this.buffer, 0, header);
  }

  /**
   * Solve the whole light cache for `scene` into the inactive bank; the active
   * one stays as it is. Each slice has its own header and submit, and waits
   * for the last, so frames of the scene on show are drawn in between.
   * Returns the solved bank, or null if cancelled.
   */
  async solveAll(
    scene: HvicSolveScene,
    bindings: HvicBindings,
    opts?: HvicSolveOptions,
  ): Promise<number | null> {
    let groups = bindings();
    if (!groups || opts?.cancelled?.()) return null;
    const bank = this.activeBank === 0 ? 1 : 0;
    const reuseCut = this.tree === scene.tree && this.activeBank !== NONE_BANK;
    const systems = scene.tree.roots.length;

    const ranges = new Float32Array(16);
    const sources = new Float32Array(HV_SOURCES * 8);
    let count = 0;
    scene.packets.forEach((packets, s) => {
      const start = count;
      for (const source of packets) {
        if (count >= HV_SOURCES) throw Error('HVIC catalogue capacity exceeded');
        sources.set(source, 8 * count++);
      }
      const { first } = scene.tree.roots[s]!;
      ranges.set([start, count, first, 0], 4 * s);
    });
    // Write strictly into the inactive bank's ranges and sources regions.
    this.device.queue.writeBuffer(this.buffer, HV_RANGES_OFFSET + bank * 64, ranges);
    if (count > 0) {
      this.device.queue.writeBuffer(this.buffer, HV_SOURCES_OFFSET + bank * HV_SOURCES * 32, sources.subarray(0, 8 * count));
    }

    type Call = [entry: string, x: number, y?: number, z?: number];
    let spectra = true;
    /** One slice; false once the solve is cancelled. */
    const slice = async (label: string, sys: number, start: number, n: number, calls: Call[]): Promise<boolean> => {
      if (opts?.cancelled?.()) return false;
      const now = bindings();
      if (!now) return false;
      // A resize or a larger catalogue rebuilt the group between slices: the
      // solve's own state is in `buffer`, but the spectra may be in a new one.
      if (now[0] !== groups![0]) spectra = true;
      groups = now;
      this.writeHeader(bank, sys, start, n, reuseCut);
      const enc = this.device.createCommandEncoder({ label });
      if (spectra) opts?.encodeSpectra?.(enc);
      spectra = false;
      const pass = enc.beginComputePass({ label });
      pass.setBindGroup(0, groups[0]);
      pass.setBindGroup(1, groups[1]);
      for (const [name, x, y = 1, z = 1] of calls) {
        pass.setPipeline(this.pipes.get(name)!);
        pass.dispatchWorkgroups(x, y, z);
      }
      pass.end();
      this.device.queue.submit([enc.finish()]);
      await this.device.queue.onSubmittedWorkDone();
      return !opts?.cancelled?.();
    };

    this._solving = true;
    try {
      if (!await slice('HVIC lut', 0, 0, 0, [['hv_lut', 17, 9]])) return null;
      const msGroups = Math.ceil(HV_PROBES / 64);
      const orders = Array.from({ length: 10 }, (_, i): Call => [i === 0 ? 'hv_ms0' : i % 2 ? 'hv_odd' : 'hv_even', msGroups]);
      for (let s = 0; s < systems; s++) {
        if (!await slice(`HVIC grid s${s}`, s, 0, 64, [['hv_grid', 16, 32, 64], ['hv_outer', 24, 24, 6]])) return null;
        for (let p0 = 0; p0 < HV_PROBES; p0 += HV_GATHER_SLICE) {
          const n = Math.min(HV_GATHER_SLICE, HV_PROBES - p0);
          if (!await slice(`HVIC gather s${s} ${p0}`, s, p0, n, [['hv_gather', n]])) return null;
        }
        if (!await slice(`HVIC orders s${s}`, s, 0, 0, [...orders, ['hv_pack', msGroups]])) return null;
      }
      return bank;
    } finally {
      this._solving = false;
    }
  }

  /** Atomically activate a completed bank (no crossfade, no post-load settling). */
  activate(scene: { tree: VtTree; key: string }, bands: string, bank: number): void {
    this.tree = scene.tree;
    this.generation = scene.key + '|' + bands;
    this.systems = scene.tree.roots.length;
    this.activeBank = bank;
    this.activeSystems = this.systems;
    this.writeHeader(bank, 0, 0, 0, false);
  }

  /** Clear active state when switching to a gas-free / empty scene. */
  deactivate(): void {
    this.tree = undefined;
    this.generation = '';
    this.systems = 0;
    this.activeBank = NONE_BANK;
    this.activeSystems = 0;
    this.writeHeader(0, 0, 0, 0, false);
  }
}
