/**
 * Gas maps for the fill (BRICKS.md section 5): one layer per component
 * galaxy, built once per system version by the gas agent's rasteriser
 * (gas-compute.ts, 512^2), with a box-filtered mip chain so a voxel reads
 * the maps at its own footprint (vt-fill.wgsl vt_gas_fp). Fill-only.
 */
import { computePipeline, perDevice } from '../gpu/pipelines';
import { createGasMapBuilder, gasInputs } from '../../makers/galaxy/physics/dust/gas-compute';
import { GAS_MAP_R, GAS_PARAM_VEC4, hydrogenPerDust } from '../../makers/galaxy/physics/dust/gas-maps';
import { evalYoungMidplaneZ } from '../../makers/galaxy/subsystems/galaxy-field';
import { unevenBounds } from '../../makers/galaxy/physics/gas/uneven';
import { unevenGasPipe, unevenRows } from './uneven-gpu';
import type { AnalyticDiscGas } from '../../makers/galaxy/physics/gas/gas-field';
import type { GalaxyStructureContext } from '../../makers/galaxy/subsystems/galaxy-field';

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

// Azimuthal radial bounds over every mip of the f16 gas maps (32 KB / layer):
//   rows[2*i + 0] = (max(H2+clumped), max(cold), max(warm), max(lifted))
//   rows[2*i + 1] = (min(z0), max(z0), max(young or its spread light), min(any phase))
const BOUNDS_WGSL = /* wgsl */`
@group(0) @binding(0) var maps: texture_2d_array<f32>;
@group(0) @binding(1) var<storage, read_write> rows: array<vec4f>;
var<workgroup> max_a: array<vec4f, 64>;
var<workgroup> aux_b: array<vec4f, 64>;

@compute @workgroup_size(64)
fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) lane: u32) {
  let width = textureDimensions(maps).x;
  let last = 2u * width - 1u;
  let mip = firstLeadingBit(width) - firstLeadingBit(last - g.x);
  let n = width >> mip;
  let x = g.x - (2u * width - 2u * n);
  let row = 1024u - (1024u >> mip) + x;
  var ma = vec4f(-1e30);
  var zmin = 1e30;
  var zmax = -1e30;
  var ymax = -1e30;
  var pmin = 1e30;
  for (var y = lane; y < n; y += 64u) {
    let ij = vec2u(x, y);
    let a = textureLoad(maps, ij, 2u * g.y, mip);
    let b = textureLoad(maps, ij, 2u * g.y + 1u, mip);
    ma = max(ma, vec4f(a.x + b.w, a.y, a.z, a.w));
    zmin = min(zmin, b.x);
    zmax = max(zmax, b.x);
    ymax = max(ymax, max(b.y, b.z));
    pmin = min(pmin, min(min(a.x, a.y), min(min(a.z, a.w), b.w)));
  }
  max_a[lane] = ma;
  aux_b[lane] = vec4f(zmin, zmax, ymax, pmin);
  for (var step = 32u; step > 0u; step >>= 1u) {
    workgroupBarrier();
    if (lane < step) {
      max_a[lane] = max(max_a[lane], max_a[lane + step]);
      let o = aux_b[lane + step];
      aux_b[lane] = vec4f(min(aux_b[lane].x, o.x), max(aux_b[lane].y, o.y),
                          max(aux_b[lane].z, o.z), min(aux_b[lane].w, o.w));
    }
  }
  if (lane == 0u) {
    let base = 2u * (1024u * g.y + row);
    rows[base] = max_a[0];
    rows[base + 1u] = aux_b[0];
  }
}`;

/** Bounds of one galaxy: 1024 radial rows over all mips, two vec4s each. */
const BOUNDS_BYTES = 1024 * 32;

/** `layer`: where its maps go; absent: its place in the list. */
export interface VtGasComponent { gas: AnalyticDiscGas; ctx: GalaxyStructureContext; layer?: number; inputs?: GasLayerInputs }

export type GasLayerInputs = ReturnType<typeof gasLayerInputs>;
export function gasLayerInputs(ctx: GalaxyStructureContext, n = GAS_MAP_R, gas = ctx.gas!) {
  const prep = gasInputs(gas, ctx, n);
  return { prep, midplane: vtMidplaneRows(gas, ctx, prep.rows, n), hydrogen: hydrogenPerDust(gas, prep.rMin, prep.lnSpan) };
}

const levelPipes = perDevice(async (device: GPUDevice) => {
  const pipe = (code: string, label: string) => computePipeline(device, label, { layout: 'auto', compute: { module: device.createShaderModule({ code, label }), entryPoint: 'main' } });
  const [mip, copy, bounds] = await Promise.all([pipe(MIP_WGSL, 'vt gas mip'), pipe(COPY_WGSL, 'vt gas copy'), pipe(BOUNDS_WGSL, 'vt gas bounds')]);
  return { mip, copy, bounds };
});

export class VtGasMaps {
  /** Array layer 2k: face-on columns of layer k; 2k + 1: its aux (vt_gas_direct, vt-fill). */
  maps: GPUTexture;
  params: GPUBuffer;
  bounds?: GPUBuffer;
  /** Per layer: the CPU params (fill tables copy the primary's rows into the system table). */
  /** Per layer: params, named clouds, radial grid, and the mid-plane's z range per radial row (min, max; local units). */
  /** kept: share of the drawn clouds' gas that the disc could give; lent: what the regions' clouds took over what the map's dense clouds have left, where it goes back from afar. */
  layers: { kept: number; lent: number; params: Float32Array; hydrogen: Float32Array; clouds: Float32Array; rMin: number; lnSpan: number; midplane: Float32Array }[] = [];
  private constructor(private device: GPUDevice, private n: number, cap: number, spanBounds: boolean) {
    // rgba16float: one hardware trilinear sample per map in the sampler (ruling 1).
    this.maps = device.createTexture({ label: 'vt gas maps', size: [n, n, 2 * cap], format: 'rgba16float', mipLevelCount: Math.log2(n) + 1,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC });
    this.params = device.createBuffer({ label: 'vt gas params', size: cap * GAS_PARAM_VEC4 * 16,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
    if (spanBounds) this.bounds = device.createBuffer({ label: 'vt gas bounds', size: cap * BOUNDS_BYTES, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
  }

  /** `stays`: maps that are there already, and the layers of them that go over as they are, copied on the card to where they are read next. */
  static async build(device: GPUDevice, comps: VtGasComponent[], n = GAS_MAP_R, spanBounds = true, stays?: { maps: VtGasMaps; layers: readonly { from: number; to: number }[] }): Promise<VtGasMaps> {
    if (spanBounds && (n < 1 || n > 512 || (n & (n - 1)) !== 0)) throw Error('vt: span bounds need a power-of-two gas map up to 512');
    const at = comps.map((c, i) => c.layer ?? i), to = (stays?.layers ?? []).map(l => l.to), cap = Math.max(0, ...at, ...to) + 1;
    if (new Set([...at, ...to]).size !== at.length + to.length) throw new RangeError('vt: two galaxies in one layer of the gas maps');
    const out = new VtGasMaps(device, n, cap, spanBounds);
    if (stays?.layers.length) out.bring(stays.maps, stays.layers);
    for (const [i, c] of comps.entries()) await out.put(at[i]!, c);
    return out;
  }

  private bring(from: VtGasMaps, layers: readonly { from: number; to: number }[]): void {
    const { device, n } = this, enc = device.createCommandEncoder({ label: 'vt gas stays' });
    for (const { from: old, to } of layers) {
      for (let l = 0; n >> l; l++) enc.copyTextureToTexture({ texture: from.maps, mipLevel: l, origin: [0, 0, 2 * old] }, { texture: this.maps, mipLevel: l, origin: [0, 0, 2 * to] }, [n >> l, n >> l, 2]);
      enc.copyBufferToBuffer(from.params, old * GAS_PARAM_VEC4 * 16, this.params, to * GAS_PARAM_VEC4 * 16, GAS_PARAM_VEC4 * 16);
      if (this.bounds) enc.copyBufferToBuffer(from.bounds!, old * BOUNDS_BYTES, this.bounds, to * BOUNDS_BYTES, BOUNDS_BYTES);
      this.layers[to] = from.layers[old]!;
    }
    device.queue.submit([enc.finish()]);
  }

  /** Bytes on the card. */
  bytes(): number { const { n } = this; let t = 0; for (let l = 0; n >> l; l++) t += (n >> l) ** 2 * 8; return this.maps.depthOrArrayLayers * t + this.params.size + (this.bounds?.size ?? 0); }

  /** Make one galaxy's maps, whole, in its own layers. No word of another layer is written. */
  async put(layer: number, c: VtGasComponent): Promise<void> {
    const { device, n, maps, params } = this, levels = Math.log2(n) + 1;
    const [build, { mip, copy, bounds }] = await Promise.all([createGasMapBuilder(device), levelPipes(device)]);
    const view = (l: number, a: number) => maps.createView({ dimension: '2d', baseMipLevel: l, mipLevelCount: 1, baseArrayLayer: a, arrayLayerCount: 1 });
    const { prep, midplane, hydrogen } = c.inputs ?? gasLayerInputs(c.ctx, n, c.gas);
    this.layers[layer] = { kept: prep.kept, lent: (prep as { lent?: number }).lent ?? 0, params: prep.params, hydrogen, clouds: prep.clouds, rMin: prep.rMin, lnSpan: prep.lnSpan, midplane };
    device.queue.writeBuffer(params, layer * GAS_PARAM_VEC4 * 16, prep.params);
    const g = build(c.gas, c.ctx, n, prep);
    const uneven = c.ctx.uneven && { pipe: await unevenGasPipe(device), made: [unevenRows(c.ctx.uneven), Float32Array.from(prep.rows.flatMap(q => [q.r / c.gas.tables.kpcPerUnit, q.offset, 0, 0]))].map(data => {
      const b = device.createBuffer({ label: 'uneven', size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(b, 0, data);
      return b;
    }) };
    const enc = device.createCommandEncoder();
    if (uneven) {
      const p = enc.beginComputePass();
      p.setPipeline(uneven.pipe);
      p.setBindGroup(0, device.createBindGroup({ layout: uneven.pipe.getBindGroupLayout(0), entries: [g.map.createView(), g.aux.createView(), view(0, 2 * layer), view(0, 2 * layer + 1),
        ...uneven.made.map(buffer => ({ buffer }))].map((resource, binding) => ({ binding, resource })) }));
      p.dispatchWorkgroups(n);
      p.end();
    } else for (const [a, src] of [[2 * layer, g.map], [2 * layer + 1, g.aux]] as const) {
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
    if (this.bounds) {
      const p = enc.beginComputePass({ label: 'vt gas bounds' });
      p.setPipeline(bounds);
      p.setBindGroup(0, device.createBindGroup({ layout: bounds.getBindGroupLayout(0), entries: [
        { binding: 0, resource: maps.createView({ dimension: '2d-array', baseArrayLayer: 2 * layer, arrayLayerCount: 2 }) },
        { binding: 1, resource: { buffer: this.bounds, offset: layer * BOUNDS_BYTES, size: BOUNDS_BYTES } },
      ] }));
      p.dispatchWorkgroups(2 * n - 1, 1);
      p.end();
    }
    device.queue.submit([enc.finish()]);
    g.destroy();
    uneven?.made.forEach(b => b.destroy());
  }

  /** Mid-plane z range of layer l over radii [r0, r1] (local units). */
  midplaneRange(l: number, r0: number, r1: number): [number, number] {
    const g = this.layers[l]!;
    return vtMidplaneRange(g.midplane, g.rMin, g.lnSpan, r0, r1);
  }

  destroy() { this.maps.destroy(); this.params.destroy(); this.bounds?.destroy(); }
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
    if (ctx.uneven) { const r = row.r / gas.tables.kpcPerUnit, [a, b] = unevenBounds(ctx.uneven, r, r); lo += a; hi += b; }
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
