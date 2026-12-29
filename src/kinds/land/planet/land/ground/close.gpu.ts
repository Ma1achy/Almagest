import { NEAR_BYTES, groundEye, groundMatterCode, groundStatsCode, groundWords } from '../../../../../engine/render/matter/surface/ground';
import type { Bands } from '../../../../../core/physics/light/emission/bands';
import type { BodyFrame } from '../../../../../engine/simulate/worlds/frame';
import type { PartLayer, TracePart } from '../../../../../engine/render/worlds/trace-part.gpu';
import type { BodyScene, Sphere } from '../../../../../engine/simulate/worlds/scene';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import { groundFrameWgsl } from '../page/material';
import { listOf } from '../../../../../makers/land/planet-sites/land/ground/relief';
import { placeOf } from '../placement';
import groundMatterWgsl from './matter.wgsl?raw';

const NEAR_M = 1e5;

interface Underfoot { sphere: Pick<Sphere, 'land' | 'air' | 'radiusM'>; row: number; n: Vector3 }

function materials(ground: Underfoot, bands: Bands) {
  const { sphere, n, row } = ground, place = placeOf(sphere);
  const names = listOf(sphere.land!);
  return {
    key: JSON.stringify([place, bands, names]),
    eye: groundEye(n, sphere.radiusM, row, place),
    table: () => groundWords(names, place, bands),
  };
}

export const closePart = {
  id: 'close', module: groundMatterCode(groundFrameWgsl + '\n' + groundMatterWgsl), at: { lie: 'o = ground_near(o, off);' },
  materials, bytes: NEAR_BYTES, statistics: groundStatsCode,
  disabled: groundEye([0, 0, 0], 0, -1, { seed: 0, gravity: 1, ageGyr: 0, air: false, rainMm: 0 }),
} satisfies TracePart & Record<string, unknown>;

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
