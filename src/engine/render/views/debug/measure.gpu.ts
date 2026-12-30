import { CAMERA_FRONT_FACE } from '../../camera/flight/orientation';
import { attempt, succeeded } from '../../../../core/result';
import { compiled, renderPipeline } from '../../gpu/pipelines.gpu';
import type { FlatHost } from '../../debug-picture/pass.gpu';
import type { FlatRows } from '../../debug-picture/rows';
import { NEAR_M } from '../../debug-picture/view';
import flat from '../../debug-picture/pass.wgsl?raw';
import readings from './reading.wgsl?raw';
import code from './shape.wgsl?raw';
import { shapeViews } from './shape.dev';
import { cornerNormals } from './smoothing.dev';

const names = shapeViews.map(({ id }, i) => 'const ' + id.replaceAll('-', '_').toUpperCase() + ' = ' + i + '.0;');
export const shapeCode = flat + readings + names.join('\n') + '\n' + code;
export const readingFormat = 'rgba32float';

export class ShapeMeasure {
  private smooth?: GPUBuffer;
  private blank?: GPUBuffer;
  get bytes() { return (this.smooth?.size ?? 0) + (this.blank?.size ?? 0); }

  private constructor(private readonly device: GPUDevice, private readonly faces: GPURenderPipeline, private readonly lines: GPURenderPipeline) {}

  static async open(device: GPUDevice) {
    const shader = attempt(() => device.createShaderModule({ label: 'Triangle readings', code: shapeCode }),
      cause => ({ kind: 'pipeline', label: 'Triangle readings', message: 'Could not load triangle readings', cause } as const));
    if (!shader.ok) return shader;
    const module = shader.value;
    const pipe = (name: string, vertex: string, fragment: string, topology: GPUPrimitiveTopology) => renderPipeline(device, name, {
      label: name, layout: 'auto', primitive: { topology, frontFace: CAMERA_FRONT_FACE },
      vertex: { module, entryPoint: vertex, constants: { nearM: NEAR_M } },
      fragment: { module, entryPoint: fragment, targets: [{ format: readingFormat }], ...name === 'triangle' && { constants: { nearM: NEAR_M } } },
      depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: name === 'triangle' ? 'equal' : 'greater-equal' },
    });
    const made = await compiled([pipe('triangle', 'triangleVertex', 'trianglePixel', 'triangle-list'), pipe('stroke', 'strokeVertex', 'strokePixel', 'line-list')]);
    return made.ok ? succeeded(new ShapeMeasure(device, ...made.value)) : made;
  }

  draw(pass: GPURenderPassEncoder, host: FlatHost, patches: FlatRows, params: GPUBuffer, mode: number) {
    const { camera, buffers } = host.rows, vertices = buffers[0], { device } = this;
    if (!patches.count || !vertices || !camera) return;
    const make = (size: number) => device.createBuffer({ label: 'Corner normals', size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const view = shapeViews[mode]!.id;
    if (view === 'smooth-normals') {
      const numbers = cornerNormals(patches);
      if (!this.smooth || this.smooth.size < numbers.byteLength) {
        this.smooth?.destroy();
        this.smooth = make(numbers.byteLength);
      }
      device.queue.writeBuffer(this.smooth, 0, numbers);
    }
    const draw = (pipe: GPURenderPipeline, count: number, normals?: GPUBuffer) => {
      pass.setPipeline(pipe);
      pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: camera } }, { binding: 1, resource: { buffer: vertices } },
        { binding: 4, resource: { buffer: params } }, ...normals ? [{ binding: 5, resource: { buffer: normals } }] : [],
      ] }));
      pass.draw(count);
    };
    draw(this.faces, patches.count, this.smooth ?? (this.blank ??= make(4)));
    if (view === 'normal-lines') draw(this.lines, patches.count / 3 * 2);
  }

  destroy() { this.smooth?.destroy(); this.blank?.destroy(); }
}
