import { serialFFT } from './telescope-serial';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import telescope from '../../src/shaders/photometric/telescope.wgsl?raw';
import records from '../../src/shaders/photometric/scene-buffers.wgsl?raw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as psf from '../../src/photometric/observe/psf';
import * as plans from '../../src/photometric/gpu/telescope-plan';
import { telescopeKernels, type Kernel } from '../../src/photometric/observe/psf';
import { TELESCOPE_PRESETS } from '../../src/photometric/observe/telescope';
import { TelescopePass } from '../../src/photometric/gpu/telescope';
import { coarseKernel, smoothDecimation, trimWings, WING_EPSILON } from '../../src/photometric/gpu/telescope-plan';

afterEach(() => new Promise<void>((resolve) => setImmediate(resolve)));

const sum = (a: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]!;
  return s;
};

function gaussian(radius: number, sigma: number): Kernel {
  const n = 2 * radius + 1;
  const flux = new Float64Array(n * n);
  for (let y = -radius; y <= radius; y++)
    for (let x = -radius; x <= radius; x++)
      flux[(y + radius) * n + x + radius] = Math.exp(-(x * x + y * y) / (2 * sigma * sigma));
  const total = sum(flux);
  return { radius, flux: flux.map((v) => v / total) };
}

// Edge-normalised direct convolution: each source divides by the kernel mass
// landing inside the frame, as the telescope does.
function convolve(k: Kernel, scene: Float64Array, w: number, h: number) {
  const r = k.radius, side = 2 * r + 1, out = new Float64Array(w * h);
  for (let sy = 0; sy < h; sy++)
    for (let sx = 0; sx < w; sx++) {
      const v = scene[sy * w + sx]!;
      if (!v) continue;
      let mass = 0;
      for (let y = Math.max(0, sy - r); y <= Math.min(h - 1, sy + r); y++)
        for (let x = Math.max(0, sx - r); x <= Math.min(w - 1, sx + r); x++)
          mass += k.flux[(y - sy + r) * side + x - sx + r]!;
      for (let y = Math.max(0, sy - r); y <= Math.min(h - 1, sy + r); y++)
        for (let x = Math.max(0, sx - r); x <= Math.min(w - 1, sx + r); x++)
          out[y * w + x]! += (v * k.flux[(y - sy + r) * side + x - sx + r]!) / mass;
    }
  return out;
}

// The decimated algorithm on the CPU: cell sums, the coarse kernel on the
// coarse grid, then bilinear interpolation between cell centres per pixel.
function decimated(k: Kernel, scene: Float64Array, w: number, h: number, d: number) {
  const gw = Math.ceil(w / d), gh = Math.ceil(h / d);
  const cells = new Float64Array(gw * gh);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells[Math.floor(y / d) * gw + Math.floor(x / d)]! += scene[y * w + x]!;
  const coarse = convolve(coarseKernel(k, d), cells, gw, gh);
  return upsample(coarse, w, h, d);
}

// Flux per pixel between cell centres, extrapolated linearly at the edges.
// A partial cell at the far edge has its own, nearer centre.
function upsample(coarse: Float64Array, w: number, h: number, d: number) {
  const gw = Math.ceil(w / d), gh = Math.ceil(h / d), out = new Float64Array(w * h);
  const size = (c: number, extent: number) => Math.min(d, extent - c * d);
  const centre = (c: number, extent: number) => c * d + size(c, extent) / 2;
  const axis = (p: number, cells: number, extent: number) => {
    const lo = Math.min(Math.max(0, Math.floor(p / d - 0.5)), Math.max(0, cells - 2)), hi = Math.min(lo + 1, cells - 1);
    const f = hi > lo ? (p - centre(lo, extent)) / (centre(hi, extent) - centre(lo, extent)) : 0;
    return [[lo, 1 - f], [hi, f]] as const;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0;
      for (const [cy, wy] of axis(y + 0.5, gh, h))
        for (const [cx, wx] of axis(x + 0.5, gw, w))
          v += (wx * wy * coarse[cy * gw + cx]!) / (size(cx, w) * size(cy, h));
      out[y * w + x] = Math.max(0, v);
    }
  return out;
}

describe('approximate live telescope plans', () => {
  it('packs edge masses by source cell on a cropped rectangular field', () => {
    const w = 4, h = 7, r = 4;
    const bands = [1, 2, 3].map(sigma => gaussian(r, sigma));
    const table = Float32Array.from(bands.flatMap(k => Array.from(psf.integralImage(k))));
    const packed = plans.edgeMasses(table, r, w, h);
    for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
      bands.forEach((kernel, c) => {
        let expected = 0;
        for (let j=0; j<h; j++) for (let i=0; i<w; i++) {
          if (Math.abs(j-y)<=r) expected += kernel.flux[(j-y+r)*(2*r+1)+i-x+r]!;
        }
        expect(packed[3*(y*w+x)+c]).toBeCloseTo(expected, 6);
      });
    }
  });

  it('keeps the outer ring in a single short-step transfer', () => {
    const k = gaussian(5, 3);
    const blocks = [...psf.kernelBlocks(k, 12, 12, 16, true)];
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.otf[0]).toBeCloseTo(1, 6);
    expect(() => [...psf.kernelBlocks(k, 12, 12, 8, true)]).toThrow(/exceeds/);
  });

  it('moves flux between cells by the overlap of every pixel pair', () => {
    let seed = 91;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    const r = 7, d = 4, side = 2 * r + 1;
    const k = { radius: r, flux: Float64Array.from({ length: side * side }, random) };
    const c = coarseKernel(k, d);
    expect(sum(c.flux)).toBeCloseTo(sum(k.flux), 10);
    const m = 2 * c.radius + 1;
    for (let j = -c.radius; j <= c.radius; j++)
      for (let i = -c.radius; i <= c.radius; i++) {
        let moved = 0;
        for (let uy = 0; uy < d; uy++) for (let ux = 0; ux < d; ux++)
          for (let vy = j * d; vy < j * d + d; vy++) for (let vx = i * d; vx < i * d + d; vx++) {
            const dx = vx - ux, dy = vy - uy;
            if (Math.abs(dx) <= r && Math.abs(dy) <= r) moved += k.flux[(dy + r) * side + dx + r]!;
          }
        expect(c.flux[(j + c.radius) * m + i + c.radius]).toBeCloseTo(moved / (d * d), 12);
      }
  });

  it('partitions the ACS kernel without separately normalising the wings', () => {
    const k = gaussian(40, 13);
    const {core, wing} = plans.splitKernel(k, 24, 4);
    expect(sum(core.flux) + sum(wing.flux)).toBeCloseTo(1, 12);
    expect(core.flux[24*49+24]).toBe(k.flux[40*81+40]);
    expect(core.flux[24*49]).toBe(0);
    expect(wing.flux[10*21+10]).toBe(0);
  });

  it('uses the unsplit edge integral and transfers both live spectra', () => {
    const k = gaussian(300, 28);
    // Keep a thin diffraction feature at the edge of the pupil image.
    k.flux[300*601] = .001;
    k.flux[300*601+600] = .001;
    const stub = vi.spyOn(psf, 'telescopeKernels').mockReturnValue([k,k,k]);
    try {
      const live = plans.buildTransferPlan(TELESCOPE_PRESETS.hst, 640, 480, {}, undefined, true);
      expect(live.wing?.fullRadius).toBe(300);
      expect(live.wing?.radius).toBe(75);
      expect(live.entries[0]!.sums.length).toBe(3*602**2);
      const buffers = plans.transferBuffers(live);
      expect(buffers).toContain(live.wing!.transfer.buffer);
      expect(buffers.reduce((bytes,b) => bytes+b.byteLength,0)).toBe(live.bytes);
      const exact = plans.buildTransferPlan(TELESCOPE_PRESETS.hst, 640, 480, {});
      expect(exact.wing).toBeUndefined();
      expect(exact.r).toBe(300);
    } finally {
      stub.mockRestore();
    }
  });

  it('returns the trimmed far wing to the kernel', () => {
    // A Moffat profile with a long, faint wing.
    const r = 600, side = 2 * r + 1, flux = new Float64Array(side * side);
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) flux[(y + r) * side + x + r] = (1 + (x * x + y * y) / 9) ** -2.5;
    const total = sum(flux);
    const k = { radius: r, flux: flux.map((v) => v / total) };
    const [t] = trimWings([k]);
    expect(t!.radius).toBeLessThan(r);
    expect(sum(t!.flux)).toBeCloseTo(1, 12);
    // Only the wing changes: the core keeps its shape to the renormalisation.
    const centre = (q: Kernel) => q.flux[q.radius * (2 * q.radius + 1) + q.radius]!;
    expect(centre(t!) / centre(k) - 1).toBeLessThanOrEqual(2 * WING_EPSILON + 1e-12);
    expect(centre(t!) / centre(k) - 1).toBeGreaterThan(0);
  });

  it('coarsens only a PSF that cell averaging leaves unchanged', () => {
    expect(smoothDecimation([gaussian(600, 120)])).toBe(2);
    expect(smoothDecimation([gaussian(2200, 480)])).toBe(8);
    expect(smoothDecimation([gaussian(40, 2)])).toBe(1);
    expect(smoothDecimation(telescopeKernels(TELESCOPE_PRESETS.hst))).toBe(1);
  });

  it('reproduces a smooth PSF on the coarse grid within display precision', () => {
    // Sparse sources keep the direct reference affordable.
    const w = 400, h = 300, sigma = 80, r = 360;
    const k = gaussian(r, sigma);
    const d = smoothDecimation([k]);
    expect(d).toBe(2);
    let seed = 5;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    const scene = new Float64Array(w * h);
    for (let y = 140; y < 152; y++) for (let x = 190; x < 202; x++) scene[y * w + x] = 0.2;
    scene[150 * w + 205] = 50;
    const check = (limit: number) => {
      const exact = convolve(k, scene, w, h);
      const approx = decimated(k, scene, w, h, d);
      const peak = exact.reduce((a, v) => Math.max(a, v), 0);
      expect(exact.reduce((a, v, i) => Math.max(a, Math.abs(v - approx[i]!)), 0) / peak).toBeLessThan(limit);
      expect(Math.abs(sum(approx) / sum(exact) - 1)).toBeLessThan(1e-3);
    };
    check(1e-2);
    // Edge normalisation per cell rather than per pixel misplaces up to
    // about D / (2.5 sigma) of an edge source's light near that edge.
    for (let i = 0; i < 60; i++) scene[Math.floor(random() * w * h)] = random();
    scene[3 * w + w - 2] = 20;
    check(1.5e-2);
  });

  it('runs the decimated plan through the shader stages', () => {
    const n = 16, w = 22, h = 13, d = 2, radius = 6;
    let seed = 41;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    const kernels = Array.from({ length: 3 }, () => {
      const flux = Float64Array.from({ length: (2 * radius + 1) ** 2 }, random);
      const total = sum(flux);
      return { radius, flux: flux.map((v) => v / total) };
    });
    const scenes = kernels.map(() => Float64Array.from({ length: w * h }, random));
    // The plan also trims the faintest wing; apply the same trim here.
    const used = trimWings(kernels.map((k) => coarseKernel(k, d)));
    const expected = scenes.map((scene, b) => {
      const gw = Math.ceil(w / d), gh = Math.ceil(h / d);
      const cells = new Float64Array(gw * gh);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells[Math.floor(y / d) * gw + Math.floor(x / d)]! += scene[y * w + x]!;
      return upsample(convolve(used[b]!, cells, gw, gh), w, h, d);
    });
    const stride = Math.ceil(w / 16) * 16;
    const scene = new Float32Array(4 * stride * h);
    scenes.forEach((band, b) => band.forEach((v, i) => { scene[4 * (Math.floor(i / w) * stride + (i % w)) + b] = v; }));
    const code = records + '\n' + serialFFT(telescope, 16);
    const exec = new WgslExec(new WgslParser().parse(code));
    type Group = { resource: { buffer: ArrayBuffer } }[];
    const device = {
      limits: { minUniformBufferOffsetAlignment: 256 },
      createTexture: () => ({}),
      createShaderModule: () => ({}),
      createBindGroupLayout: () => ({}),
      createPipelineLayout: () => ({}),
      createComputePipeline: ({ compute }: { compute: { entryPoint: string } }) => compute.entryPoint,
      createBuffer: ({ size }: { size: number }) => new ArrayBuffer(size),
      queue: {
        writeBuffer: (buffer: ArrayBuffer, offset: number, data: Uint8Array) =>
          new Uint8Array(buffer, offset).set(new Uint8Array(data.buffer)),
      },
      createBindGroup: ({ entries }: { entries: Group }) => entries,
    };
    let bindings: (Uint32Array | Float32Array)[] = [];
    let stage = '';
    const stages: string[] = [];
    const enc = {
      copyTextureToBuffer: (_: unknown, { buffer }: { buffer: ArrayBuffer }) => new Float32Array(buffer).set(scene),
      beginComputePass: () => ({
        setBindGroup: (_: number, group: Group, [offset]: number[]) => {
          bindings = group.map(({ resource: { buffer } }, i) =>
            i === 0 ? new Uint32Array(buffer, offset, 48).slice() : i === 1 ? new Uint32Array(buffer) : new Float32Array(buffer));
        },
        setPipeline: (name: string) => { stage = name; stages.push(name); },
        dispatchWorkgroups: (x: number, y: number, z: number) => {
          exec.dispatchWorkgroups(stage, [stage === 'gather' ? n * (n / 2 + 1) : x, y, z], { 0: bindings });
        },
        end: () => {},
      }),
    };
    vi.stubGlobal('GPUBufferUsage', {}).stubGlobal('GPUTextureUsage', {}).stubGlobal('GPUShaderStage', {});
    try {
      vi.spyOn(psf, 'transformSize').mockReturnValue(n);
      vi.spyOn(psf, 'telescopeKernels').mockReturnValue(kernels);
      const build = plans.buildTransferPlan;
      vi.spyOn(plans, 'buildTransferPlan').mockImplementation((grid, width, height, limits, pupils, approximate) =>
        build(grid, width, height, limits, pupils, approximate ? d : false));
      const pass = new TelescopePass(device as unknown as GPUDevice, w, h);
      pass.prepare(TELESCOPE_PRESETS.hst, undefined, false, true);
      pass.encode(enc as unknown as GPUCommandEncoder);
      expect(stages).toContain('decimate');
      expect(stages.at(-1)).toBe('upsample');
      const out = new Float32Array(pass.result as unknown as ArrayBuffer);
      for (const [band, reference] of expected.entries()) {
        const relative = reference.map((v, i) => Math.abs(out[4 * i + band]! - v) / v);
        expect(Math.max(...relative)).toBeLessThan(1e-4);
      }
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });
});
