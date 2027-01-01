import { attempt, failed, succeeded } from '../../../../core/result';
import type { Vector3 } from '../../../../core/math/vec';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { Answer, AnswerFault } from '../../../../universe/address/faces';
import { computePipeline, type Compiled } from '../../gpu/pipelines.gpu';
import { reachableShader } from '../../matter/surface/reachable';
import { channelsOf } from '../../picture/bands';
import type { SurfaceHitEncodeStep } from '../../picture/screen.gpu';
import { planRowDispatches, UNIFORM_ALIGN_BYTES, WORKGROUP_2D } from '../../picture/work-bounds';
import shaft from '../../matter/surface/shaft.wgsl?raw';
import sunlight from '../../matter/surface/sunlight.wgsl?raw';
import surroundings from '../../matter/light/surroundings.wgsl?raw';
import phase from '../../shaders/phase.wgsl?raw';
import { hitCode, type HitKind } from '../../picture/within-pixel/hit-code';
import type { StandingShade } from '../shade/binding.gpu';
import faces from '../shade/faces.wgsl?raw';
import shade from '../shade/sample.wgsl?raw';
import march from './march.wgsl?raw';
import { MIST_FLOATS } from './rows';

const codeOf = (kind: HitKind) => reachableShader([phase, sunlight, shaft, surroundings, faces, shade, hitCode(march, kind)].join('\n'));
export const mistCode = codeOf('whole'), mistLookCode = codeOf('look');
type Pipeline = Compiled<GPUComputePipeline>;
const VIEW_BYTES = 96;
// source: OURS, 24 looks of five taps in one pixel, a quarter of a ground pixel's work
const PIXELS_PER_DISPATCH = 131_072;
const fault = (cause: unknown): AnswerFault => ({ kind: 'outside-law', law: 'standing mist', says: String(cause) });

export interface MistSeen {
  readonly rows: Float32Array<ArrayBuffer>;
  readonly view: Float32Array;
  readonly frame: number;
  readonly body: number;
  readonly eyeM: Readonly<Vector3>;
  readonly shade: StandingShade;
  readonly sunlight: GPUBuffer;
}

export class MistPass {
  private bodies?: GPUBuffer;
  private views?: GPUBuffer;

  constructor(private readonly device: GPUDevice, private readonly whole: Pipeline, private readonly look: Pipeline = whole) {}

  static async open(device: GPUDevice): Promise<MistPass> {
    const label = 'Standing mist';
    const open = async (code: string) => {
      const module = attempt(() => device.createShaderModule({ label, code }),
        cause => ({ kind: 'pipeline', label, cause, message: 'Could not load the mist shader' } as const));
      return module.ok ? await computePipeline(device, label, { label, layout: 'auto', compute: { module: module.value, entryPoint: 'marchMist' } }) : module;
    };
    return new MistPass(device, ...await Promise.all([open(mistCode), open(mistLookCode)]));
  }

  get bytes(): number { return (this.bodies?.size ?? 0) + (this.views?.size ?? 0); }

  private buffer(old: GPUBuffer | undefined, label: string, size: number, usage: GPUBufferUsageFlags): GPUBuffer {
    if (old && old.size >= size) return old;
    old?.destroy();
    return this.device.createBuffer({ label, size, usage: usage | GPUBufferUsage.COPY_DST });
  }

  encode({ target, encoder }: SurfaceHitEncodeStep, bands: Bands, { rows, view, frame, body, eyeM, shade, sunlight }: MistSeen): Answer<void> {
    const made = this[target.kind ?? 'whole'];
    if (!made.ok) return failed(fault(made.error.message));
    const channels = channelsOf(bands);
    if (!channels.ok) return channels;
    const { width, height, buffer } = target, { device } = this, pipeline = made.value;
    const sent = attempt(() => {
      this.bodies = this.buffer(this.bodies, 'Mist bodies', rows.byteLength, GPUBufferUsage.STORAGE);
      device.queue.writeBuffer(this.bodies, 0, rows);
      const slices = planRowDispatches(width, height, PIXELS_PER_DISPATCH), stride = Math.max(UNIFORM_ALIGN_BYTES, device.limits.minUniformBufferOffsetAlignment);
      const words = new Uint32Array(slices.length * stride / 4), floats = new Float32Array(words.buffer);
      for (const [i, { rowStart }] of slices.entries()) {
        const at = i * stride / 4;
        floats.set(channels.value.wm2PerNmgy, at); words[at + 3] = rowStart;
        floats.set(view.subarray(8, 12), at + 4);
        floats.set(view.subarray(12, 15), at + 8); words[at + 11] = frame;
        floats.set(view.subarray(16, 19), at + 12); words[at + 15] = body;
        floats.set(eyeM, at + 16); words[at + 19] = rows.length / MIST_FLOATS;
        words.set([width, height], at + 20);
      }
      this.views = this.buffer(this.views, 'Mist view', words.byteLength, GPUBufferUsage.UNIFORM);
      device.queue.writeBuffer(this.views, 0, words);
      const pass = encoder.beginComputePass({ label: 'Standing mist' });
      pass.setPipeline(pipeline);
      for (const [i, { rowCount }] of slices.entries()) {
        pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [
          { binding: 0, resource: { buffer } }, { binding: 1, resource: { buffer: this.views, offset: i * stride, size: VIEW_BYTES } }, { binding: 2, resource: { buffer: this.bodies } },
          { binding: 8, resource: { buffer: shade.uniform } }, { binding: 9, resource: { buffer: sunlight } },
          { binding: 10, resource: shade.depth.createView({ dimension: '2d-array' }) }, { binding: 11, resource: shade.sampler },
        ] }));
        pass.dispatchWorkgroups(Math.ceil(width / WORKGROUP_2D), Math.ceil(rowCount / WORKGROUP_2D));
      }
      pass.end();
    }, fault);
    if (!sent.ok) return sent;
    target.markWritten();
    return succeeded(undefined);
  }

  destroy(): void { this.bodies?.destroy(); this.views?.destroy(); }
}
