import { attempt, failed, type Result } from '../../../../core/result';
import { compiled, renderPipeline } from '../../gpu/pipelines.gpu';
import type { WebMarks } from '../../web/marks.gpu';
import { SURFACE_HIT_FLOATS } from '../../picture/contract';
import type { GpuSurfaceHitTarget } from '../../picture/screen.gpu';
import { kinds, type Draw } from '../draws';
import type { OverlayRows } from './index';
import { NEAR_M } from '../view';
import flat from '../pass.wgsl?raw';
import ink from './pass.wgsl?raw';

const pixels = ['overlaySolid', 'overlaySolid', 'overlayMark', 'overlayLetter'] as const;
type Fault = { readonly kind: 'overlay'; readonly message: string };
const fault = (cause: unknown): Fault => ({ kind: 'overlay', message: 'Could not draw the overlays. ' + String(cause) });

export async function openMarks(device: GPUDevice, format: GPUTextureFormat): Promise<Result<OverlayPass, Fault>> {
  const code = attempt(() => device.createShaderModule({ label: 'Overlays', code: flat + '\n' + ink }), fault);
  if (!code.ok) return code;
  const module = code.value;
  const blend: GPUBlendState = {
    color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' },
    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  };
  const ready = await compiled(kinds.map(([name, topology, [vertex]], i) => renderPipeline(device, name, {
    label: 'Overlay ' + name, layout: 'auto', primitive: { topology },
    vertex: { module, entryPoint: vertex, constants: { nearM: NEAR_M, ...(topology === 'triangle-strip' && i === 2 ? { fixedPins: 0 } : {}) } },
    fragment: { module, entryPoint: pixels[i]!, targets: [{ format, blend }], constants: { nearM: NEAR_M, surfaceHitRows: SURFACE_HIT_FLOATS / 4 } },
  })));
  if (!ready.ok) return failed(fault(ready.error.message));
  return attempt(() => new OverlayPass(device, ready.value), fault);
}

class OverlayPass {
  private readonly parameters = new Map<string, GPUBuffer>();
  private readonly emptyHits: GPUBuffer;
  constructor(private readonly device: GPUDevice, private readonly pipes: readonly GPURenderPipeline[]) {
    this.emptyHits = device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE, label: 'No overlay occluders' });
  }

  encode(encoder: GPUCommandEncoder, colour: GPUTextureView, camera: GPUBuffer, buffers: readonly (GPUBuffer | undefined)[],
    web: WebMarks, overlays: readonly OverlayRows[], width: number, height: number, hits?: GpuSurfaceHitTarget) {
    return attempt(() => {
      let rows = 0;
      const draws: Draw[] = [];
      const asked = new Set(overlays.map(({ id }) => id));
      for (const [id, buffer] of this.parameters) if (!asked.has(id)) { buffer.destroy(); this.parameters.delete(id); }
      for (const overlay of overlays) {
        const catalogue = overlay.marks.catalogue && web.count;
        if (!overlay.spans.length && !catalogue) continue;
        let uniform = this.parameters.get(overlay.id);
        if (!uniform) {
          uniform = this.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, label: overlay.id });
          this.parameters.set(overlay.id, uniform);
        }
        const depth = !overlay.through && hits?.width === width && hits.height === height ? hits.buffer : undefined;
        const params = new Uint32Array([0, width, height, Number(!!depth)]);
        new Float32Array(params.buffer)[0] = overlay.strength;
        this.device.queue.writeBuffer(uniform, 0, params);
        const pass = encoder.beginRenderPass({ label: 'Overlay ' + overlay.id, colorAttachments: [{ view: colour, loadOp: 'load', storeOp: 'store' }] });
        const before = rows;
        const bindings = new Map<number, GPUBindGroup>();
        const draw = (group: number, buffer: GPUBuffer, first: number, count: number) => {
          const pipe = this.pipes[group]!, [, topology, , binding] = kinds[group]!;
          let shared = bindings.get(group);
          if (!shared) {
            shared = this.device.createBindGroup({ layout: pipe.getBindGroupLayout(1), entries: [
              { binding: 0, resource: { buffer: uniform! } }, { binding: 1, resource: { buffer: depth ?? this.emptyHits } },
            ] });
            bindings.set(group, shared);
          }
          pass.setPipeline(pipe);
          pass.setBindGroup(0, this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [
            { binding: 0, resource: { buffer: camera } }, { binding, resource: { buffer } },
          ] }));
          pass.setBindGroup(1, shared);
          if (topology === 'triangle-strip') pass.draw(4, count, 0, first);
          else pass.draw(count, 1, first);
          rows += count;
        };
        try {
          for (const { group, first, count } of overlay.spans) {
            const buffer = buffers[group];
            if (buffer) draw(group, buffer, first, count);
          }
          if (catalogue) for (const { buffer, first, count } of web.drawn()) draw(2, buffer, first, count);
        } finally { pass.end(); }
        draws.push({ name: 'Overlay ' + overlay.id, rows: rows - before });
      }
      return { draws, rows };
    }, fault);
  }

  destroy() {
    this.emptyHits.destroy();
    for (const buffer of this.parameters.values()) buffer.destroy();
    this.parameters.clear();
  }
}
