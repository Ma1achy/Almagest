import type { VtTree } from './tree';

const SOURCES = 16384;
export const HV_SIDE = 80;
export const HV_PROBES = HV_SIDE * HV_SIDE * 6; // 38,400
export const HV_STRIDE = 15; // 60 bytes per record
export const HV_BANK_WORDS = 4 * HV_PROBES * HV_STRIDE; // 2,304,000 u32 (9,216,000 B)
export const HV_RECORD_BYTES = HV_PROBES * HV_STRIDE * 4; // 2,304,000 B per system

// Exact byte size of HvData in hvic.wgsl:
// params(16) + build(16) + fade(16) + ranges(64) = 112
// sources(16384*32) + lut(8385*16) + roots(4096*16) + owners(16384*4)
// sigma(256*256*64*2) + stars(256*256*32*4) + outer(24*24*6*128*4)
// ms(38400*32) + records(2 banks * 4 systems * 38400 * 60) = 38,997,120 B (< 40 MB).
export const HV_BYTES =
  112
  + SOURCES * 32
  + 8385 * 16
  + 4096 * 16
  + SOURCES * 4
  + 256 * 256 * 64 * 2
  + 256 * 256 * 32 * 4
  + 24 * 24 * 6 * 128 * 4
  + HV_PROBES * 32
  + 2 * 4 * HV_RECORD_BYTES;

const NONE_BANK = 0xffffffff;
const GATHER_SLICE = 1280; // 30 slices per system (~4-5 ms/frame, zero hitch)
const GRID_Z_SLICE = 16;   // 4 slices per system (~1-2 ms/frame)
const MS_ORDERS_PER_SLICE = 5; // 2 slices per system (~2 ms/frame)
const CROSSFADE_FRAMES = 4; // <= 4 frames under the no-settling rule

export function specializeHvic(shader: string): string {
  return shader;
}

type BuildStage = 'idle' | 'lut' | 'grid' | 'outer' | 'gather' | 'ms' | 'swap';

export class Hvic {
  readonly buffer: GPUBuffer;
  private tree?: VtTree;
  generation = '';
  private reuseCut = false;
  private pipes: Map<string, GPUComputePipeline>;
  systems = 0;
  spectraNeeded = false;

  // Double-buffered generation state: activeBank is displayed while buildBank builds.
  private activeBank = NONE_BANK;
  private activeSystems = 0;
  private prevBank = NONE_BANK;
  private prevSystems = 0;
  private buildBank = 0;
  private blend = 1.0;
  private fadeStep = 0;

  // Incremental work cursor
  private stage: BuildStage = 'idle';
  private buildSys = 0;
  private sliceCursor = 0;
  private msOrder = 0;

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
    this.writeHeader(0, 0);
  }

  /** True while an incremental build is in progress or a 4-frame crossfade is finishing. */
  get pending(): boolean {
    return this.stage !== 'idle' || this.blend < 1.0;
  }

  /** True when the incremental build queue still has GPU work to submit. */
  get building(): boolean {
    return this.stage !== 'idle';
  }

  /** Byte offset of the currently active generation bank inside `buffer`. */
  get activeRecordOffset(): number {
    const recordsOffset = HV_BYTES - 2 * 4 * HV_RECORD_BYTES;
    return recordsOffset + (this.activeBank === 1 ? 4 * HV_RECORD_BYTES : 0);
  }

  get activeBankIndex(): number {
    return this.activeBank;
  }

  get blendFactor(): number {
    return this.blend;
  }

  private writeHeader(sliceStart: number, sliceCount: number): void {
    const header = new Uint32Array(12);
    const f32 = new Float32Array(header.buffer);
    header[0] = this.activeBank >>> 0;
    header[1] = this.activeSystems >>> 0;
    header[2] = this.buildSys >>> 0;
    header[3] = this.reuseCut ? 1 : 0;
    header[4] = this.buildBank >>> 0;
    header[5] = sliceStart >>> 0;
    header[6] = sliceCount >>> 0;
    header[7] = this.prevBank >>> 0;
    f32[8] = this.blend;
    f32[9] = this.prevSystems;
    this.device.queue.writeBuffer(this.buffer, 0, header);
  }

  prepare(scene: { tree: VtTree; packets: number[][][]; key: string }, bands: string): void {
    const key = scene.key + '|' + bands;
    if (this.tree === scene.tree && key === this.generation) return;
    this.reuseCut = this.tree === scene.tree && this.activeBank !== NONE_BANK;
    this.tree = scene.tree;
    this.generation = key;
    this.systems = scene.tree.roots.length;
    // Finish any in-flight crossfade before reusing the inactive bank for the next build.
    if (this.blend < 1.0) {
      this.blend = 1.0;
      this.fadeStep = CROSSFADE_FRAMES;
      this.prevBank = NONE_BANK;
      this.prevSystems = 0;
    }
    // Build into the inactive bank so activeBank stays immutable and displayed until complete.
    this.buildBank = this.activeBank === 0 ? 1 : 0;
    this.stage = 'lut';
    this.buildSys = 0;
    this.sliceCursor = 0;
    this.msOrder = 0;
    this.spectraNeeded = true;
    const data = new Float32Array(4 * (4 + SOURCES * 2));
    let count = 0;
    scene.packets.forEach((packets, s) => {
      const start = count;
      for (const source of packets) {
        if (count >= SOURCES) throw Error('HVIC catalogue capacity exceeded');
        data.set(source, 16 + 8 * count++);
      }
      const { first, dims } = scene.tree.roots[s]!;
      if (first + dims[0] * dims[1] * dims[2] > 4096) throw Error('HVIC root capacity exceeded');
      data.set([start, count, first, 0], 4 * s);
    });
    // ranges starts at byte 48 (after params, build, fade).
    this.device.queue.writeBuffer(this.buffer, 48, data.subarray(0, 16 + 8 * count));
  }

  /** Advance one bounded GPU slice or one crossfade step. Returns true iff displayed lighting changed. */
  encode(enc: GPUCommandEncoder, systems: number, bg: GPUBindGroup, vt: GPUBindGroup): boolean {
    if (this.stage === 'idle') {
      if (this.blend < 1.0) {
        this.fadeStep = Math.min(CROSSFADE_FRAMES, this.fadeStep + 1);
        this.blend = this.fadeStep >= CROSSFADE_FRAMES ? 1.0 : this.fadeStep / CROSSFADE_FRAMES;
        if (this.blend >= 1.0) {
          this.prevBank = NONE_BANK;
          this.prevSystems = 0;
        }
        this.writeHeader(0, 0);
        return true;
      }
      return false;
    }

    if (this.stage === 'swap') {
      this.stage = 'idle';
      this.prevBank = this.activeBank;
      this.prevSystems = this.activeSystems;
      this.activeBank = this.buildBank;
      this.activeSystems = systems;
      this.fadeStep = 1;
      this.blend = 1 / CROSSFADE_FRAMES;
      this.writeHeader(0, 0);
      return true;
    }

    const stage = this.stage;
    const sliceStart = this.sliceCursor;
    let sliceCount = 0;
    if (stage === 'grid') sliceCount = Math.min(GRID_Z_SLICE, 64 - sliceStart);
    else if (stage === 'outer') sliceCount = 3;
    else if (stage === 'gather') sliceCount = Math.min(GATHER_SLICE, HV_PROBES - sliceStart);
    this.writeHeader(sliceStart, sliceCount);

    const pass = enc.beginComputePass({ label: `HVIC ${stage}` });
    pass.setBindGroup(0, bg);
    pass.setBindGroup(1, vt);
    const dispatch = (name: string, x: number, y = 1, z = 1) => {
      pass.setPipeline(this.pipes.get(name)!);
      pass.dispatchWorkgroups(x, y, z);
    };

    if (stage === 'lut') {
      dispatch('hv_lut', 17, 9);
      this.stage = 'grid';
      this.sliceCursor = 0;
    } else if (stage === 'grid') {
      dispatch('hv_grid', 16, 32, sliceCount);
      this.sliceCursor += sliceCount;
      if (this.sliceCursor >= 64) {
        this.stage = 'outer';
        this.sliceCursor = 0;
      }
    } else if (stage === 'outer') {
      dispatch('hv_outer', 24, 24, sliceCount);
      this.sliceCursor += sliceCount;
      if (this.sliceCursor >= 6) {
        this.stage = 'gather';
        this.sliceCursor = 0;
      }
    } else if (stage === 'gather') {
      dispatch('hv_gather', sliceCount);
      this.sliceCursor += sliceCount;
      if (this.sliceCursor >= HV_PROBES) {
        this.stage = 'ms';
        this.msOrder = 0;
        this.sliceCursor = 0;
      }
    } else if (stage === 'ms') {
      const end = Math.min(10, this.msOrder + MS_ORDERS_PER_SLICE);
      for (let i = this.msOrder; i < end; i++) {
        dispatch(i === 0 ? 'hv_ms0' : i % 2 ? 'hv_odd' : 'hv_even', Math.ceil(HV_PROBES / 64));
      }
      this.msOrder = end;
      if (this.msOrder >= 10) {
        dispatch('hv_pack', Math.ceil(HV_PROBES / 64));
        if (this.buildSys + 1 < systems) {
          this.buildSys++;
          this.stage = 'grid';
          this.sliceCursor = 0;
          this.msOrder = 0;
        } else {
          this.stage = 'swap';
        }
      }
    }
    pass.end();
    return false;
  }
}
