/** The one bind group that every consumer reads the VolumeSampler through (group VT_GROUP, bindings.ts). */
import { VT_BINDINGS, VT_FLOW_BINDINGS } from './bindings';
import type { FlowScene } from './flow';

/** Explicit layout of group VT_GROUP. */
export function vtBindGroupLayout(device: GPUDevice): GPUBindGroupLayout {
  const C = GPUShaderStage.COMPUTE, B = VT_BINDINGS;
  const ro = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: C, buffer: { type: 'read-only-storage' } });
  const un = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: C, buffer: { type: 'uniform' } });
  const t3 = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: C, texture: { viewDimension: '3d' } });
  return device.createBindGroupLayout({ label: 'vt group', entries: [
    ro(B.systems), ro(B.nodes), ro(B.prims), ro(B.tables), un(B.comp), un(B.frame),
    t3(B.c1), t3(B.gamerLut), t3(B.tiles),
    { binding: B.sampler, visibility: C, sampler: { type: 'filtering' } },
    { binding: B.stats, visibility: C, buffer: { type: 'storage' } },
    un(B.neb), un(B.nebFrame), un(B.dustIr),
    { binding: B.gas, visibility: C, texture: { viewDimension: '2d-array' } },
    { binding: B.hii, visibility: C, texture: { viewDimension: '2d-array' } }, { binding: B.shell, visibility: C, texture: { viewDimension: '2d' } },
    { binding: B.gasSampler, visibility: C, sampler: { type: 'filtering' } },
    un(VT_FLOW_BINDINGS.flows), t3(VT_FLOW_BINDINGS.texture),
    { binding: VT_FLOW_BINDINGS.map, visibility: C, texture: { viewDimension: '3d', sampleType: 'uint' } },
    { binding: VT_FLOW_BINDINGS.sampler, visibility: C, sampler: { type: 'filtering' } },
  ] });
}

/** What stands in the group: the shared buffers, and the textures of the scene shown (or flat ones). */
export interface VtGroupParts {
  layout: GPUBindGroupLayout; systems: GPUBuffer; nodes: GPUBuffer; prims: GPUBuffer; tables: GPUBuffer; comp: GPUBuffer; frame: GPUBuffer; stats: GPUBuffer;
  neb: GPUBuffer; nebFrame: GPUBuffer; dustIr: GPUBuffer; sampler: GPUSampler; gasSampler: GPUSampler;
  c1: GPUTexture; lut: GPUTexture; gas: GPUTexture; hii: GPUTexture; tiles: GPUTexture; shell: GPUTexture; library: Pick<FlowScene['library'], 'uniforms' | 'texture' | 'map' | 'sampler'>;
}
export function vtBindGroup(device: GPUDevice, b: VtGroupParts): GPUBindGroup {
  const { library } = b, B = VT_BINDINGS, F = VT_FLOW_BINDINGS, v3 = (t: GPUTexture) => t.createView({ dimension: '3d' });
  return device.createBindGroup({ label: 'vt', layout: b.layout, entries: [
    { binding: B.systems, resource: { buffer: b.systems } }, { binding: B.nodes, resource: { buffer: b.nodes } },
    { binding: B.prims, resource: { buffer: b.prims } }, { binding: B.tables, resource: { buffer: b.tables } },
    { binding: B.comp, resource: { buffer: b.comp } }, { binding: B.frame, resource: { buffer: b.frame } },
    { binding: B.c1, resource: v3(b.c1) },
    { binding: B.gamerLut, resource: v3(b.lut) },
    { binding: B.sampler, resource: b.sampler }, { binding: B.stats, resource: { buffer: b.stats } },
    { binding: B.neb, resource: { buffer: b.neb } }, { binding: B.nebFrame, resource: { buffer: b.nebFrame } },
    { binding: B.dustIr, resource: { buffer: b.dustIr } },
    { binding: B.gas, resource: b.gas.createView({ dimension: '2d-array' }) },
    { binding: B.gasSampler, resource: b.gasSampler },
    { binding: B.hii, resource: b.hii.createView({ dimension: '2d-array' }) }, { binding: B.tiles, resource: v3(b.tiles) },
    { binding: B.shell, resource: b.shell.createView({ dimension: '2d', arrayLayerCount: 1 }) },
    { binding: F.flows, resource: { buffer: library.uniforms } }, { binding: F.texture, resource: v3(library.texture) },
    { binding: F.map, resource: v3(library.map) }, { binding: F.sampler, resource: library.sampler },
  ] });
}
