import { attemptAsync, failed, succeeded, type Result } from '../../../../core/result';
import { compiled, renderPipeline } from '../../gpu/pipelines.gpu';
import { lookOf } from './records';
import { looksShader } from './shader';
import { ANCHOR_WORDS, LEVELS, UNIFORM_WORDS, anchorsOf, uniformsOf, type Seen } from './uniforms';
import { MODES, type ModeId } from '../marks/paper';

export type LooksFault = { readonly kind: 'looks'; readonly message: string; readonly cause?: unknown };

export class LooksPass {
  private readonly uniform: GPUBuffer;
  private readonly anchors: GPUBuffer;
  private readonly words = new Float32Array(new ArrayBuffer(4 * UNIFORM_WORDS));
  private readonly cells = new Float32Array(new ArrayBuffer(4 * ANCHOR_WORDS * LEVELS));

  private picture?: GPUTexture;
  private view?: GPUTextureView;

  private constructor(private readonly device: GPUDevice, private readonly format: GPUTextureFormat, private readonly pipe: GPURenderPipeline) {
    this.uniform = device.createBuffer({ label: 'drawn look', size: this.words.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.anchors = device.createBuffer({ label: 'drawn lattice', size: this.cells.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  }

  get bytes() { return this.uniform.size + this.anchors.size + (this.picture ? 4 * this.picture.width * this.picture.height : 0); }

  behind(width: number, height: number) {
    if (this.picture?.width !== width || this.picture.height !== height) {
      this.picture?.destroy();
      this.picture = this.device.createTexture({ label: 'picture to draw over', size: [width, height], format: this.format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      this.view = this.picture.createView();
    }
    return this.view!;
  }

  rest() {
    this.picture?.destroy();
    this.picture = this.view = undefined;
  }


  static async open(device: GPUDevice, format: GPUTextureFormat, mode: ModeId): Promise<Result<LooksPass, LooksFault>> {
    if (!Object.hasOwn(MODES, mode)) return failed({ kind: 'looks', message: 'No drawn look is named ' + mode });
    const fault = (cause: unknown): LooksFault => ({ kind: 'looks', message: 'The drawn looks could not start', cause });
    const made = await attemptAsync(() => {
      const module = device.createShaderModule({ label: 'drawn looks', code: looksShader() });
      return compiled([renderPipeline(device, 'drawn looks', { label: 'drawn looks', layout: 'auto',
        vertex: { module, entryPoint: 'vs_drawn' }, fragment: { module, entryPoint: 'fs_drawn', targets: [{ format }] } })]);
    }, fault);
    if (!made.ok) return made;
    if (!made.value.ok) return failed(fault(made.value.error.cause));
    return succeeded(new LooksPass(device, format, made.value.value[0]!));
  }

  encode(encoder: GPUCommandEncoder, depth: GPUTextureView, into: GPUTextureView, seen: Seen, mode: ModeId) {
    this.device.queue.writeBuffer(this.uniform, 0, uniformsOf(seen, lookOf(mode), this.words));
    this.device.queue.writeBuffer(this.anchors, 0, anchorsOf(seen.eyeM, this.cells));
    const group = this.device.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: this.uniform } }, { binding: 1, resource: { buffer: this.anchors } },
      { binding: 2, resource: this.view! }, { binding: 3, resource: depth },
    ] });
    const pass = encoder.beginRenderPass({ label: 'drawn looks', colorAttachments: [{ view: into, loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(this.pipe);
    pass.setBindGroup(0, group);
    pass.draw(3);
    pass.end();
  }

  destroy() {
    this.rest();
    this.uniform.destroy();
    this.anchors.destroy();
  }
}
