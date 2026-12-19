/**
 * Gas maps for the fill (BRICKS.md section 5): one layer per component
 * galaxy, built once per system version by the gas agent's rasteriser
 * (gas-compute.ts, 512^2), with a box-filtered mip chain so a voxel reads
 * the maps at its own footprint (vt-fill.wgsl vt_gas_fp). Fill-only.
 */
import { createGasMapBuilder } from '../physics/dust/gas-compute';
import { GAS_MAP_R, GAS_PARAM_VEC4, prepareGasMaps } from '../physics/dust/gas-maps';
import { evalYoungMidplaneZ } from '../subsystems/galaxy-field';
import type { AnalyticDiscGas } from '../physics/gas/gas-field';
import type { GalaxyStructureContext } from '../subsystems/galaxy-field';

// Level 0 converts the builder's rgba32float maps; each later level is the box mean of the one above.
const COPY_WGSL = /* wgsl */`
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) g: vec3u) {
  if (any(g.xy >= textureDimensions(dst))) { return; }
  textureStore(dst, g.xy, textureLoad(src, vec2i(g.xy), 0));
}`;
const MIP_WGSL = /* wgsl */`
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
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
  /** Array layer 2k: face-on columns of layer k; 2k + 1: its aux (vt_gas_direct, vt-fill). */
  maps: GPUTexture;
  params: GPUBuffer;
  /** Per layer: the CPU params (fill tables copy the primary's rows into the system table). */
  /** Per layer: params, named clouds, radial grid, and the mid-plane's z range per radial row (min, max; local units). */
  layers: { params: Float32Array; clouds: Float32Array; rMin: number; lnSpan: number; midplane: Float32Array }[] = [];
  private constructor(maps: GPUTexture, params: GPUBuffer) { this.maps = maps; this.params = params; }

  static async build(device: GPUDevice, comps: VtGasComponent[], n = GAS_MAP_R): Promise<VtGasMaps> {
    const levels = Math.log2(n) + 1;
    const layers = Math.max(1, comps.length);
    // rgba16float: one hardware trilinear sample per map in the sampler (ruling 1).
    const maps = device.createTexture({ label: 'vt gas maps', size: [n, n, 2 * layers], format: 'rgba16float', mipLevelCount: levels,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC });
    const params = device.createBuffer({ label: 'vt gas params', size: Math.max(1, comps.length) * GAS_PARAM_VEC4 * 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const out = new VtGasMaps(maps, params);
    const build = await createGasMapBuilder(device);
    const mip = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: MIP_WGSL, label: 'vt gas mip' }), entryPoint: 'main' } });
    const copy = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: COPY_WGSL, label: 'vt gas copy' }), entryPoint: 'main' } });
    const view = (l: number, a: number) => maps.createView({ dimension: '2d', baseMipLevel: l, mipLevelCount: 1, baseArrayLayer: a, arrayLayerCount: 1 });
    for (const [layer, c] of comps.entries()) {
      const prep = prepareGasMaps(c.gas, c.ctx, n, n, true);
      const midplane = vtMidplaneRows(c.gas, c.ctx, prep.rows, n);
      out.layers.push({ params: prep.params, clouds: prep.clouds, rMin: prep.rMin, lnSpan: prep.lnSpan, midplane });
      device.queue.writeBuffer(params, layer * GAS_PARAM_VEC4 * 16, prep.params);
      const g = build(c.gas, c.ctx, n);
      const enc = device.createCommandEncoder();
      for (const [a, src] of [[2 * layer, g.map], [2 * layer + 1, g.aux]] as const) {
        const p = enc.beginComputePass();
        p.setPipeline(copy);
        p.setBindGroup(0, device.createBindGroup({ layout: copy.getBindGroupLayout(0), entries: [
          { binding: 0, resource: src.createView() }, { binding: 1, resource: view(0, a) }] }));
        p.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8));
        p.end();
      }
      for (let l = 1; l < levels; l++) for (const a of [2 * layer, 2 * layer + 1]) {
        const p = enc.beginComputePass();
        p.setPipeline(mip);
        p.setBindGroup(0, device.createBindGroup({ layout: mip.getBindGroupLayout(0), entries: [
          { binding: 0, resource: view(l - 1, a) }, { binding: 1, resource: view(l, a) },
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

  /** Mid-plane z range of layer l over radii [r0, r1] (local units). */
  midplaneRange(l: number, r0: number, r1: number): [number, number] {
    const g = this.layers[l]!;
    return vtMidplaneRange(g.midplane, g.rMin, g.lnSpan, r0, r1);
  }

  destroy() { this.maps.destroy(); this.params.destroy(); }
}

/** The maps' aux.x (young mid-plane: warp and corrugation) bounded per radial row over azimuth (min, max; local units). */
export function vtMidplaneRows(gas: { tables: { kpcPerUnit: number } }, ctx: Parameters<typeof evalYoungMidplaneZ>[0],
  rows: readonly { r: number; offset: number }[], nPhi: number): Float32Array {
  const out = new Float32Array(2 * rows.length);
  for (const [i, row] of rows.entries()) {
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < nPhi; j++) {
      const z = evalYoungMidplaneZ(ctx, row.r / gas.tables.kpcPerUnit, 2 * Math.PI * (j + .5) / nPhi + row.offset);
      lo = Math.min(lo, z); hi = Math.max(hi, z);
    }
    out[2 * i] = lo; out[2 * i + 1] = hi;
  }
  return out;
}

/** Mid-plane range over radii [r0, r1] from vtMidplaneRows (rows on the maps' log-radius grid). */
export function vtMidplaneRange(rows: Float32Array, rMin: number, lnSpan: number, r0: number, r1: number): [number, number] {
  const nR = rows.length / 2;
  const at = (r: number) => Math.min(nR - 1, Math.max(0, Math.floor(Math.log(Math.max(r, 1e-9) / rMin) / lnSpan * nR)));
  let lo = Infinity, hi = -Infinity;
  for (let i = at(r0); i <= at(r1); i++) { lo = Math.min(lo, rows[2 * i]!); hi = Math.max(hi, rows[2 * i + 1]!); }
  return [lo, hi];
}
