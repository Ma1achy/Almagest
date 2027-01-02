import type { Bands } from '../../../../../core/physics/light/emission/bands';
import type { BodyFrame } from '../../../../../engine/simulate/worlds/frame';
import type { PartLayer } from '../../../../../engine/render/worlds/trace-part.gpu';
import type { BodyScene, Sphere } from '../../../../../engine/simulate/worlds/scene';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { closeMaterial } from '../page/material';
import groundMatterWgsl from './matter.wgsl?raw';

const NEAR_M = 1e5;

export const closePart = closeMaterial(groundMatterWgsl);

export class CloseGround implements PartLayer {
  readonly part = closePart;
  land: { readonly under: { sphere: Sphere; highM: number; row: number; n: Vector3 } | null } | null = null;
  private readonly data: GPUBuffer; private readonly scratch: GPUBuffer; private readonly stats: GPUComputePipeline; private readonly group: GPUBindGroup; private of = '';
  constructor(private readonly device: GPUDevice) {
    this.data = device.createBuffer({ label: 'ground materials', size: closePart.bytes, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.scratch = device.createBuffer({ label: 'ground stats', size: closePart.bytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    this.stats = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ label: 'ground stats', code: closePart.statistics() }), entryPoint: 'main' } });
    this.group = device.createBindGroup({ layout: this.stats.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: this.scratch } }] });
  }
  static wanted(scene: BodyScene) { return scene.spheres.some(s => s.land?.close); }
  wanted(scene: BodyScene) { return CloseGround.wanted(scene); }
  entries(): GPUBindGroupEntry[] { return [{ binding: 23, resource: { buffer: this.data } }]; }
  write(_f: BodyFrame, bands: Bands): void {
    const g = this.land?.under, near = g?.sphere.land?.close && g.highM < NEAR_M, q = this.device.queue;
    if (!g || !near) { q.writeBuffer(this.data, 0, closePart.disabled); return; }
    const { key, eye, table } = closePart.materials(g, bands);
    if (key !== this.of) {
      this.of = key;
      q.writeBuffer(this.scratch, 0, table());
      const enc = this.device.createCommandEncoder({ label: 'ground stats' });
      const pass = enc.beginComputePass();
      pass.setPipeline(this.stats);
      pass.setBindGroup(0, this.group);
      pass.dispatchWorkgroups(10);
      pass.end();
      enc.copyBufferToBuffer(this.scratch, 0, this.data, 0, closePart.bytes);
      q.submit([enc.finish()]);
    }
    q.writeBuffer(this.data, 0, eye);
  }
  destroy(): void { this.data.destroy(); this.scratch.destroy(); }
}
