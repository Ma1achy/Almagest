/**
 * Gas maps for the fill (BRICKS.md section 5): one layer per component
 * galaxy, built once per system version by the gas agent's rasteriser
 * (gas-compute.ts, 512^2), with a box-filtered mip chain so a voxel reads
 * the maps at its own footprint (vt-fill.wgsl vt_gas_fp). Fill-only.
 */
import { createGasMapBuilder } from '../physics/dust/gas-compute';
import { GAS_MAP_R, GAS_PARAM_VEC4, prepareGasMaps } from '../physics/dust/gas-maps';
import type { AnalyticDiscGas } from '../physics/gas/gas-field';
import type { GalaxyStructureContext } from '../subsystems/galaxy-field';

const MIP_WGSL = /* wgsl */`
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba32float, write>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = textureDimensions(dst);
  if (any(g.xy >= n)) { return; }
  let s = textureDimensions(src);
  let i = vec2i(g.xy) * 2;
  // Radial rows clamp; azimuth wraps (the maps are periodic in y).
  let x1 = min(i.x + 1, i32(s.x) - 1);
  let y1 = (i.y + 1) % i32(s.y);
  let v = textureLoad(src, i, 0) + textureLoad(src, vec2i(x1, i.y), 0) + textureLoad(src, vec2i(i.x, y1), 0) + textureLoad(src, vec2i(x1, y1), 0);
  textureStore(dst, g.xy, 0.25 * v);
}`;

export interface VtGasComponent { gas: AnalyticDiscGas; ctx: GalaxyStructureContext }

export class VtGasMaps {
  map: GPUTexture;
  aux: GPUTexture;
  params: GPUBuffer;
  /** Per layer: the CPU params (fill tables copy the primary's rows into the system table). */
  layers: { params: Float32Array; clouds: Float32Array; rMin: number; lnSpan: number }[] = [];
  private constructor(map: GPUTexture, aux: GPUTexture, params: GPUBuffer) { this.map = map; this.aux = aux; this.params = params; }

  static async build(device: GPUDevice, comps: VtGasComponent[], n = GAS_MAP_R): Promise<VtGasMaps> {
    const levels = Math.log2(n) + 1;
    const layers = Math.max(1, comps.length);
    const tex = (label: string) => device.createTexture({ label, size: [n, n, layers], format: 'rgba32float', mipLevelCount: levels,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_DST });
    const map = tex('vt gas map'), aux = tex('vt gas aux');
    const params = device.createBuffer({ label: 'vt gas params', size: Math.max(1, comps.length) * GAS_PARAM_VEC4 * 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const out = new VtGasMaps(map, aux, params);
    const build = await createGasMapBuilder(device);
    const mip = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: MIP_WGSL, label: 'vt gas mip' }), entryPoint: 'main' } });
    for (const [layer, c] of comps.entries()) {
      const prep = prepareGasMaps(c.gas, c.ctx, n, n, true);
      out.layers.push({ params: prep.params, clouds: prep.clouds, rMin: prep.rMin, lnSpan: prep.lnSpan });
      device.queue.writeBuffer(params, layer * GAS_PARAM_VEC4 * 16, prep.params);
      const g = build(c.gas, c.ctx, n);
      const enc = device.createCommandEncoder();
      enc.copyTextureToTexture({ texture: g.map }, { texture: map, origin: [0, 0, layer] }, [n, n, 1]);
      enc.copyTextureToTexture({ texture: g.aux }, { texture: aux, origin: [0, 0, layer] }, [n, n, 1]);
      for (let l = 1; l < levels; l++) for (const t of [map, aux]) {
        const p = enc.beginComputePass();
        p.setPipeline(mip);
        p.setBindGroup(0, device.createBindGroup({ layout: mip.getBindGroupLayout(0), entries: [
          { binding: 0, resource: t.createView({ dimension: '2d', baseMipLevel: l - 1, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 }) },
          { binding: 1, resource: t.createView({ dimension: '2d', baseMipLevel: l, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 }) },
        ] }));
        const m = n >> l;
        p.dispatchWorkgroups(Math.ceil(m / 8), Math.ceil(m / 8));
        p.end();
      }
      device.queue.submit([enc.finish()]);
      g.destroy();
    }
    return out;
  }

  destroy() { this.map.destroy(); this.aux.destroy(); this.params.destroy(); }
}
