/** Far wings for light so strong that the live kernels' cut would show: telescope-wings.wgsl, by the laws of engine/camera/observe/wings.ts. */
import shader from '../camera/shaders/telescope-wings.wgsl?raw';
import floatPlanes from '../volume/shaders/light-planes.wgsl?raw';
import packedPlanes from '../volume/shaders/light-planes-packed.wgsl?raw';
import packedLight from '../volume/shaders/packed-light.wgsl?raw';
import splatTypes from '../points/shaders/splat-types.wgsl?raw';
import abiWgsl from '../../generated/shaders/abi.wgsl?raw';
import constantsWgsl from '../../generated/shaders/constants.wgsl?raw';
import type { PhysicalCameraConfig } from '../camera/camera-optics';
import { wingShare, wingsOf, type Wings } from '../camera/observe/wings';
import { computePipeline, perDevice } from './pipelines';
import { resolveWgslModule } from './wgsl-modules';

const RAYS_MAX = 12, CELL = 16, COARSE = 4, FINE_MAX = 2048, GRID = 4;
/** Of white: light whose wings, taken all together, stay under this is not bright. */
const SHOWS = .02;
const STAGES = ['list_fine', 'list_coarse', 'spread_wings', 'add_wings'] as const;

export const wingsCode = (packed: boolean) => resolveWgslModule('engine/camera/shaders/telescope-wings.wgsl', { 'engine/camera/shaders/telescope-wings.wgsl': shader,
  'engine/volume/shaders/light-planes.wgsl': packed ? packedPlanes : floatPlanes, 'engine/volume/shaders/packed-light.wgsl': packedLight, 'engine/points/shaders/splat-types.wgsl': splatTypes,
  'generated/shaders/abi.wgsl': abiWgsl, 'generated/shaders/constants.wgsl': constantsWgsl });

/** The layout and the four shaders, one set a device and plane format. */
export const wingsPipes = perDevice((device: GPUDevice) => {
  const type = (b: number): GPUBufferBindingType => b === 0 || b === 7 ? 'uniform' : b < 5 ? 'storage' : 'read-only-storage';
  const layout = device.createBindGroupLayout({ label: 'telescope wings', entries: Array.from({ length: 8 }, (_, binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type: type(binding) } })) });
  const made = new Map<boolean, GPUComputePipeline[]>(), plan = (packed: boolean) => {
    const module = device.createShaderModule({ label: 'telescope wings', code: wingsCode(packed) }), over = device.createPipelineLayout({ bindGroupLayouts: [layout] });
    return STAGES.map((entryPoint): GPUComputePipelineDescriptor => ({ label: 'telescope', layout: over, compute: { module, entryPoint } }));
  };
  return { layout, has: (packed: boolean) => made.has(packed),
    now(packed: boolean) { let p = made.get(packed); if (!p) made.set(packed, p = plan(packed).map(d => device.createComputePipeline(d))); return p; },
    async make(packed: boolean) { const p = await Promise.all(plan(packed).map(d => computePipeline(device, `telescope wings ${d.compute.entryPoint}`, d, true))); if (!made.has(packed)) made.set(packed, p); } };
});

export function wingCells(widthPx: number, heightPx: number) {
  const side = CELL * COARSE;
  return FINE_MAX + Math.ceil(widthPx/side) * Math.ceil(heightPx/side);
}

export class TelescopeWings {
  private readonly layout: GPUBindGroupLayout;
  private readonly shared: ReturnType<typeof wingsPipes>;
  private readonly params: GPUBuffer;
  private readonly list: GPUBuffer;
  private readonly glare: GPUBuffer;
  private corona?: GPUBuffer;
  /** As prepared, for tests. */
  laws!: Wings;
  share!: [number, number, number];

  constructor(private readonly device: GPUDevice, private readonly width: number, private readonly height: number, private readonly stride: number) {
    this.shared = wingsPipes(device);
    this.layout = this.shared.layout;
    this.params = device.createBuffer({ label: 'wings', size: 4 * (20 + 12 * RAYS_MAX), usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.list = device.createBuffer({ label: 'bright cells', size: 16 + 32 * wingCells(width,height), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.glare = device.createBuffer({ label: 'glare', size: 16 * Math.ceil(width / GRID) * Math.ceil(height / GRID), usage: GPUBufferUsage.STORAGE });
  }

  /** Of an instrument with a real pupil. `reach`: half-width of the square of pixels that the kernels in use fill. */
  prepare(camera: PhysicalCameraConfig, wavelengthsUm: readonly number[], pixelScaleArcsec: number, reach: number): void {
    const w = this.laws = wingsOf(camera, wavelengthsUm, pixelScaleArcsec), rays = w.rays.slice(0, RAYS_MAX);
    this.share = [0, 1, 2].map(c => Math.min(.5, wingShare(w, reach, GRID, c))) as [number, number, number];
    const data = new Float32Array(20 + 12 * RAYS_MAX), words = new Uint32Array(data.buffer);
    words.set([this.width, this.height, this.stride, rays.length]);
    data[4] = reach;
    data[5] = Math.max(4, SHOWS / Math.max(...this.share, 1e-9));
    words[6] = w.corona?.length ?? 0;
    data.set(w.round, 8);
    data.set([w.scatter.amp, w.scatter.core, w.scatter.beta], 12);
    data.set(this.share, 16);
    rays.forEach((s, i) => data.set([s.x, s.y, 0, 0, ...s.k, 0, ...s.r0.map(x => x * x)], 20 + 12 * i));
    this.device.queue.writeBuffer(this.params, 0, data);
    this.corona?.destroy();
    this.corona = this.device.createBuffer({ label: 'corona of the wings', size: Math.max(4, 4 * (w.corona?.length ?? 0)), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    if (w.corona) this.device.queue.writeBuffer(this.corona, 0, Float32Array.from(w.corona));
  }

  /** After the telescope's own passes, on its planes. `exposure` is the light meter's state. */
  encode(enc: GPUCommandEncoder, packed: boolean, scene: GPUBuffer, result: GPUBuffer, exposure: GPUBuffer, obs: GPUBuffer): void {
    const pipes = this.shared.now(packed);
    enc.clearBuffer(this.list, 0, 16);
    const bind = this.device.createBindGroup({ layout: this.layout, entries: [this.params, scene, result, this.list, this.glare, this.corona!, exposure, obs].map((buffer, binding) => ({ binding, resource: { buffer } })) });
    const pass = enc.beginComputePass({ label: 'telescope wings' }), over = (n: number): [number, number] => [Math.ceil(this.width / n), Math.ceil(this.height / n)];
    pass.setBindGroup(0, bind);
    [CELL, CELL * COARSE, 8 * GRID, 8].forEach((n, i) => { pass.setPipeline(pipes[i]!); pass.dispatchWorkgroups(...over(n)); });
    pass.end();
  }

  destroy(): void { for (const b of [this.params, this.list, this.glare, this.corona]) b?.destroy(); }
}
