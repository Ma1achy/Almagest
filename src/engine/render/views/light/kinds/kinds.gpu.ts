import { attempt, attemptAsync, failed, succeeded, type Result } from '../../../../../core/result';
import type { AnswerFault } from '../../../../../universe/address/faces';
import { computePipeline } from '../../../gpu/pipelines.gpu';
import type { LightWatch } from '../../../picture/screen.gpu';
import { WORKGROUP_2D } from '../../../picture/work-bounds';
import surfaceHit from '../../../shaders/surface-hit.wgsl?raw';
import code from './kinds.wgsl?raw';

export const kindsCode = surfaceHit + code;
export interface GroundSeen { readonly identity: GPUTextureView; readonly sky: GPUTextureView }
export interface KindsSeen { readonly widthPx: number; readonly heightPx: number; readonly kinds: Uint32Array }
const trouble = (cause: unknown): Result<never, AnswerFault> => failed({ kind: 'outside-law', law: 'kinds of the picture', says: 'The chip did not say what each pixel shows. ' + String(cause) } as const);

/** Reads once, from the hits that the next frame is made of, what each pixel shows. */
export class KindsReader implements LightWatch {
  private sent?: { readonly made: GPUBuffer; readonly size: GPUBuffer; readonly widthPx: number; readonly heightPx: number };
  private readonly empty: GPUTexture;
  private constructor(private readonly device: GPUDevice, private readonly pipeline: GPUComputePipeline, private readonly groundSeen: () => GroundSeen | undefined) {
    this.empty = device.createTexture({ label: 'No ground', size: [1, 1], format: 'rgba32uint', usage: GPUTextureUsage.TEXTURE_BINDING });
  }

  static async open(device: GPUDevice, groundSeen: () => GroundSeen | undefined): Promise<Result<KindsReader, AnswerFault>> {
    const label = 'Picture kinds', module = attempt(() => device.createShaderModule({ label, code: kindsCode }), cause => ({ kind: 'chip', cause } as const));
    if (!module.ok) return trouble(module.error.cause);
    const made = await computePipeline(device, label, { label, layout: 'auto', compute: { module: module.value, entryPoint: 'nameKinds' } });
    return made.ok ? succeeded(new KindsReader(device, made.value, groundSeen)) : trouble(made.error.message);
  }

  get drawn() { return !!this.sent; }

  encode(encoder: GPUCommandEncoder, { hits, widthPx, heightPx }: Parameters<LightWatch['encode']>[1]) {
    if (this.sent || !hits) return;
    const { device, pipeline } = this, { STORAGE, COPY_SRC, COPY_DST, UNIFORM } = GPUBufferUsage;
    const made = device.createBuffer({ label: 'Picture kinds', size: 4 * widthPx * heightPx, usage: STORAGE | COPY_SRC }), size = device.createBuffer({ label: 'Picture kinds size', size: 16, usage: UNIFORM | COPY_DST });
    device.queue.writeBuffer(size, 0, Uint32Array.of(widthPx, heightPx));
    const none = this.empty.createView(), { identity = none, sky = none } = this.groundSeen() ?? {};
    const pass = encoder.beginComputePass({ label: 'Picture kinds' });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [...[hits, size, made].map((buffer, binding) => ({ binding, resource: { buffer } })), { binding: 3, resource: identity }, { binding: 4, resource: sky }] }));
    pass.dispatchWorkgroups(Math.ceil(widthPx / WORKGROUP_2D), Math.ceil(heightPx / WORKGROUP_2D));
    pass.end();
    this.sent = { made, size, widthPx, heightPx };
  }

  async read(): Promise<Result<KindsSeen, AnswerFault>> {
    const { device, sent } = this;
    if (!sent) return failed({ kind: 'part-not-in-yet', what: 'a light picture with solids in it' });
    const { made, widthPx, heightPx } = sent, back = device.createBuffer({ label: 'Picture kinds back', size: made.size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const read = await attemptAsync(async () => {
      const encoder = device.createCommandEncoder();
      encoder.copyBufferToBuffer(made, 0, back, 0, made.size);
      device.queue.submit([encoder.finish()]);
      await back.mapAsync(GPUMapMode.READ);
      return { widthPx, heightPx, kinds: new Uint32Array(back.getMappedRange()).slice() };
    }, cause => ({ kind: 'chip', cause } as const));
    back.destroy();
    return read.ok ? read : trouble(read.error.cause);
  }

  destroy() { this.sent?.made.destroy(); this.sent?.size.destroy(); this.sent = undefined; this.empty.destroy(); }
}
