/**
 * Fill encoder (BRICKS.md sections 2.1 and 5.3): runs vt-fill.wgsl over a
 * batch of jobs, applies the node records on the GPU, and copies the staged
 * rgba16float bricks into their atlas slots. The tree's bind group (group 1)
 * is the sampler's own, so the fill reads the same system tables.
 */
import { computePipeline, perDevice } from '../gpu/pipelines';
import fillSrc from '../../shaders/photometric/volume/vt-fill.wgsl?raw';
import { SAMPLE_WGSL as sampleSrc } from './sample-wgsl';
import frontSrc from '../../shaders/photometric/volume/hii-front.wgsl?raw';
import gatherSrc from '../../shaders/photometric/volume/gather.wgsl?raw';
import hiiSrc from '../../shaders/photometric/volume/hii-march.wgsl?raw';
import sumSrc from '../../shaders/photometric/volume/hii-sum.wgsl?raw';
import sumFillSrc from '../../shaders/photometric/volume/hii-sum-fill.wgsl?raw';
import buildSrc from '../../shaders/photometric/volume/hii-build.wgsl?raw';
import craftGasSrc from '../../shaders/photometric/volume/crafted-gas.wgsl?raw';
import craftBuildSrc from '../../shaders/photometric/volume/crafted-build.wgsl?raw';
import craftMarchSrc from '../../shaders/photometric/volume/crafted-march.wgsl?raw';
import pnSrc from '../../shaders/photometric/volume/pn-march.wgsl?raw';
import shellSrc from '../../shaders/photometric/volume/remnant-march.wgsl?raw';
import shellBuildSrc from '../../shaders/photometric/volume/remnant-build.wgsl?raw';
import traverseSrc from '../../shaders/photometric/volume/vt-traverse.wgsl?raw';
import nebSrc from '../../shaders/photometric/volume/vt-neb.wgsl?raw';
import starlightViewSrc from '../../shaders/photometric/volume/starlight-view.wgsl?raw';
import dustIrSrc from '../../shaders/photometric/volume/dust-ir.wgsl?raw';
import fieldSrc from '../../shaders/photometric/dust-field.wgsl?raw';
import densitySrc from '../../shaders/photometric/dust-density.wgsl?raw';
import { SHOCK_WGSL } from '../physics/nebular/shock';
import { VT_FLAT_STORED_Z, VT_STORED } from './lattice';
import { VT_FLAT, VT_SLOT_MASK, VT_SUB_SHIFT } from './layout';
import type { VtPool } from './pool';
import type { VtFillJob } from './residency';

const strip = (s: string) => s.replace(/^\/\/\s*#import.*$/gm, '');
/** vt-fill.wgsl source with its imports inlined (dependency order). */
/** Light of small nebulae, which the sampler's prims call: every module that holds the sampler needs it. */
const small = [pnSrc, shellSrc];
export const VT_FILL_WGSL = [fieldSrc, traverseSrc, nebSrc, dustIrSrc, gatherSrc, sampleSrc, ...small, densitySrc, fillSrc].map(strip).join('\n');
export const VT_HII_BUILD_WGSL = [fieldSrc, traverseSrc, nebSrc, dustIrSrc, gatherSrc, sampleSrc, ...small, buildSrc, craftGasSrc, craftBuildSrc].map(strip).join('\n');
/** The maker of the stored sum of regions (hii-sum.ts). */
export const VT_HII_SUM_WGSL = [fieldSrc, traverseSrc, nebSrc, dustIrSrc, gatherSrc, sampleSrc, ...small, frontSrc, sumFillSrc].map(strip).join('\n');
/** The build of a shell's maps (remnant-gpu.ts). */
export const VT_SHELL_BUILD_WGSL = [fieldSrc, traverseSrc, nebSrc, dustIrSrc, gatherSrc, sampleSrc, ...small, SHOCK_WGSL, shellBuildSrc].map(strip).join('\n');
/** The VolumeSampler library without dust-field.wgsl (for hosts whose resolver supplies it). */
export const VT_SAMPLER_WGSL = [traverseSrc, nebSrc, dustIrSrc, gatherSrc, starlightViewSrc, sampleSrc, ...small].map(strip).join('\n');
/** ... and the regions' own march. It counts in the march's Light and l_ functions, so only the march takes it. */
export const VT_MARCH_WGSL = `${VT_SAMPLER_WGSL}\n${[frontSrc, sumSrc, hiiSrc, craftGasSrc, craftMarchSrc].map(strip).join('\n')}`;

const STAGE_BRICK_BYTES = 18 * 18 * 256;
const ACC_JOB_BYTES = 5832 * 12 * 4;
/** What a brick's fill is expected to take, the most a submit may, and what submits the commands so far. */
export interface FillPieces { brickMs: number; budget: number; cut: (ms: number) => void }

/** vt-fill.wgsl VT_FILL_BATCH: the per-job results follow the accumulators. 363 kB of working room a job, held for as long as the volume: more jobs than this go one batch after another. */
export const VT_FILL_BATCH = 32;

export interface VtFillInputs {
  /** The tree's buffers (group 1, VT_BINDINGS systems, nodes, tables). */
  systems: GPUBuffer; tables: GPUBuffer;
  /** vt-fill.wgsl f_data (fill-tables.ts vtFillData). */
  data: GPUBuffer; gasMaps: GPUTexture; gasBounds?: GPUBuffer;
  wisp: GPUTextureView; wispSampler: GPUSampler;
  nodes: GPUBuffer;
}

/** Layouts and shaders outlive the scene: a new one only brings buffers. */
const fillPipes = perDevice((device: GPUDevice) => {
  const module = device.createShaderModule({ code: VT_FILL_WGSL, label: 'vt-fill' });
  const C = GPUShaderStage.COMPUTE;
  const ro = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: C, buffer: { type: 'read-only-storage' } });
  const rw = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: C, buffer: { type: 'storage' } });
  const gas = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: C, texture: { sampleType: 'float', viewDimension: '2d-array' } });
  const bgl0 = device.createBindGroupLayout({ label: 'vt fill g0', entries: [ro(0), rw(1), ro(3), gas(5), ro(6),
    { binding: 8, visibility: C, texture: { viewDimension: '3d' } }, { binding: 9, visibility: C, sampler: {} }, rw(10)] });
  const bgl1 = device.createBindGroupLayout({ label: 'vt fill g1', entries: [ro(0), ro(1), ro(3)] });
  const bglApply = device.createBindGroupLayout({ label: 'vt apply g0', entries: [ro(0), rw(10), rw(11)] });
  const made = Promise.all([
    computePipeline(device, 'brick fill', { layout: device.createPipelineLayout({ bindGroupLayouts: [bgl0, bgl1] }),
      compute: { module, entryPoint: 'fill_dust' }, label: 'vt fill_dust' }),
    computePipeline(device, 'brick fill', { layout: device.createPipelineLayout({ bindGroupLayouts: [bglApply] }),
      compute: { module, entryPoint: 'vt_node_apply' }, label: 'vt node_apply' }),
  ]);
  return { bgl0, bgl1, bglApply, made };
});

export class VtFill {
  private fillPipe!: GPUComputePipeline;
  private applyPipe!: GPUComputePipeline;
  private bgl0: GPUBindGroupLayout;
  private bgl1: GPUBindGroupLayout;
  private bglApply: GPUBindGroupLayout;
  private jobs: GPUBuffer;
  private staging: GPUBuffer;
  private acc: GPUBuffer;
  ready: Promise<void>;
  constructor(private device: GPUDevice, private pool: VtPool) {
    const S = GPUBufferUsage.STORAGE;
    this.jobs = device.createBuffer({ label: 'vt fill jobs', size: 16 * VT_FILL_BATCH, usage: S | GPUBufferUsage.COPY_DST });
    this.staging = device.createBuffer({ label: 'vt fill staging', size: STAGE_BRICK_BYTES * VT_FILL_BATCH, usage: S | GPUBufferUsage.COPY_SRC });
    this.acc = device.createBuffer({ label: 'vt fill acc', size: (ACC_JOB_BYTES + 16) * VT_FILL_BATCH, usage: S });
    const shared = fillPipes(device);
    this.bgl0 = shared.bgl0; this.bgl1 = shared.bgl1; this.bglApply = shared.bglApply;
    this.ready = shared.made.then(([f, a]) => { this.fillPipe = f; this.applyPipe = a; });
  }

  /** Encode fills for all jobs (batched). Jobs must be in queue order before any march that reads them. */
  encode(enc: GPUCommandEncoder, jobs: VtFillJob[], inp: VtFillInputs, by?: FillPieces) {
    const d = this.device, most = by ? Math.max(1, Math.min(VT_FILL_BATCH, Math.floor(by.budget / by.brickMs))) : VT_FILL_BATCH;
    let spent = 0;
    for (let s = 0; s < jobs.length; s += most) {
      const batch = jobs.slice(s, s + most), ms = by ? batch.length * by.brickMs : 0;
      if (spent && spent + ms > by!.budget) { by!.cut(spent); spent = 0; }
      spent += ms;
      const data = new Uint32Array(4 * VT_FILL_BATCH);
      batch.forEach((j, i) => data.set([j.node, j.slot, j.kind, j.system], 4 * i));
      // Each batch needs its own job buffer contents at its point in the queue.
      const jb = d.createBuffer({ label: 'vt fill batch', size: 16 * batch.length, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      d.queue.writeBuffer(jb, 0, data, 0, 4 * batch.length);
      const g0 = d.createBindGroup({ layout: this.bgl0, entries: [
        { binding: 0, resource: { buffer: jb } },
        { binding: 1, resource: { buffer: this.staging } },
        { binding: 3, resource: { buffer: inp.data } },
        { binding: 5, resource: inp.gasMaps.createView({ dimension: '2d-array' }) },
        { binding: 6, resource: { buffer: inp.gasBounds ?? inp.data } },
        { binding: 8, resource: inp.wisp },
        { binding: 9, resource: inp.wispSampler },
        { binding: 10, resource: { buffer: this.acc } },
      ] });
      let p = enc.beginComputePass({ label: 'vt-fill' });
      p.setPipeline(this.fillPipe);
      p.setBindGroup(0, g0);
      p.setBindGroup(1, d.createBindGroup({ layout: this.bgl1, entries: [{ binding: 0, resource: { buffer: inp.systems } },
        { binding: 1, resource: { buffer: inp.nodes } }, { binding: 3, resource: { buffer: inp.tables } }] }));
      p.dispatchWorkgroups(batch.length);
      p.end();
      p = enc.beginComputePass({ label: 'vt-node-apply' });
      p.setPipeline(this.applyPipe);
      p.setBindGroup(0, d.createBindGroup({ layout: this.bglApply, entries: [
        { binding: 0, resource: { buffer: jb } }, { binding: 10, resource: { buffer: this.acc } },
        { binding: 11, resource: { buffer: inp.nodes } }] }));
      p.dispatchWorkgroups(Math.ceil(batch.length / 64));
      p.end();
      batch.forEach((j, i) => {
        const slot = j.slot & VT_SLOT_MASK, flat = (j.slot & VT_FLAT) !== 0, sub = (j.slot >>> VT_SUB_SHIFT) & 3;
        const o = this.pool.origin({ group: 'dust', slot, sub, flat });
        const depth = flat ? VT_FLAT_STORED_Z : VT_STORED;
        enc.copyBufferToTexture(
          { buffer: this.staging, offset: i * STAGE_BRICK_BYTES, bytesPerRow: 256, rowsPerImage: VT_STORED },
          { texture: this.pool.c1, origin: o }, [VT_STORED, VT_STORED, depth]);
      });
    }
    // Not with a march after it.
    if (by && spent > .25 * by.budget) by.cut(spent);
  }

  destroy() { for (const b of [this.jobs, this.staging, this.acc]) b.destroy(); }
}
