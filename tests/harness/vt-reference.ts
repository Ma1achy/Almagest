// Host for the test-only reference march (vt-reference.wgsl). Never imported
// by the renderer. Given the live field inputs (DustFieldParams uniform,
// gas maps, the live clip's cavity, solar layer and local clouds, and the
// volumetric uniform's halo and shear rows), it integrates tau_V columns for
// arbitrary rays by brute force, so brick error and model change separate
// (BRICKS.md R1).
import refSrc from './vt-reference.wgsl?raw';
import fieldSrc from '../../src/shaders/photometric/dust-field.wgsl?raw';
import densitySrc from '../../src/shaders/photometric/dust-density.wgsl?raw';
import { dustAnchor } from '../../src/photometric/physics/dust/anchor';
import { anchorWgsl } from '../unit/anchor-wgsl';
import { LUT_N, LUT_NA, LUT_SLICES } from '../../src/photometric/physics/dust/gamer';
import { calmLoss } from '../../src/photometric/volume/fill-tables';
import { galacticDirection } from '../../src/photometric/milky-way';

export interface ReferenceInputs {
  /** dust-field.wgsl DustFieldParams, 32 floats (live dustFieldUniform). */
  field: Float32Array;
  /** GasMapParams (prepareGasMaps(...).params); the bubble factor is turned off here. */
  gasParams: Float32Array;
  gasClouds: Float32Array;
  /** gas.ts VtGasMaps.maps: array layers 2 layer (columns) and 2 layer + 1 (aux). */
  maps: GPUTexture;
  /** GAMER LUT bytes (gamer-lut.r16f). */
  lut: ArrayBuffer;
  /** Volumetric uniform floats (splat-types.wgsl VolumetricUniform). */
  vol: Float32Array;
  /** Live DustClip floats (dust-volume.ts clipF32). */
  clip: Float32Array;
  /** Mean of the halo wisp factor (.58 + .84 w); 1 at w = 0.5. */
  wisp?: number;
  /** Gas layer of the maps (default 0). */
  layer?: number;
}

const DV_CLOUDS = 68;
const strip = (s: string) => s.replace(/^\/\/\s*#import.*$/gm, '');

export function referenceCfg(inp: ReferenceInputs) {
  const v = inp.vol, c = inp.clip;
  const nLocal = Math.min(c[27] ?? 0, DV_CLOUDS);
  const cfg = new Float32Array(4 * (14 + 4 * Math.max(1, nLocal)));
  cfg.set(v.subarray(240, 256), 0);                       // dust_shear
  cfg.set([v[232]!, v[239]!, inp.wisp ?? 1, nLocal], 16);   // winding, shear radius, wisp, clouds
  cfg.set(v.subarray(0, 4), 20);                          // cfg0
  cfg.set(v.subarray(36, 40), 24);                        // ambient_cfg
  cfg.set(v.subarray(24, 28), 28);                        // agn_cone
  cfg.set(v.subarray(32, 36), 32);                        // hii_if_tint
  // Loss of the warm gas's calm share per young-star weight (vt-sample.wgsl misc2.y); the top period is 0.35 kpc.
  cfg[32] = calmLoss(inp.gasParams, .35 / inp.field[0]!);
  cfg.set(c.subarray(28, 36), 36);                        // cav[0..1]
  cfg.set(c.subarray(36 + 16 * DV_CLOUDS, 36 + 16 * DV_CLOUDS + 12), 44);  // solar[0..2]
  cfg.set(c.subarray(36, 36 + 16 * nLocal), 56);          // local clouds
  return cfg;
}

export async function createReference(device: GPUDevice, inp: ReferenceInputs) {
  const cfg0 = referenceCfg(inp);
  const anchor = dustAnchor(inp.field, { knots: cfg0.subarray(0, 16), winding: cfg0[16]!, maxR: cfg0[17]! }, [0, 0, 0]);
  const code = [fieldSrc, densitySrc, refSrc].map(strip).join('\n') + anchorWgsl(anchor);
  const module = device.createShaderModule({ code, label: 'vt-reference' });
  const info = await module.getCompilationInfo();
  const errors = info.messages.filter(m => m.type === 'error').map(m => `${m.lineNum}: ${m.message}`);
  if (errors.length) throw new Error('vt-reference: ' + errors.slice(0, 6).join('\n'));
  const pipe = await device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'main' } });
  const buf = (data: ArrayBufferView, usage: number) => {
    const b = device.createBuffer({ size: Math.max(16, Math.ceil(data.byteLength / 16) * 16), usage: usage | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(b, 0, data as BufferSource);
    return b;
  };
  const gp = inp.gasParams.slice();
  gp[4 * 2 + 3] = 0;  // bubble1.w: the cavity is applied once, as the tree's prim
  const lut = device.createTexture({ size: [LUT_N, LUT_N, LUT_SLICES], dimension: '3d', format: 'r16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  device.queue.writeTexture({ texture: lut }, new Uint16Array(inp.lut), { bytesPerRow: LUT_N * 2, rowsPerImage: LUT_N }, [LUT_N, LUT_N, LUT_NA]);
  const fixed = [
    { binding: 0, resource: { buffer: buf(inp.field, GPUBufferUsage.UNIFORM) } },
    { binding: 1, resource: { buffer: buf(gp, GPUBufferUsage.UNIFORM) } },
    { binding: 2, resource: inp.maps.createView({ dimension: '2d', baseArrayLayer: 2 * (inp.layer ?? 0), arrayLayerCount: 1 }) },
    { binding: 3, resource: inp.maps.createView({ dimension: '2d', baseArrayLayer: 2 * (inp.layer ?? 0) + 1, arrayLayerCount: 1 }) },
    { binding: 4, resource: { buffer: buf(inp.gasClouds.length ? inp.gasClouds : new Float32Array(4), GPUBufferUsage.STORAGE) } },
    { binding: 5, resource: lut.createView() },
    { binding: 6, resource: device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'nearest' }) },
    { binding: 7, resource: { buffer: buf(referenceCfg(inp), GPUBufferUsage.STORAGE) } },
  ];
  /** rays: 12 floats each (o, t0, d unit, t1, footprint per unit distance, steps, 0, 0). Returns 4 taus per ray. */
  return async function columns(rays: Float32Array, chunk = 2048): Promise<Float32Array> {
    const n = rays.length / 12, out = new Float32Array(4 * n);
    for (let s = 0; s < n; s += chunk) {
      const m = Math.min(chunk, n - s);
      const rb = buf(rays.subarray(12 * s, 12 * (s + m)), GPUBufferUsage.STORAGE);
      const ob = device.createBuffer({ size: 16 * m, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
      const rd = device.createBuffer({ size: 16 * m, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      const e = device.createCommandEncoder();
      const p = e.beginComputePass();
      p.setPipeline(pipe);
      p.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [...fixed,
        { binding: 8, resource: { buffer: rb } }, { binding: 9, resource: { buffer: ob } }] }));
      p.dispatchWorkgroups(Math.ceil(m / 64));
      p.end();
      e.copyBufferToBuffer(ob, 0, rd, 0, 16 * m);
      device.queue.submit([e.finish()]);
      await rd.mapAsync(GPUMapMode.READ);
      out.set(new Float32Array(rd.getMappedRange()), 4 * s);
      rd.unmap(); rb.destroy(); ob.destroy(); rd.destroy();
    }
    return out;
  };
}

/** The milky-way spec's tauVColumn sightlines: the centre of each cell of a
 * W x H grid (the spec keeps the central ray of a 5x finer render), with the
 * footprint of the finer render. Rays start at the eye and leave at tMax. */
export function sunRays(eye: readonly number[], lDeg: number, bDeg: number, fovDeg: number, W: number, H: number,
  scale: number, tMax: number, steps: number, t0 = 1e-6): Float32Array {
  const f = galacticDirection(lDeg, bDeg);
  const pole = Math.abs(f[2]) > 1 - 1e-9;
  const z = pole ? galacticDirection(0, 0) : [0, 0, 1];
  const along = z[0]! * f[0] + z[1]! * f[1] + z[2]! * f[2];
  const upRaw = z.map((x, i) => x - along * f[i]!);
  const un = Math.hypot(...upRaw);
  const up = upRaw.map(x => x / un);
  const right = [up[1]! * f[2] - up[2]! * f[1], up[2]! * f[0] - up[0]! * f[2], up[0]! * f[1] - up[1]! * f[0]];
  const t = Math.tan(fovDeg * Math.PI / 360) / (H / 2);
  const out = new Float32Array(12 * W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = (x + .5 - W / 2) * t, b = (H / 2 - y - .5) * t;
    const d = [0, 1, 2].map(k => f[k]! + a * right[k]! + b * up[k]!);
    const l = Math.hypot(...d);
    out.set([eye[0]!, eye[1]!, eye[2]!, t0, d[0]! / l, d[1]! / l, d[2]! / l, tMax, t / scale / l, steps, 0, 0], 12 * (y * W + x));
  }
  return out;
}

/** milky-way.spec.ts dustStats, verbatim (median A_V per row, central 20 deg of longitude). */
export function dustStats(tau: ArrayLike<number>, W: number, H: number, FOV: number) {
  const t = Math.tan(FOV * Math.PI / 360) / (H / 2);
  const n = Math.round(Math.tan(10 * Math.PI / 180) / t);
  const lat: number[] = [], profile: number[] = [], core: number[] = [];
  for (let y = 0; y < H; y++) {
    const row: number[] = [];
    for (let x = W / 2 - n; x < W / 2 + n; x++) row.push(1.086 * tau[y * W + x]!);
    row.sort((a, b) => a - b);
    lat.push(Math.atan((H / 2 - y - .5) * t) * 180 / Math.PI);
    profile.push(row[row.length >> 1]!);
    if (Math.abs(lat[y]!) < 5) core.push(...row);
  }
  const peak = Math.max(...profile);
  const above = lat.filter((_, i) => profile[i]! >= .5 * peak);
  const logs = core.map(v => Math.log10(Math.max(v, 1e-3)));
  const mean = logs.reduce((a, b) => a + b, 0) / logs.length;
  core.sort((a, b) => a - b);
  return {
    fwhmDeg: above.length ? Math.max(...above) - Math.min(...above) : 0,
    logAvStd: Math.sqrt(logs.reduce((a, b) => a + (b - mean) ** 2, 0) / logs.length),
    darkFraction: core.filter(v => v > 1).length / core.length,
    medianAv: core[core.length >> 1]!,
  };
}
