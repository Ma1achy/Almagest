import { attempt, failed, succeeded, type Result } from '../../../../core/result';
import { heard } from '../../../../core/workers/spawn';
import { sayFault, type Answer, type PlaceAsked, type Take } from '../../../../universe/address/faces';
import { Readings, type Watch } from '../../../../universe/address/readings';
import { window, type Moment } from '../../../../universe/time/clock';
import type { SunNow } from '../../../../makers/cosmos/magnetism/star/sun-rows';
import { existingWork, hasWorkers, work } from '../../../../engine/run/jobs';
import type { Passing } from '../../../../engine/run/level/passing';
import type { Vector3 } from '../../../../core/math/vec';
import { parsecM } from '../../../../core/physics/constants';
import { cameraFocalPx } from '../../../../engine/render/camera/flight/state';
import { NEAR_M } from '../../../../engine/render/debug-picture/view';
import type { FlatFrame, Host } from '../../../../engine/render/frame/hosts';
import type { Lease } from '../../../../engine/render/gpu/lease.gpu';
import { compiled, computePipeline, renderPipeline } from '../../../../engine/render/gpu/pipelines.gpu';
import { channelsOf, type Channels } from '../../../../engine/render/picture/bands';
import type { LightScene } from '../../../../engine/render/picture/contract';
import { sight } from '../../../../engine/render/picture/projection';
import type { SurfaceHitEncodeStep } from '../../../../engine/render/picture/screen.gpu';
import { PIECES_A_PASS, ThreadRows } from '../corona/threads/rows';
import { BandClock, cellsOf, columnsOf, PARTS, workOn, type Round } from '../../../../engine/render/light/band-clock.gpu';
import { CarriedHits, KEPT_BYTES } from '../../../../engine/render/light/carried/pass.gpu';
import { sameView, type CarriedBody, type CarriedView } from '../../../../engine/render/light/carried/view';
import { StarTableCache } from './cache';
import {
  addStarLampsAndFallback,
  daylightWhiteBalance,
  meanDiscWm2Sr,
  packStars,
  reachPxOf,
  RESOLVED_DISC_PX,
  STAR_FLAG_FEEDING,
  STAR_FLAG_NEUTRON,
  STAR_HEADER_VEC4S,
  starComposeUniformWords,
  type PackedStars,
  type StarInput,
} from './pack';
import { LAID, strongestPoles } from '../sun/sunspots';
import type { StarPictureRecord, StarSpace } from './records';
import { starComposeCode, starKeepCode, starNetBuildCode, starOverCode, starFamilies, starPresentCode, starThreadCode } from './shader-code';

// source: OURS, one ray at once so that a star stands in the first picture, then as many as let the finest threads of its spots lie smooth; the original took four to nine
const STAGES = [1, 8] as const, STAGES_OF_FOUR = [1, 2] as const;
// source: feeding/index.wgsl and neutron/index.wgsl, which send four rays of their own from a pixel
const sendsFour = ({ flags }: PackedStars) => (flags & (STAR_FLAG_FEEDING | STAR_FLAG_NEUTRON)) !== 0;
const stagesOf = (packed: PackedStars): readonly [first: number, whole: number] => sendsFour(packed) ? STAGES_OF_FOUR : STAGES;
const BAND_ROWS = 8;
const NET_MAP_SIDE = 1024;
const NET_SLICE_ROWS = 128;

interface StarPipelines {
  readonly composeLayout: GPUBindGroupLayout;
  readonly threads: GPURenderPipeline;
  readonly keep: GPUComputePipeline;
  readonly overLayout: GPUBindGroupLayout;
  readonly over: GPUComputePipeline;
  readonly netLayout: GPUBindGroupLayout;
  readonly netBuild: GPUComputePipeline;
  readonly presentLayout: GPUBindGroupLayout;
  readonly present: GPURenderPipeline;
}

type PipelineFault = { readonly kind: 'pipeline'; readonly label: string; readonly message: string; readonly cause?: unknown };

async function buildPipelines(device: GPUDevice): Promise<Result<StarPipelines, PipelineFault>> {
  const modules = attempt(() => {
    const format = navigator.gpu.getPreferredCanvasFormat();
    const threadMod = device.createShaderModule({ label: 'Star corona threads', code: starThreadCode() });
    const keepMod = device.createShaderModule({ label: 'Star thread keep', code: starKeepCode() });
    const overMod = device.createShaderModule({ label: 'Star thread over', code: starOverCode() });
    const netMod = device.createShaderModule({ label: 'Pulsar web map', code: starNetBuildCode() });
    const presentMod = device.createShaderModule({ label: 'Star picture present', code: starPresentCode() });
    const composeLayout = device.createBindGroupLayout({
      label: 'Star picture compose',
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'uint', viewDimension: '2d' } },
        { binding: 4, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'float', viewDimension: '3d' } },
        { binding: 5, visibility: GPUShaderStage.COMPUTE, sampler: { type: 'filtering' } },
        { binding: 6, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ],
    });
    const overLayout = device.createBindGroupLayout({
      label: 'Star thread over',
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'unfilterable-float', viewDimension: '2d' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
        { binding: 3, visibility: GPUShaderStage.COMPUTE, storageTexture: { access: 'write-only', format: 'rgba32uint', viewDimension: '2d' } },
      ],
    });
    const netLayout = device.createBindGroupLayout({
      label: 'Pulsar web map',
      entries: [
        { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ],
    });
    const presentLayout = device.createBindGroupLayout({
      label: 'Star picture present',
      entries: [
        { binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'uniform' } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
      ],
    });
    return { format, threadMod, keepMod, overMod, netMod, presentMod, composeLayout, overLayout, netLayout, presentLayout };
  }, cause => ({ kind: 'pipeline', label: 'Stars', message: 'Could not open star picture shaders. ' + String(cause), cause } as const));
  if (!modules.ok) return modules;

  const { format, threadMod, keepMod, overMod, netMod, presentMod, composeLayout, overLayout, netLayout, presentLayout } = modules.value;
  const add: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one' };
  const alpha: GPUBlendState = {
    color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  };
  const pipes = await compiled([
    renderPipeline(device, 'Star corona threads', {
      label: 'Star corona threads',
      layout: 'auto',
      primitive: { topology: 'triangle-strip' },
      vertex: { module: threadMod, entryPoint: 'thread_corner' },
      fragment: { module: threadMod, entryPoint: 'thread_pixel', targets: [{ format: 'rgba16float', blend: { color: add, alpha: add } }] },
    }),
    computePipeline(device, 'Star thread keep', {
      label: 'Star thread keep',
      layout: 'auto',
      compute: { module: keepMod, entryPoint: 'keep' },
    }),
    computePipeline(device, 'Star thread over', {
      label: 'Star thread over',
      layout: device.createPipelineLayout({ label: 'Star thread over', bindGroupLayouts: [overLayout] }),
      compute: { module: overMod, entryPoint: 'overStep' },
    }),
    computePipeline(device, 'Pulsar web map', {
      label: 'Pulsar web map',
      layout: device.createPipelineLayout({ label: 'Pulsar web map', bindGroupLayouts: [netLayout] }),
      compute: { module: netMod, entryPoint: 'maps' },
    }),
    renderPipeline(device, 'Star picture present', {
      label: 'Star picture present',
      layout: device.createPipelineLayout({ label: 'Star picture present', bindGroupLayouts: [presentLayout] }),
      vertex: { module: presentMod, entryPoint: 'starCorner' },
      fragment: { module: presentMod, entryPoint: 'starPresent', targets: [{ format, blend: alpha }] },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater-equal' },
    }),
  ]);
  if (!pipes.ok) return failed(pipes.error);
  const [threads, keep, over, netBuild, present] = pipes.value;
  return succeeded({ composeLayout, threads, keep, overLayout, over, netLayout, netBuild, presentLayout, present });
}

const SAMPLED_WORDS = 256;
function sampleOf({ buffer, byteOffset, length }: Float32Array<ArrayBuffer>): string {
  const words = new Uint32Array(buffer, byteOffset, length), step = Math.max(1, Math.floor(length / SAMPLED_WORDS));
  let hash = 2166136261;
  for (let i = 0; i < length; i += step) hash = Math.imul(hash ^ words[i]!, 16777619);
  return `${length}:${hash >>> 0}`;
}

// source: Fowler, Noll & Vo, FNV-1a over the packed words: the same numbers are the same picture
function contentOf({ headers, tables, starCount, threadPass, told }: PackedStars): string {
  let hash = 2166136261;
  for (const { buffer, byteOffset, length } of [headers, tables]) for (const word of new Uint32Array(buffer, byteOffset, length)) hash = Math.imul(hash ^ word, 16777619);
  const threads = threadPass ? [...threadPass.sets ?? [], ...(threadPass.layers ?? []).flatMap(layer => layer.sets)].map(set => sampleOf(set.points)) : [];
  return [starCount, tables.length, hash >>> 0, ...threads, told].join('.');
}

// source: pack.ts, the camera of a packed star looks along minus z with y upwards; the picture's looks along z with y downwards
const pictured = (ways: readonly number[], at: number): Vector3 => [ways[at]!, -ways[at + 1]!, -ways[at + 2]!];
function viewFrom({ width, height, focalPx, ways, distancesM, emitterIds }: PackedStars, inputs: readonly StarInput[], channels: Channels): CarriedView {
  const bodies = emitterIds.map((slot, i): CarriedBody => {
    const { address, radiusM, temperatureK } = inputs[slot - 1]!.record, at = 12 * i;
    return { slot, address, way: pictured(ways, at), distanceM: distancesM[i]!, axes: [3, 6, 9].map(k => pictured(ways, at + k)), solidM: radiusM, glowWm2Sr: meanDiscWm2Sr(temperatureK, channels) };
  });
  return { width, height, focalPx, bodies };
}

interface Job { readonly key: string; readonly light: number | string; readonly view: CarriedView; readonly packed: PackedStars; readonly bodies: readonly Round[]; stage: number; round: number; cell: number; laid: boolean }
function roundsOf({ headers, starCount, width, height, focalPx }: PackedStars): Round[] {
  return Array.from({ length: starCount }, (_, slot) => {
    const row = headers.subarray(slot * STAR_HEADER_VEC4S * 4);
    return { rowPx: height / 2 - row[24]! * focalPx, columnPx: width / 2 + row[23]! * focalPx, reachPx: Math.max(1, row[19]!) * row[5]! };
  });
}

type Composer = { readonly families: readonly string[]; made?: Result<GPUComputePipeline, PipelineFault> };

function buildComposer(device: GPUDevice, layout: GPUBindGroupLayout, families: ReturnType<typeof starFamilies>) {
  const label = 'Star picture compose ' + families.join(' ');
  const module = attempt(() => device.createShaderModule({ label, code: starComposeCode(families) }),
    cause => ({ kind: 'pipeline', label, message: 'Could not open the star picture shader. ' + String(cause), cause } as const));
  return module.ok ? computePipeline(device, label, {
    label,
    layout: device.createPipelineLayout({ label, bindGroupLayouts: [layout] }),
    compute: { module: module.value, entryPoint: 'composeStars' },
  }) : Promise.resolve(module);
}

export async function openStars({ device }: Lease, take: Take): Promise<Host<FlatFrame>> {
  return new StarPictureHost(device, take);
}

class StarPictureHost implements Host<FlatFrame> {
  readonly name = 'body';
  readonly needs = ['scene', 'points', 'views', 'pass', 'reading'] as const;
  readonly reusable = true;
  readonly chipMs = null;
  drawnRows = 0;
  private standing?: CarriedView;
  private readonly carried: CarriedHits;
  private computed = '';
  private shownLight?: number | string;
  private toldNow = '';
  private toldShown?: string;
  private steppedS?: number;
  private job?: Job;
  private readonly clock: BandClock;
  get surfaceRevision(): string { return this.carried.revision; }

  private readonly cache = new StarTableCache(() => hasWorkers() ? existingWork() ?? work() : undefined);
  private readonly surfaces = new Readings<SunNow | null>({ face: 'stars', wake: () => this.wakeCallback?.(), read: (asked, watch) => this.laidAt(asked, watch) });
  private uniformBuf?: GPUBuffer;
  private headersBuf?: GPUBuffer;
  private tablesBuf?: GPUBuffer;
  private hitsBuf?: GPUBuffer;
  private presentUniformBuf?: GPUBuffer;
  private overStateBuf?: GPUBuffer;
  private threadLightTex?: GPUTexture;
  private threadKeptTex?: GPUTexture;
  private netTex?: GPUTexture;
  private netSampler?: GPUSampler;
  private builtWebKey = '';
  private lastWidth = 0;
  private lastHeight = 0;
  private lastWb: readonly [number, number, number] = [1, 1, 1];
  private wakeCallback?: () => void;
  private ready?: Result<StarPipelines, PipelineFault>;
  private building = false;
  private readonly composers: Composer[] = [];

  constructor(
    private readonly device: GPUDevice,
    private readonly take: Take,
  ) {
    this.clock = new BandClock(device);
    this.carried = new CarriedHits(device, () => this.wakeCallback?.());
    this.cache.onReady(() => this.wakeCallback?.());
  }

  get waiting(): boolean {
    return this.building || !!this.job || this.carried.waiting || this.composers.some(({ made }) => !made) || this.cache.waiting || this.cache.takeOver.moving || this.surfaces.late.length > 0;
  }

  get bytes(): number {
    let total = this.carried.bytes;
    for (const buf of [this.uniformBuf, this.headersBuf, this.tablesBuf, this.hitsBuf, this.presentUniformBuf, this.overStateBuf]) {
      total += buf?.size ?? 0;
    }
    if (this.threadLightTex) total += this.threadLightTex.width * this.threadLightTex.height * 8;
    if (this.threadKeptTex) total += this.threadKeptTex.width * this.threadKeptTex.height * 16;
    if (this.netTex) total += this.netTex.width * this.netTex.height * this.netTex.depthOrArrayLayers * 8;
    return total;
  }

  private fault(frame: FlatFrame, says: string): boolean {
    const faults = frame.reading?.faults;
    if (faults && !faults.includes(says)) faults.push(says);
    return false;
  }

  private ensureBuffer(current: GPUBuffer | undefined, size: number, usage: GPUBufferUsageFlags, label: string): GPUBuffer {
    const aligned = Math.max(16, Math.ceil(size / 16) * 16);
    if (current && current.size >= aligned) return current;
    current?.destroy();
    return this.device.createBuffer({ label, size: aligned, usage });
  }

  private ensureTextures(width: number, height: number): void {
    const { device } = this;
    if (!this.threadKeptTex || this.threadKeptTex.width !== width || this.threadKeptTex.height !== height) {
      this.threadLightTex?.destroy();
      this.threadKeptTex?.destroy();
      this.threadLightTex = device.createTexture({
        label: 'Star threads light',
        size: [width, height],
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      this.threadKeptTex = device.createTexture({
        label: 'Star threads kept',
        size: [width, height],
        format: 'rgba32uint',
        usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
      });
    }
    if (!this.netTex) {
      this.netTex = device.createTexture({
        label: 'Pulsar web empty',
        size: [2, 2, 2],
        dimension: '3d',
        format: 'rgba16float',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
    }
    this.netSampler ??= device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge', addressModeW: 'clamp-to-edge' });
  }

  private readonly laidAt = async (asked: PlaceAsked, watch: Watch): Promise<Answer<SunNow | null>> => {
    const face = await this.take('stars');
    if (!face.ok) return face;
    watch(face.value);
    const star = await face.value.of(asked);
    return star.ok ? succeeded(star.value.laid && strongestPoles(star.value.laid)) : star;
  };

  private laidOn({ address, traits }: StarPictureRecord, moment: Moment): SunNow | undefined {
    if (!traits.photosphere) return undefined;
    const answer = this.surfaces.at({ address, moment: window(moment, LAID).number * LAID });
    return answer?.ok && answer.value || undefined;
  }

  private collectInputs(frame: FlatFrame, emitterOf: (address: string) => number, focalPx?: number): StarInput[] {
    const view = frame.points?.view;
    if (!view) return [];
    const spaces: StarSpace[] = frame.scene.spaces;
    return spaces.flatMap((space, i) => {
      const axis = sight(view, i), unitM = space.frame.unitPc * parsecM;
      return (space.stars ?? []).map(record => ({
        record, sight: axis, frame: i, unitM, emitterId: emitterOf(record.address),
        laid: focalPx !== undefined && reachPxOf({ record, sight: axis }, focalPx) >= RESOLVED_DISC_PX ? this.laidOn(record, record.moment) : undefined,
      }));
    });
  }

  private encodeNetBuild(encoder: GPUCommandEncoder, pipes: StarPipelines, packed: PackedStars): void {
    if (!packed.webSeeds || !packed.webKey || packed.webKey === this.builtWebKey) return;
    const { device } = this;
    const { count, split, a, b, full, amp, seeds } = packed.webSeeds;
    const side = NET_MAP_SIDE + 2;
    const stride = Math.ceil(side / 32) * 32;
    this.netTex?.destroy();
    this.netTex = device.createTexture({
      label: 'Pulsar web map',
      size: [side, side, 2],
      dimension: '3d',
      format: 'rgba16float',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    const seedBuf = device.createBuffer({ label: 'Pulsar web seeds', size: seeds.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const cellsBuf = device.createBuffer({ label: 'Pulsar web cells', size: 16 * stride * NET_SLICE_ROWS, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    device.queue.writeBuffer(seedBuf, 0, seeds);
    const jobBufs: GPUBuffer[] = [];
    for (let y = 0; y < side; y += NET_SLICE_ROWS) {
      const rows = Math.min(NET_SLICE_ROWS, side - y);
      const jobBuf = device.createBuffer({ label: 'Pulsar web job', size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      jobBufs.push(jobBuf);
      const words = new Uint32Array(12);
      words.set([NET_MAP_SIDE, count, count * split, y]);
      new Float32Array(words.buffer).set([a, b, full, amp], 4);
      words[8] = rows;
      words[9] = stride;
      device.queue.writeBuffer(jobBuf, 0, words);
      const group = device.createBindGroup({
        layout: pipes.netLayout,
        entries: [
          { binding: 0, resource: { buffer: jobBuf } },
          { binding: 1, resource: { buffer: seedBuf } },
          { binding: 2, resource: { buffer: cellsBuf } },
        ],
      });
      const pass = encoder.beginComputePass({ label: 'Build pulsar web map' });
      pass.setPipeline(pipes.netBuild);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(Math.ceil(side / 8), Math.ceil(rows / 8));
      pass.end();
      encoder.copyBufferToTexture(
        { buffer: cellsBuf, bytesPerRow: 8 * stride, rowsPerImage: rows },
        { texture: this.netTex, origin: [0, y, 0] },
        [side, rows, 2],
      );
    }
    this.builtWebKey = packed.webKey;
    heard(device.queue.onSubmittedWorkDone().finally(() => {
      seedBuf.destroy();
      cellsBuf.destroy();
      for (const buf of jobBufs) buf.destroy();
    }), 'Cleanup pulsar web staging buffers');
  }

  private renderThreadSets(
    encoder: GPUCommandEncoder,
    pipes: StarPipelines,
    lightView: GPUTextureView,
    viewRows: Float32Array<ArrayBuffer>,
    sets: readonly { readonly points: Float32Array<ArrayBuffer>; readonly perCurve: number }[],
    clearAlpha: number,
    tempBuffers: GPUBuffer[],
  ): void {
    const { device } = this;
    let first = true;
    const list = sets.length ? sets : [null];
    for (const set of list) {
      const points = set ? set.points : null;
      const perCurve = set ? set.perCurve : 2;
      const pieces = points ? (points.length / 8 / perCurve) * (perCurve - 1) : 0;
      const stepCount = Math.max(1, pieces);
      for (let at = 0; at < stepCount; at += PIECES_A_PASS) {
        const rp = encoder.beginRenderPass({
          label: 'Star threads',
          colorAttachments: [{
            view: lightView,
            loadOp: first ? 'clear' : 'load',
            storeOp: 'store',
            clearValue: [0, 0, 0, clearAlpha],
          }],
        });
        first = false;
        if (points && pieces > 0) {
          const rows = viewRows.slice();
          rows[ThreadRows.float('up', 'points')] = perCurve;
          const uBuf = device.createBuffer({ label: 'Thread view', size: rows.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
          const pBuf = device.createBuffer({ label: 'Thread points', size: points.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
          device.queue.writeBuffer(uBuf, 0, rows);
          device.queue.writeBuffer(pBuf, 0, points);
          tempBuffers.push(uBuf, pBuf);
          rp.setPipeline(pipes.threads);
          rp.setBindGroup(0, device.createBindGroup({
            layout: pipes.threads.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: { buffer: uBuf } },
              { binding: 1, resource: { buffer: pBuf } },
            ],
          }));
          rp.draw(4, Math.min(pieces - at, PIECES_A_PASS), 0, at);
        }
        rp.end();
      }
    }
  }

  private encodeThreads(encoder: GPUCommandEncoder, pipes: StarPipelines, packed: PackedStars): void {
    const { device } = this;
    const passData = packed.threadPass;
    const lightView = this.threadLightTex!.createView();
    const keptView = this.threadKeptTex!.createView();
    const tempBuffers: GPUBuffer[] = [];

    if (passData?.layers && passData.layers.length > 0 && passData.overEye) {
      const stateBytes = packed.width * packed.height * 16;
      this.overStateBuf = this.ensureBuffer(this.overStateBuf, stateBytes, GPUBufferUsage.STORAGE, 'Star over state');
      const eye = passData.overEye;
      const runOver = (mode: number, flags: number): void => {
        const uWords = new Uint32Array(20);
        const uFloats = new Float32Array(uWords.buffer);
        uWords[0] = packed.width;
        uWords[1] = packed.height;
        uWords[2] = mode;
        uWords[3] = flags;
        uFloats.set([eye.eye[0], eye.eye[1], eye.eye[2], eye.focal], 4);
        uFloats.set([eye.right[0], eye.right[1], eye.right[2], 0], 8);
        uFloats.set([eye.up[0], eye.up[1], eye.up[2], 0], 12);
        uFloats.set([eye.ahead[0], eye.ahead[1], eye.ahead[2], 0], 16);
        const uBuf = device.createBuffer({ label: 'Over params', size: uWords.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        device.queue.writeBuffer(uBuf, 0, uWords);
        tempBuffers.push(uBuf);
        const op = encoder.beginComputePass({ label: 'Star over step' });
        op.setPipeline(pipes.over);
        op.setBindGroup(0, device.createBindGroup({
          layout: pipes.overLayout,
          entries: [
            { binding: 0, resource: { buffer: uBuf } },
            { binding: 1, resource: lightView },
            { binding: 2, resource: { buffer: this.overStateBuf! } },
            { binding: 3, resource: keptView },
          ],
        }));
        op.dispatchWorkgroups(Math.ceil(packed.width / 8), Math.ceil(packed.height / 8));
        op.end();
      };
      runOver(0, 0);
      for (let i = 0; i < passData.layers.length; i++) {
        const layer = passData.layers[i]!;
        this.renderThreadSets(encoder, pipes, lightView, passData.viewRows, layer.sets, 0, tempBuffers);
        const isLast = i === passData.layers.length - 1;
        runOver(1, (layer.limbMod ? 1 : 0) | (isLast ? 2 : 0));
      }
    } else {
      const dummyView = passData?.viewRows ?? new Float32Array(4 * ThreadRows.rows);
      this.renderThreadSets(encoder, pipes, lightView, dummyView, passData?.sets ?? [], passData ? passData.scalePow2 : 0, tempBuffers);
      const kp = encoder.beginComputePass({ label: 'Keep star threads' });
      kp.setPipeline(pipes.keep);
      kp.setBindGroup(0, device.createBindGroup({
        layout: pipes.keep.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: lightView },
          { binding: 1, resource: keptView },
        ],
      }));
      kp.dispatchWorkgroups(Math.ceil(packed.width / 8), Math.ceil(packed.height / 8));
      kp.end();
    }
    if (tempBuffers.length) {
      heard(device.queue.onSubmittedWorkDone().finally(() => {
        for (const buf of tempBuffers) buf.destroy();
      }), 'Cleanup star thread staging buffers');
    }
  }

  // source: OURS, the passes are made when the first star shows a disc; made with the page they held its opening for minutes on slow devices
  private build(): void {
    if (this.building) return;
    this.building = true;
    heard(buildPipelines(this.device).then(made => {
      this.building = false;
      this.ready = made;
      this.wakeCallback?.();
    }), 'The passes of a near star could not be made');
  }

  private composerFor(layout: GPUBindGroupLayout, flags: number): Composer['made'] {
    const families = starFamilies(flags);
    const able = this.composers.filter(held => families.every(name => held.families.includes(name)));
    const ready = able.find(({ made }) => made?.ok) ?? able.find(({ made }) => made);
    if (ready) return ready.made;
    if (!able.length) {
      const composer: Composer = { families };
      this.composers.push(composer);
      heard(buildComposer(this.device, layout, families).then(made => {
        composer.made = made;
        this.wakeCallback?.();
      }), 'The passes of a near star could not be made');
    }
    return undefined;
  }

  private passOver(passing: Passing | undefined): void {
    const { takeOver } = this.cache, isSeen = !takeOver.moving || this.toldShown === this.toldNow;
    takeOver.step(passing, isSeen ? this.steppedS : passing?.nowS);
    if (isSeen) this.steppedS = passing?.nowS;
  }

  prepare(frame: FlatFrame): boolean {
    this.drawnRows = 0;
    this.standing = undefined;
    const { ready } = this;
    if (ready && !ready.ok) return this.fault(frame, ready.error.message);
    const { points, camera } = frame;
    if (!points) return false;
    if (frame.surface?.wake) this.wakeCallback = () => frame.surface!.wake();
    const bands = points.light.bands;
    const channels = channelsOf(bands);
    if (!channels.ok) return this.fault(frame, 'Star picture channels invalid.');

    this.surfaces.begin();
    const inputs: StarInput[] = this.collectInputs(frame, () => 0, cameraFocalPx(camera)).map((item, idx) => ({ ...item, emitterId: idx + 1 }));
    if (!inputs.length) { this.cache.takeOver.step(undefined); return false; }
    this.passOver(frame.passing);
    for (const [address, why] of this.surfaces.faults) this.fault(frame, `Surface of the star ${address}: ${sayFault(why)}`);
    for (const why of this.cache.faults) this.fault(frame, why);

    const projection = { width: camera.width, height: camera.height, focalPx: cameraFocalPx(camera) };
    const packed = packStars(inputs, projection, channels.value, this.cache, this.clock.atOnce);
    if (!packed.ok) return this.fault(frame, packed.error.kind === 'outside-law' ? packed.error.says : 'Could not pack stars.');
    if (!packed.value.starCount) return false;
    this.toldNow = packed.value.told;
    if (this.toldNow) this.wakeCallback?.();
    this.standing = viewFrom(packed.value, inputs, channels.value);
    this.carried.open();
    if (!ready) { this.build(); return false; }
    this.renew(frame, ready.value, packed.value, this.standing, channels.value, points.light.revision);
    if (this.carried.fault) this.fault(frame, this.carried.fault);
    this.drawnRows = this.carried.kept || this.job || this.hitsBuf ? packed.value.starCount : 0;
    return this.drawnRows > 0;
  }

  private renew(frame: FlatFrame, pipes: StarPipelines, packed: PackedStars, view: CarriedView, channels: Channels, light: number | string): void {
    const key = [light, contentOf(packed)].join('/'), { job } = this;
    if (this.computed === key && this.hitsBuf) { this.job = undefined; return; }
    if (!this.clock.free) return;
    const { device } = this, hitsBytes = packed.width * packed.height * KEPT_BYTES;
    // source: OURS, an eye in motion would begin every picture anew and never see one: the first stage of each is drawn to its end, and carried to where the stars are by then
    const stands = job && (job.key === key || job.light === light && (job.stage === 0 || sameView(job.view, view))) ? job : undefined;
    const compose = this.composerFor(pipes.composeLayout, (stands?.packed ?? packed).flags);
    if (!compose) return;
    if (!compose.ok) { this.fault(frame, compose.error.message); return; }
    if (hitsBytes > Math.min(device.limits.maxBufferSize, device.limits.maxStorageBufferBindingSize)) { this.fault(frame, 'Star picture exceeds device storage limit.'); return; }
    const ran = attempt(() => {
      if (!stands) {
        this.job = { key, light, view, packed, bodies: roundsOf(packed), stage: this.clock.atOnce || this.shownLight === light && this.carried.kept && sameView(this.carried.kept.view, view) ? 1 : 0, round: 0, cell: 0, laid: false };
        this.lay(packed, hitsBytes);
        this.clock.begin();
        this.lastWidth = packed.width;
        this.lastHeight = packed.height;
        this.lastWb = daylightWhiteBalance(channels);
      }
      this.advance(this.job!, pipes, compose.value);
    }, cause => ({ kind: 'gpu', cause } as const));
    if (!ran.ok) { this.job = undefined; this.fault(frame, 'Could not run star picture. ' + String(ran.error.cause)); }
  }

  private lay(packed: PackedStars, hitsBytes: number): void {
    const { device } = this, storage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, uniform = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
    this.ensureTextures(packed.width, packed.height);
    this.uniformBuf = this.ensureBuffer(this.uniformBuf, 64, uniform, 'Star compose uniform');
    this.headersBuf = this.ensureBuffer(this.headersBuf, packed.headers.byteLength, storage, 'Star headers');
    this.tablesBuf = this.ensureBuffer(this.tablesBuf, packed.tables.byteLength, storage, 'Star tables');
    this.hitsBuf = this.ensureBuffer(this.hitsBuf, hitsBytes, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC, 'Star surface hits');
    this.presentUniformBuf = this.ensureBuffer(this.presentUniformBuf, 32, uniform, 'Star present uniform');
    device.queue.writeBuffer(this.headersBuf, 0, packed.headers);
    device.queue.writeBuffer(this.tablesBuf, 0, packed.tables);
  }

  private advance(job: Job, pipes: StarPipelines, compose: GPUComputePipeline): void {
    const { device, clock } = this, { packed } = job, rounds = stagesOf(packed)[job.stage]!, all = Math.ceil(packed.height / BAND_ROWS), piece = clock.next(job.cell, all, workOn(job.bodies, packed.width, BAND_ROWS)), columns = columnsOf(piece, Math.ceil(packed.width / 8)), next = job.cell + cellsOf(piece);
    device.queue.writeBuffer(this.uniformBuf!, 0, starComposeUniformWords(packed, { round: job.round, rounds, firstRow: piece.band * BAND_ROWS, firstColumn: columns.first * 8 }));
    const opens = !job.laid, endsRound = next >= all * PARTS, shows = endsRound && job.round + 1 === rounds;
    clock.send('Star picture compute', piece.work, (encoder, stamps) => {
      if (opens) {
        this.encodeNetBuild(encoder, pipes, packed);
        this.encodeThreads(encoder, pipes, packed);
      }
      const pass = encoder.beginComputePass({ label: 'Compose stars', ...stamps && { timestampWrites: stamps } });
      pass.setPipeline(compose);
      pass.setBindGroup(0, device.createBindGroup({
        layout: pipes.composeLayout,
        entries: [
          { binding: 0, resource: { buffer: this.uniformBuf! } },
          { binding: 1, resource: { buffer: this.headersBuf! } },
          { binding: 2, resource: { buffer: this.tablesBuf! } },
          { binding: 3, resource: this.threadKeptTex!.createView() },
          { binding: 4, resource: this.netTex!.createView() },
          { binding: 5, resource: this.netSampler! },
          { binding: 6, resource: { buffer: this.hitsBuf! } },
        ],
      }));
      pass.dispatchWorkgroups(columns.count, piece.bands * BAND_ROWS / 8);
      pass.end();
      if (shows) this.carried.keep(encoder, this.hitsBuf!, job.view);
    }, () => this.wakeCallback?.());
    job.laid = true;
    job.cell = endsRound ? 0 : next;
    if (endsRound) job.round = shows ? 0 : job.round + 1;
    if (shows) {
      this.shownLight = job.light;
      this.toldShown = packed.told;
      if (++job.stage === stagesOf(packed).length) { this.computed = job.key; this.job = undefined; }
    } else if (clock.atOnce) this.advance(job, pipes, compose);
  }

  giveLight(frame: FlatFrame, scene: LightScene, channels: Channels): Answer<void> {
    const inputs = this.collectInputs(frame, address => scene.emitterId(address));
    if (!inputs.length) return succeeded(undefined);
    const laid = new Map(this.standing?.bodies.flatMap(({ address }) => this.carried.holds(address) ? [[address, scene.emitterId(address)] as const] : []));
    for (const emitter of laid.values()) scene.hitEmitters.add(emitter);
    this.carried.give(laid);
    addStarLampsAndFallback(inputs, scene, channels);
    return succeeded(undefined);
  }

  lightStands(): void { this.carried.lightStands(); }

  encodeSurfaceHits(_: FlatFrame, step: SurfaceHitEncodeStep, preserve = false): Answer<void> {
    return this.standing && this.carried.revision ? this.carried.encode(step, preserve, this.standing) : succeeded(undefined);
  }

  draw(frame: FlatFrame): boolean {
    if (!this.ready?.ok || !frame.pass || !this.hitsBuf || !this.presentUniformBuf || !this.drawnRows) return false;
    const pipes = this.ready.value;
    const pass = frame.pass;
    const hitsBuf = this.hitsBuf;
    const presentUniformBuf = this.presentUniformBuf;
    const exposure = frame.surface?.exposure ?? frame.points?.light.exposure ?? 1;
    const uWords = new Uint32Array(8);
    const uFloats = new Float32Array(uWords.buffer);
    uWords[0] = this.lastWidth;
    uWords[1] = this.lastHeight;
    uFloats[2] = exposure;
    uFloats[3] = NEAR_M;
    uFloats[4] = this.lastWb[0];
    uFloats[5] = this.lastWb[1];
    uFloats[6] = this.lastWb[2];
    uFloats[7] = 0;
    const drawn = attempt(() => {
      this.device.queue.writeBuffer(presentUniformBuf, 0, uWords);
      pass.setPipeline(pipes.present);
      pass.setBindGroup(0, this.device.createBindGroup({
        layout: pipes.presentLayout,
        entries: [
          { binding: 0, resource: { buffer: presentUniformBuf } },
          { binding: 1, resource: { buffer: hitsBuf } },
        ],
      }));
      pass.draw(3);
    }, cause => ({ kind: 'draw', cause } as const));
    if (!drawn.ok) return this.fault(frame, 'Could not present star picture. ' + String(drawn.error.cause));
    return true;
  }

  destroy(): void {
    this.surfaces.clear();
    this.clock.destroy();
    this.uniformBuf?.destroy();
    this.headersBuf?.destroy();
    this.tablesBuf?.destroy();
    this.hitsBuf?.destroy();
    this.carried.destroy();
    this.presentUniformBuf?.destroy();
    this.overStateBuf?.destroy();
    this.threadLightTex?.destroy();
    this.threadKeptTex?.destroy();
    this.netTex?.destroy();
  }
}
