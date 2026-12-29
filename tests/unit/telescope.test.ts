import { readFileSync } from 'node:fs';
import { serialFFT } from './telescope-serial';
import aces from '../../src/shaders/photometric/sky-and-lensing/aces.wgsl?raw';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import telescopeStages from '../../src/shaders/photometric/telescope.wgsl?raw';
import floatPlanes from '../../src/shaders/photometric/light-planes.wgsl?raw';
import records from '../../src/shaders/photometric/scene-buffers.wgsl?raw';
import detector from '../../src/shaders/photometric/sky-and-lensing/detector.wgsl?raw';
import display from '../../src/shaders/photometric/sky-and-lensing/display.wgsl?raw';

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  fft2dInPlace,
  realTransfer,
  measurePsfFwhmArcsec,
  computeCameraPixelScaleArcsec,
} from '../../src/photometric/camera-optics';
import {
  pixelResponse, scatterCross,
  bandKernel,
  integralImage,
  kernelBlocks,
  telescopeKernels,
  integratePixels,
  type Kernel,
} from '../../src/photometric/observe/psf';
import { TELESCOPE_PRESETS } from '../../src/photometric/observe/telescope';
import { PHYSICAL_CAMERA_PRESETS } from '../../src/photometric/generated/config';
import {
  linearGraph,
  displayGraph,
  createFrameContext,
  type FrameBindings,
} from '../../src/photometric/gpu/frame-graph';
import * as psf from '../../src/photometric/observe/psf';
import { TelescopePass } from '../../src/photometric/gpu/telescope';
import { buildTransferPlan, type KernelMaker } from '../../src/photometric/gpu/telescope-plan';
import type { OpticalGrid } from '../../src/photometric/observe/psf';

// The synchronous FFT cases can occupy a worker for over a minute.
// Let Vitest acknowledge progress between cases, as in splat.test.ts.
afterEach(() => new Promise<void>((resolve) => setImmediate(resolve)));

const telescope = floatPlanes + '\n' + telescopeStages;

const sum = (a: Float64Array) => a.reduce((s, x) => s + x, 0);

// CPU execution of the overlap-save plan using the production, quantised
// transfer functions and edge tables. Compare with independent spatial sums.
function filtered(k: Kernel, scene: Float64Array, w: number, h: number) {
  const out = new Float64Array(scene.length);
  const r = k.radius;
  const sums = Float32Array.from(integralImage(k));
  const prefix = (x: number, y: number) => sums[y * (2 * r + 2) + x]!;
  for (const { cx, cy, n, otf } of kernelBlocks(k, w, h)) {
    for (let top = 0; top < h; top += n / 2)
      for (let left = 0; left < w; left += n / 2) {
        const re = new Float64Array(n * n),
          im = new Float64Array(n * n);
        for (let j = 0; j < n; j++)
          for (let i = 0; i < n; i++) {
            const x = i + left - cx - n / 4,
              y = j + top - cy - n / 4;
            if (x < 0 || y < 0 || x >= w || y >= h) continue;
            const a = Math.max(r - x, 0),
              b = Math.max(r - y, 0),
              c = Math.min(w + r - x, 2 * r + 1),
              d = Math.min(h + r - y, 2 * r + 1);
            re[j * n + i] =
              scene[y * w + x]! / (prefix(c, d) - prefix(a, d) - prefix(c, b) + prefix(a, b));
          }
        fft2dInPlace(re, im, n);
        for (let i = 0; i < n * n; i++) {
          const x = re[i]!,
            y = im[i]!;
          re[i] = x * otf[2 * i]! - y * otf[2 * i + 1]!;
          im[i] = x * otf[2 * i + 1]! + y * otf[2 * i]!;
        }
        fft2dInPlace(re, im, n, true);
        for (let j = 0; j < Math.min(h - top, n / 2); j++)
          for (let i = 0; i < Math.min(w - left, n / 2); i++)
            out[(j + top) * w + left + i]! += Math.max(0, re[(j + n / 4) * n + i + n / 4]!);
      }
  }
  return out;
}

function direct(k: Kernel, scene: Float64Array, w: number, h: number) {
  const out = new Float64Array(w * h);
  const r = k.radius;
  for (let i = 0; i < scene.length; i++) {
    if (!scene[i]) continue;
    const x = i % w,
      y = Math.floor(i / w);
    const weights = scene.map((_, j) => {
      const dx = (j % w) - x,
        dy = Math.floor(j / w) - y;
      return Math.max(Math.abs(dx), Math.abs(dy)) > r
        ? 0
        : k.flux[(dy + r) * (2 * r + 1) + dx + r]!;
    });
    const scale = scene[i]! / sum(weights);
    weights.forEach((v, j) => (out[j]! += v * scale));
  }
  return out;
}

describe('global telescope', () => {
  it('conserves WFC charge across the handbook wavelengths and between filters', () => {
    for (const [um, centre, side, corner] of [
      [0.4, 0.4, 0.11, 0.04],
      [0.55, 0.48, 0.1, 0.03],
      [0.675, 0.56, 0.085, 0.025],
      [0.8, 0.64, 0.07, 0.02],
    ] as const) {
      const response = pixelResponse(PHYSICAL_CAMERA_PRESETS.hst_acs.pixelResponse!, um);
      expect(response.centre).toBeCloseTo(centre, 12);
      expect(response.side).toBeCloseTo(side, 12);
      expect(response.corner).toBeCloseTo(corner, 12);
      expect(response.centre + 4 * (response.side + response.corner)).toBeCloseTo(1, 12);
    }
  });

  it('matches detector_psf_reference.py on shifted fine cells', () => {
    // integrate_detector_pixels(arange(25).reshape(5,5),1.8,(-.3,.4))
    const { flux } = integratePixels(
      Float32Array.from({ length: 25 }, (_, i) => i),
      1 / 1.8,
      0.3 / 1.8,
      -0.4 / 1.8,
    );
    expect(Array.from(flux, (x) => Math.round(x * 100) / 100)).toEqual([
      0, 0.06, 0.6, 1.26, 0.08, 0, 7.04, 14.4, 20.34, 1.22, 0, 29.14, 45, 50.94, 2.92, 0, 30.26, 45,
      48.96, 2.78, 0, 0, 0, 0, 0,
    ]);
  });
  for (const [name, preset] of Object.entries(TELESCOPE_PRESETS)) {
    it(name + ' conserves all three bands, including the edge and fractional points', () => {
      const w = 19,
        h = 13;
      const kernels = telescopeKernels(preset);
      expect(new Set(kernels.map((k) => k.radius)).size).toBe(1);
      if (name === 'hst') {
        // Lone star, log age 9.58, solar metallicity, z = 0.023. Its
        // weighted continuum should stay warm at both pixel phases.
        const sed = [2.07916, 1, 0.51629];
        for (const phase of [0, 0.5]) {
          const [red, green, blue] = kernels.map(({ flux }, i) => {
            const c = flux.length >> 1;
            const response = flux[c]! * (1 - phase) + flux[c + 1]! * phase;
            return sed[i]! * preset.survey.displayWeightsRgb[i]! * response;
          });
          expect(red!).toBeGreaterThan(green!);
          expect(green!).toBeGreaterThan(blue!);
        }
      }
      for (const [band, k] of kernels.entries()) {
        // Test the actual footprint, including corners, not just the allocated extent.
        const edge = k.radius;
        const at = (x: number, y: number) => k.flux[(edge + y) * (2 * edge + 1) + edge + x]!;
        let sameDisc = true;
        for (let y = -edge; y <= edge; y++)
          for (let x = -edge; x <= edge; x++)
            if (at(x, y) > 0 !== x * x + y * y < edge * edge) sameDisc = false;
        expect(sameDisc).toBe(true);
        for (let x = Math.ceil(0.85 * edge); x <= edge; x++)
          expect(at(x, 0)).toBeLessThan(at(x - 1, 0));
        expect(at(edge - 1, 0)).toBeLessThan(at(edge - 5, 0) * 0.06);

        expect(k.flux.every((x) => x >= 0)).toBe(true);
        expect(sum(k.flux)).toBeCloseTo(1, 10);
        for (const phase of [0, 0.23, 0.5, 0.99]) {
          const input = Float64Array.from({ length: w * h }, (_, i) => 0.002 * (1 + (i % 7)));
          input[0] = 7;
          for (let j = 0; j < 2; j++)
            for (let i = 0; i < 2; i++)
              input[(6 + j) * w + 9 + i]! +=
                (100 + band) * (i ? phase : 1 - phase) * (j ? 1 - phase : phase);
          const actual = filtered(k, input, w, h);
          const oracle = direct(k, input, w, h);
          expect(actual.every((x) => x >= 0)).toBe(true);
          expect(Math.abs(sum(actual) / sum(input) - 1)).toBeLessThan(1e-4);
          expect(sum(actual.map((x, i) => Math.abs(x - oracle[i]!))) / sum(input)).toBeLessThan(
            1e-5,
          );
        }
        if (name !== 'sdss') {
          // Average over annuli several diffraction widths apart. Individual
          // Airy maxima and vanes are real, secondary broad rings are not.
          const r = k.radius;
          const unit =
            (0.206264806247 * preset.survey.wavelengthsUm[band]!) /
            (preset.camera.apertureDiameterM * computeCameraPixelScaleArcsec(preset.camera));
          const rings = new Float64Array(6),
            counts = new Uint32Array(6);
          for (let y = -r; y <= r; y++)
            for (let x = -r; x <= r; x++) {
              const j = Math.floor(Math.hypot(x, y) / Math.max(2, unit * 3));
              if (j < 6) {
                rings[j]! += k.flux[(y + r) * (2 * r + 1) + x + r]!;
                counts[j]!++;
              }
            }
          for (let i = 1; i < 6; i++)
            expect(rings[i]! / counts[i]!).toBeLessThan(rings[i - 1]! / counts[i - 1]!);
        }
        if (name === 'sdss') {
          // Atmospheric seeing washes out the Airy rings.
          const r = k.radius;
          const row = k.flux.subarray(r * (2 * r + 1) + r);
          for (let i = 1; i < 40; i++) expect(row[i]!).toBeLessThanOrEqual(row[i - 1]! + 1e-9);
        }
      }
    });
    if (name !== 'sdss')
      it(name + ' follows lambda/D on a finely sampled sky grid', () => {
        const camera = preset.camera;
        const step = computeCameraPixelScaleArcsec(camera) / 4;
        const widths = [1, 1.5].map((lam) => {
          const k = bandKernel(camera, lam, step);
          const n = 2 * k.radius + 2;
          const field = new Float32Array(n * n);
          for (let i = 0; i < n - 1; i++)
            field.set(k.flux.subarray(i * (n - 1), (i + 1) * (n - 1)), (i + 1) * n + 1);
          return measurePsfFwhmArcsec(field, n, step);
        });
        expect(Math.abs(widths[1]! / widths[0]! - 1.5)).toBeLessThan(0.2);
      });
  }
  it('keeps far wings across a tile boundary without circular wrap', () => {
    const k = bandKernel(TELESCOPE_PRESETS.hst.camera, 0.55);
    const input = new Float64Array(271 * 5);
    input[2 * 271 + 128] = 1;
    input[0] = 3;
    const actual = filtered(k, input, 271, 5),
      oracle = direct(k, input, 271, 5);
    expect(sum(actual.map((x, i) => Math.abs(x - oracle[i]!)))).toBeLessThan(1e-5);
  });
  it('shares the telescope between display and optics only', () => {
    const ctx = createFrameContext(
      { body: { scene: null } } as unknown as FrameBindings,
      () => undefined,
      () => undefined,
    );
    expect(linearGraph.plan(ctx)).not.toContain('telescope');
    ctx.telescope = {} as TelescopePass;
    expect(linearGraph.tap('optics').resource).toBe('linearReadback');
    expect(linearGraph.plan(ctx).slice(-3)).toEqual([
      'telescope',
      'compose-linear',
      'linear-readback',
    ]);
    expect(displayGraph.plan(ctx).slice(-2)).toEqual(['telescope', 'compose-display']);
  });
});

it('adding blue on a bright disc cannot reduce displayed survey luminance', () => {
  const pixels = Float32Array.from(Array.from({length:5}, (_, i) => [0.9,0.9,0.9+i,1]).flat());
  toneMap(pixels);
  let last = 0;
  for (let i = 0; i < 5; i++) {
    const y = [0.212639006,0.715168679,0.072192315].reduce((sum, weight, c) =>
      sum + weight * ((pixels[i*4+c]! + 0.055)/1.055)**2.4, 0);
    expect(y).toBeGreaterThanOrEqual(last);
    last = y;
  }
  expect(last).toBeCloseTo(1, 6);
});

it('agrees with a single zero-padded full-frame FFT for a core plus distant spikes', () => {
  // Deliberately exceed the shared-memory FFT's kernel radius. Sources in
  // opposite corners also expose a reversed shift or a circular boundary.
  const w = 290,
    h = 3,
    n = 1024,
    r = 270;
  const k = { radius: r, flux: new Float64Array((2 * r + 1) ** 2) };
  const centre = r * (2 * r + 2);
  k.flux[centre] = 0.8;
  k.flux[centre - 270] = 0.15;
  k.flux[centre + 268] = 0.05;
  const input = Float64Array.from({ length: w * h }, (_, i) => (i % 5 === 0 ? 0.1 : 0));
  input[0] = 2;
  input[w * h - 1] = 3;
  const actual = filtered(k, input, w, h);
  const re = new Float64Array(n * n),
    im = new Float64Array(n * n),
    a = new Float64Array(n * n),
    b = new Float64Array(n * n);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      re[y * n + x] = input[y * w + x]! / (0.8 + (x >= 270 ? 0.15 : 0) + (x + 268 < w ? 0.05 : 0));
  a[0] = 0.8;
  a[n - 270] = 0.15;
  a[268] = 0.05;
  fft2dInPlace(re, im, n);
  fft2dInPlace(a, b, n);
  for (let i = 0; i < n * n; i++) {
    const u = re[i]!,
      v = im[i]!;
    re[i] = u * a[i]! - v * b[i]!;
    im[i] = u * b[i]! + v * a[i]!;
  }
  fft2dInPlace(re, im, n, true);
  expect(
    sum(actual.map((v, i) => Math.abs(v - re[Math.floor(i / w) * n + (i % w)]!))) / sum(input),
  ).toBeLessThan(1e-5);
});

it('transforms an impulse with the shader butterflies and an asymmetric transfer function', () => {
  // The interpreter has no workgroup barriers. Run the independent butterflies
  // serially and specialise its unsupported bit reversal to a three-bit index.
  const code =
    records +
    '\n' +
    serialFFT(telescope, 8);
  const exec = new WgslExec(new WgslParser().parse(code));
  const n = 8;
  const cfg = new Uint32Array([4, 4, 0, 0, 0, 0, n, 0, 0, 1, 0, 4, 0, 1, 4, 1, 1, 1, 2, 1, 0, 0]);
  const scene = new Float32Array(64);
  scene[20] = 1;
  const out = new Float32Array(64);
  const area = (n / 2 + 1) * n * 2;
  const transfer = new Float32Array(3 * area);
  for (let x = 0; x <= n / 2; x++) {
    for (let y = 0; y < n; y++) {
      const phase = (-2 * Math.PI * (x + y)) / n;
      const re = 0.7 + 0.3 * Math.cos(phase);
      const im = 0.3 * Math.sin(phase);
      for (let c = 0; c < 3; c++) {
        const idx = c * area + 2 * (x * n + y);
        transfer[idx] = re;
        transfer[idx + 1] = im;
      }
    }
  }
  const roots = Float32Array.from({ length: n }, (_, i) =>
    (i % 2 ? Math.sin : Math.cos)((-2 * Math.PI * Math.floor(i / 2)) / n),
  );
  const bindings = [
    cfg,
    new Uint32Array(scene.buffer),
    out,
    new Float32Array(3 * area),
    transfer,
    Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1),
    roots,
    new Float32Array(8),
    new Float32Array(64),
  ];
  exec.dispatchWorkgroups('separate', 1, { 0: bindings });
  exec.dispatchWorkgroups('rows3', [n, 1, 1], { 0: bindings });
  exec.dispatchWorkgroups('columns', [n / 2 + 1, 1, 3], { 0: bindings });
  exec.dispatchWorkgroups('finish3', [4, 1, 1], { 0: bindings });
  expect(out[20]).toBeCloseTo(0.7, 6);
  expect(out[40]).toBeCloseTo(0.3, 6);
  expect(out.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 6);

  // Add a continuum with an identity transfer. The complete scene still
  // contains the line, which must retain its own displaced wing exactly once.
  cfg[9] = 0;
  cfg[12] = 1;
  scene[20] = 3;
  exec.dispatchWorkgroups('separate', 1, { 0: bindings });
  expect(scene[20]).toBeCloseTo(2, 6);
  for (let i = 0; i < transfer.length; i += 2) {
    transfer[i] = 1;
    transfer[i + 1] = 0;
  }
  exec.dispatchWorkgroups('rows3', [n, 1, 1], { 0: bindings });
  exec.dispatchWorkgroups('columns', [n / 2 + 1, 1, 3], { 0: bindings });
  exec.dispatchWorkgroups('finish3', [4, 1, 1], { 0: bindings });
  expect(out[20]).toBeCloseTo(2.7, 6);
  expect(out[40]).toBeCloseTo(0.3, 6);
  expect(out.reduce((a, b) => a + b, 0)).toBeCloseTo(3, 6);
});

// The texture-backed ACES branch runs on real WebGPU in tools/check-aces.mjs.
function toneMap(pixels: Float32Array) {
  const code = `
    @group(0) @binding(0) var<storage,read_write> samples:array<vec4<f32>>;
    ${aces.slice(aces.indexOf('fn srgb_encode'),aces.indexOf('fn aces_toe'))}
    ${display.slice(display.indexOf('fn display_primaries'),display.indexOf('fn display_tonemap'))}
    @compute @workgroup_size(1)
    fn main(@builtin(global_invocation_id) id:vec3<u32>){
      samples[id.x]=vec4f(survey_output(samples[id.x].xyz,9.2,false),1);
    }`;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', pixels.length / 4, {
    0: [pixels],
  });
}

it('applies one photometric asinh stretch and piecewise sRGB to survey stars', () => {
  const stars = [[0.085,0.063,0.036,1],[0.03,0.052,0.09,1],[0.0001,0.05,0.05,1]];
  const pixels = Float32Array.from(stars.flat());
  toneMap(pixels);
  stars.forEach((star,i) => {
    const y = 0.212639006*star[0]! + 0.715168679*star[1]! + 0.072192315*star[2]!;
    for (let c=0;c<3;c++) {
      const x = star[c]!*Math.asinh(9.2*y)/(Math.asinh(9.2)*y);
      expect(pixels[i*4+c]).toBeCloseTo(x<=0.0031308 ? 12.92*x : 1.055*x**(1/2.4)-0.055,5);
    }
  });
});

it('bleeds a saturated optical image only along the enabled CCD column', () => {
  const code = `
    struct Exposure { screen_cfg:vec4<f32>, display_weights:vec4<f32> }
    struct Camera { opt0:vec4<f32>, opt3:vec4<f32> }
    struct Sky { sky_fx_cfg:vec4<f32> }
    var<private> obs:Exposure;
    var<private> u_cam_opt:Camera;
    var<private> u_sky:Sky;
    @group(0) @binding(0) var<storage,read> telescope_flux:array<vec4<f32>>;
    fn telescope_pixel(i:u32) -> vec4f { return telescope_flux[i]; }
    @group(0) @binding(1) var<storage,read_write> pixels:array<vec4<f32>>;
    ${detector.slice(detector.indexOf('fn optical_at'), detector.indexOf('fn expose'))}
    @compute @workgroup_size(1)
    fn main(@builtin(global_invocation_id) id:vec3<u32>){
      obs.screen_cfg=vec4<f32>(2,16,0,0);
      obs.display_weights=vec4<f32>(1);
      u_cam_opt.opt0.y=1.0;
      u_cam_opt.opt3.z=select(1.0,0.0,id.x==2u);
      u_sky.sky_fx_cfg.w=select(0.72,0.0,id.x==3u);
      pixels[id.x]=vec4<f32>(column_spill(vec2<i32>(i32(min(id.x,1u))-1,-7),1.0,1.0,vec3<f32>(1),vec3<f32>(0),vec3<f32>(20.0)),1);
    }`;
  const flux = new Float32Array(180);
  const pixels = new Float32Array(16);
  const exec = new WgslExec(new WgslParser().parse(code));
  for (const level of [5, 600]) {
    flux[4 * 15] = level;
    exec.dispatchWorkgroups('main', 4, { 0: [flux, pixels] });
    expect(pixels[4]! > 0).toBe(level === 600);
    for (const i of [0, 8, 12]) expect(pixels[i]).toBe(0);
  }
});

// Execute the actual narrow multi-layer dispatch plan, including uniform offsets,
// separation, and workgroup butterflies.
it('matches the original FFT on random RGB scenes at radius 1', () => {
  const radius = 1;
  const n = 16,
    w = 15,
    h = 5;
  let seed = 237;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  }
  const kernels = Array.from({ length: 3 }, () => {
    const flux = Float64Array.from({ length: (2 * radius + 1) ** 2 }, random);
    const total = sum(flux);
    return { radius, flux: flux.map((v) => v / total) };
  });
  const scenes = kernels.map(() => Float64Array.from({ length: w * h }, random));
  const expected = kernels.map((kernel, b) => filtered(kernel, scenes[b]!, w, h));
  const scene = new Float32Array(4 * n * h);
  scenes.forEach((band, b) =>
    band.forEach((v, i) => {
      scene[4 * (Math.floor(i / w) * n + (i % w)) + b] = v;
    }),
  );
  const code =
    records +
    '\n' +
    serialFFT(telescope, 16);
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
  const enc = {
    clearBuffer: vi.fn(),
    copyTextureToBuffer: (_: unknown, { buffer }: { buffer: ArrayBuffer }) =>
      new Float32Array(buffer).set(scene),
    beginComputePass: () => ({
      setBindGroup: (_: number, group: Group, [offset]: number[]) => {
        bindings = group.map(({ resource: { buffer } }, i) =>
          i === 0
            ? new Uint32Array(buffer, offset, 48).slice()
            : i === 1
              ? new Uint32Array(buffer)
              : new Float32Array(buffer),
        );
      },
      setPipeline: (name: string) => {
        stage = name;
      },
      dispatchWorkgroups: (x: number, y: number, z: number) => {
        exec.dispatchWorkgroups(stage, [x, y, z], {
          0: bindings,
        });
      },
      end: () => {},
    }),
  };
  vi.stubGlobal('GPUBufferUsage', {})
    .stubGlobal('GPUTextureUsage', {})
    .stubGlobal('GPUShaderStage', {});
  try {
    vi.spyOn(psf, 'transformSize').mockReturnValue(n);
    const build = vi.spyOn(psf, 'telescopeKernels').mockReturnValue([...kernels, ...kernels]);
    const pass = new TelescopePass(device as unknown as GPUDevice, w, h);
    const grid = {
      ...TELESCOPE_PRESETS.hst,
      supplements: [{ wavelengths: [1, 1, 0], narrow: false }],
    };
    pass.prepare(grid);
    pass.prepare(grid);
    expect(build).toHaveBeenCalledTimes(1);
    // The same PSF on both layers must reconstruct the original scene.
    // Leave blue empty to check initialisation after a skipped survey channel.
    const raster = Float32Array.from({ length: 4 * w * h }, (_, i) => {
      const p = Math.floor(i / 4);
      return i % 4 < 2 ? scene[4 * (Math.floor(p / w) * n + (p % w)) + (i % 4)]! * 0.25 : 0;
    });
    pass.encode(
      enc as unknown as GPUCommandEncoder,
      undefined,
      0,
      raster.buffer as unknown as GPUBuffer,
    );
    pass.encode(enc as unknown as GPUCommandEncoder);
    const out = new Float32Array(pass.result as unknown as ArrayBuffer);
    for (const [band, reference] of expected.entries()) {
      const relative = reference.map((v, i) => Math.abs(out[4 * i + band]! - v) / v);
      expect(Math.max(...relative)).toBeLessThan(1e-4);
    }
    // Compare both spectra through the production stretch at fixed exposure.
    // This isolates FFT differences from detector noise and auto-exposure.
    const pixels = new Float32Array(out.length * 2);
    pixels.set(out);
    expected.forEach((plane, b) =>
      plane.forEach((v, i) => {
        pixels[out.length + 4 * i + b] = v;
      }),
    );
    toneMap(pixels);
    const delta = pixels.slice(0, out.length).map((v, i) => Math.abs(v - pixels[out.length + i]!));
    expect(Math.max(...delta)).toBeLessThanOrEqual(1 / 255);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

it('routes wide PSFs onto the anti-aliased pyramid tier by default with exact mass conservation', () => {
  const plan = buildTransferPlan(TELESCOPE_PRESETS.jwst, 512, 512, {});
  expect(plan.pyramid).toBeDefined();
  expect(plan.pyramid!.levels).toBe(4);
  for (let c = 0; c < 3; c++) {
    expect(plan.pyramid!.interiorMassAA[c]).toBeCloseTo(1, 5);
    const dc =
      plan.pyramid!.otfs64[0]![c * 33 * 64 * 2]! +
      plan.pyramid!.otfs64[1]![c * 33 * 64 * 2]! +
      plan.pyramid!.otfs64[2]![c * 33 * 64 * 2]! +
      (plan.pyramid!.stockhamOtf?.[c * 257 * 512 * 2] ?? 0);
    expect(dc).toBeCloseTo(1, 5);
  }
  const narrowPlan = buildTransferPlan(TELESCOPE_PRESETS.hst, 512, 512, {}, undefined, true);
  expect(narrowPlan.pyramid).toBeUndefined();
});

it.each([256, 512, 1024])('packs exactly the reference f32 transfer at size %i', (n) => {
  let seed = 715;
  const re = Float64Array.from({ length: n * n }, (_, i) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return i < (n * n) / 2 ? seed / 2 ** 32 : 0;
  });
  const packed = realTransfer(re.slice(), n);
  const im = new Float64Array(n * n);
  fft2dInPlace(re, im, n);
  let mismatches = 0;
  for (let x = 0; x <= n / 2; x++)
    for (let y = 0; y < n; y++) {
      const i = 2 * (x * n + y);
      if (
        packed[i] !== Math.fround(re[y * n + x]!) ||
        packed[i + 1] !== Math.fround(im[y * n + x]!)
      )
        mismatches++;
    }
  expect(mismatches).toBe(0);
});

it('merges points once into the primary scene before pinhole readout', () => {
  const device = {
    limits: { minUniformBufferOffsetAlignment: 256, maxComputeWorkgroupsPerDimension: 65535 },
    createTexture: vi.fn(),
    createShaderModule: vi.fn(),
    createBindGroupLayout: vi.fn(),
    createPipelineLayout: vi.fn(),
    createComputePipeline: ({ compute }: { compute: { entryPoint: string } }) => compute.entryPoint,
    createBuffer: ({ size }: GPUBufferDescriptor) => ({ size, destroy: vi.fn() }),
    createBindGroup: () => ({}),
    queue: { writeBuffer: vi.fn() },
  } as unknown as GPUDevice;
  const calls: string[] = [];
  let stage = '';
  const encoder = {
    copyTextureToBuffer: vi.fn(),
    beginComputePass: () => ({
      setPipeline: (name: string) => { stage = name; },
      setBindGroup: vi.fn(),
      dispatchWorkgroups: () => calls.push(stage),
      end: vi.fn(),
    }),
  } as unknown as GPUCommandEncoder;
  vi.stubGlobal('GPUBufferUsage', {})
    .stubGlobal('GPUTextureUsage', {})
    .stubGlobal('GPUShaderStage', {});
  try {
    const { camera, survey } = TELESCOPE_PRESETS.hst;
    const grid = { camera: { ...camera, presetId: 'ideal_space' as const, virtualCamera: true, apertureDiameterM: 24 }, survey };
    const points = {
      records: { size: 32 } as GPUBuffer,
      count: 1,
      bandIds: survey.bandIds,
      pixelScaleArcsec: computeCameraPixelScaleArcsec(grid.camera),
    };
    const pass = new TelescopePass(device, 3, 2);
    pass.prepare(grid, points);
    pass.encode(encoder);
    expect(calls).toEqual(['deposit', 'mergeDeposits', 'pinhole']);
    calls.length = 0;
    pass.prepare({ ...grid, supplements: [{ wavelengths: [1, 1, 1], narrow: false }] }, points);
    pass.encode(encoder, undefined, 0, {} as GPUBuffer);
    pass.encode(encoder);
    expect(calls).toEqual(['isolateRaster', 'pinhole', 'separate', 'deposit', 'mergeDeposits', 'pinhole']);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('reuses only the angular pupil across fly zoom and preserves the sampled kernel exactly', () => {
  const { camera } = TELESCOPE_PRESETS.hst;
  const cache = new Map<string, Float32Array>();
  const at = (scale: number, cam = camera) => bandKernel(cam, .55, scale, 32, .55, false, .55, cache);
  at(.05);
  const first = [...cache.values()][0];
  const zoom = at(.067);
  expect(cache.size).toBe(1);
  expect([...cache.values()][0]).toBe(first);
  expect(zoom).toEqual(bandKernel(camera, .55, .067, 32));
  at(.067, { ...camera, apertureDiameterM: camera.apertureDiameterM * .9 });
  expect(cache.size).toBe(2);
});

it('spreads stellar fluctuations through the ideal PSF before readout', () => {
  const camera = {...TELESCOPE_PRESETS.hst.camera, presetId:'ideal_space' as const, virtualCamera:true, apertureDiameterM:1.609};
  const k = bandKernel(camera, .78, 1);
  expect(k.flux[4]).toBeGreaterThan(.97);
  expect(k.flux[1]).toBeGreaterThan(.004);
  const cfg = new Uint32Array(48);
  cfg.set([8,8]);
  cfg[11] = 8;
  new Float32Array(cfg.buffer).set([k.flux[1]!, k.flux[0]!],14);
  const scene = new Float32Array(256);
  const out = new Float32Array(256);
  // A unit fluctuation atop a flat stellar sheet.
  for (let i=0; i<64; i++) scene[4*i] = 1;
  scene[4*27] = 2;
  const exec = new WgslExec(new WgslParser().parse(records + '\n' + telescope));
  exec.dispatchWorkgroups('pinhole', [1,1,1], {0:[cfg, scene, out]});
  for (let y=0; y<3; y++) for (let x=0; x<3; x++) {
    expect(out[4*(18+8*y+x)]).toBeCloseTo(1+k.flux[3*y+x]!, 6);
  }
  expect(out.reduce((sum,v)=>sum+v,0)).toBeCloseTo(65,5);
});

// One overflowing, NaN or negative point once painted a saturated magenta
// impulse; a wide PSF then spread it over a whole 512 px transform tile.
it('keeps exact flux for stars past magnitude -1.6 and drops non-finite points', () => {
  // The interpreter mis-steps the bilinear loop in deposit, so drive the
  // accumulator itself: one point per pixel, all three bands.
  const probe = `
    @compute @workgroup_size(1)
    fn probe(@builtin(global_invocation_id) id: vec3<u32>) {
      let star = points[id.x];
      for (var b=0u; b<3u; b++) { addFlux(DEPOSIT_WORDS*id.x, b, star.fluxNmgy[b]); }
    }`;
  const exec = new WgslExec(new WgslParser().parse(records + '\n' + telescope + probe));
  const side = 4;
  const cfg = new Uint32Array(24);
  cfg.set([side, side], 0);
  cfg[11] = side; // scene stride
  const stars = [
    [3.7e12, 6.1e9, 2.5],
    [NaN, Infinity, 1],
    [-5, 0, 4],
  ];
  // PointSource: vec2 position at 0, vec3 flux at 16 bytes, 32-byte stride.
  const points = new Float32Array(8 * stars.length);
  stars.forEach((f, k) => points.set(f, 8 * k + 4));
  const scene = new Float32Array(4 * side * side);
  const deposits = new Uint32Array(9 * side * side);
  const bindings = { 0: cfg, 1: scene, 7: points, 9: deposits };
  // Twice, so the words carry across invocations as they do between stars.
  exec.dispatchWorkgroups('probe', stars.length, { 0: bindings });
  exec.dispatchWorkgroups('probe', stars.length, { 0: bindings });
  exec.dispatchWorkgroups('mergeDeposits', [1, 1, 1], { 0: bindings });
  const at = (k: number, b: number) => scene[4 * k + b]!;
  for (let b = 0; b < 3; b++) expect(at(0, b) / (2 * Math.fround(stars[0]![b]!))).toBeCloseTo(1, 6);
  // Only the finite, positive band of each bad point survives.
  expect([at(1, 0), at(1, 1), at(1, 2)]).toEqual([0, 0, 2]);
  expect([at(2, 0), at(2, 1), at(2, 2)]).toEqual([0, 0, 8]);
  expect(scene.every(Number.isFinite)).toBe(true);
  expect(deposits.every((w) => w === 0)).toBe(true);
});

it('resolves MIRI IPC axes, cruciform break and radial scatter without wrapping', () => {
  const ipc = pixelResponse(PHYSICAL_CAMERA_PRESETS.jwst_miri.pixelResponse!, 5.6);
  expect(ipc.centre).toBeCloseTo(.834,12);
  expect(ipc.side).toBe(.033);
  expect(ipc.vertical).toBe(.024);
  const stamp = new Float64Array(41**2), amplitude = .004455;
  stamp[20*41] = 1;
  scatterCross(stamp,41,amplitude);
  expect(stamp[20*41+11]).toBeCloseTo(amplitude*.5*Math.exp(-11/25),12);
  expect(stamp[20*41+12]).toBeCloseTo(amplitude*Math.exp(-12/25),12);
  expect(stamp[32*41+5]).toBeCloseTo(amplitude*.005*Math.exp(-13/24),12);
  expect(stamp[20*41+40]).toBeCloseTo(0,12);
});

it('exchanges equal and opposite charge across a DECam N1 boundary',()=>{
  const code=`
    ${detector.slice(detector.indexOf('fn boundary_transfer'),detector.indexOf('fn displaced_flux'))}
    @group(0) @binding(0) var<storage,read_write> cells:array<vec4<f32>>;
    @compute @workgroup_size(1) fn main(){
      let origin=vec3f(50000,50000,25000);
      let other=vec3f(0,50000,0);
      cells[0]=vec4<f32>(boundary_transfer(origin,other,1.4e-7),0);
      cells[1]=vec4<f32>(boundary_transfer(other,origin,1.4e-7),0);
      cells[2]=vec4<f32>(boundary_transfer(origin,other,1.0e-7),0);
    }`;
  const cells=new Float32Array(12);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main',1,{0:[cells]});
  expect(cells[0]).toBeCloseTo(-175,3);
  expect(cells[1]).toBe(0);
  expect(cells[2]).toBeCloseTo(-43.75,3);
  expect(cells[4]).toBe(-cells[0]!);
  expect(cells[8]).toBeCloseTo(-125,3);
});

it('builds and transfers narrow and wide plans in the worker module', async () => {
  const replies: { key: string; plan: ReturnType<typeof buildTransferPlan> }[] = [];
  const scope: { onmessage?: (event: { data: unknown }) => void; postMessage: (data: never, transfer: ArrayBuffer[]) => void } = {
    postMessage: (data, transfer) => { replies.push(structuredClone(data, { transfer })); },
  };
  vi.stubGlobal('self', scope);
  try {
    await import('../../src/photometric/gpu/telescope-worker');
    const grids = [
      { ...TELESCOPE_PRESETS.hst, pixelScaleArcsec: .5 },
      { ...TELESCOPE_PRESETS.jwst, pixelScaleArcsec: .03 },
    ];
    grids.forEach((grid, i) => scope.onmessage!({ data: { key: String(i), grid, width: 272, height: 32, limits: {}, approximate: true } }));
    expect(replies.map(r => r.key)).toEqual(['0', '1']);
    grids.forEach((grid, i) => expect(replies[i]!.plan).toEqual(buildTransferPlan(grid, 272, 32, {}, undefined, true)));
    expect(replies.map(r => Boolean(r.plan.pyramid))).toEqual([false, true]);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('never binds a writable buffer twice in one dispatch', () => {
  const groups: { layout: unknown; buffers: unknown[] }[] = [];
  const device = {
    limits: { minUniformBufferOffsetAlignment: 256, maxComputeWorkgroupsPerDimension: 65535 },
    createTexture: vi.fn(),
    createShaderModule: vi.fn(),
    createBindGroupLayout: (d: GPUBindGroupLayoutDescriptor) => d,
    createPipelineLayout: vi.fn(),
    createComputePipeline: ({ compute }: { compute: { entryPoint: string } }) => compute.entryPoint,
    createBuffer: ({ size }: GPUBufferDescriptor) => ({ size, destroy: vi.fn() }),
    createBindGroup: ({ layout, entries }: GPUBindGroupDescriptor) => {
      groups.push({ layout, buffers: [...entries].map(e => (e.resource as GPUBufferBinding).buffer) });
      return {};
    },
    queue: { writeBuffer: vi.fn() },
  } as unknown as GPUDevice;
  vi.stubGlobal('GPUBufferUsage', {}).stubGlobal('GPUTextureUsage', {}).stubGlobal('GPUShaderStage', {});
  try {
    const jwst = { ...TELESCOPE_PRESETS.jwst, pixelScaleArcsec: .03 };
    const layered = { ...jwst, supplements: [{ wavelengths: jwst.survey.wavelengthsUm, narrow: false }] };
    const hst = { ...TELESCOPE_PRESETS.hst, pixelScaleArcsec: .5 };
    for (const grid of [jwst, layered, hst, { ...hst, supplements: layered.supplements }]) {
      groups.length = 0;
      const pass = new TelescopePass(device, 272, 32);
      pass.prepare(grid, undefined, false, true);
      // A raster drawn straight into the pass replaces one read-only binding.
      const raster = (pass as unknown as { rasterBindings?: unknown[] }).rasterBindings;
      const all = groups.map(g => g.buffers).filter(b => b.length === 9);
      if (raster) all.push(raster);
      expect(all.length).toBeGreaterThan(0);
      expect(Boolean((pass as unknown as { activePyramid?: object }).activePyramid)).toBe(grid.camera === jwst.camera);
      for (const b of all) for (const w of [1, 2, 3, 8])
        expect(b.filter(other => other === b[w])).toHaveLength(1);
    }
  } finally {
    vi.unstubAllGlobals();
  }
});

it('draws with the previous plan while a worker builds the next scale', () => {
  const device = {
    limits: { minUniformBufferOffsetAlignment: 256, maxComputeWorkgroupsPerDimension: 65535 },
    createTexture: vi.fn(),
    createShaderModule: vi.fn(),
    createBindGroupLayout: vi.fn(),
    createPipelineLayout: vi.fn(),
    createComputePipeline: ({ compute }: { compute: { entryPoint: string } }) => compute.entryPoint,
    createBuffer: ({ size }: GPUBufferDescriptor) => ({ size, destroy: vi.fn() }),
    createBindGroup: () => ({}),
    queue: { writeBuffer: vi.fn() },
  } as unknown as GPUDevice;
  type Message = { key: string; grid: OpticalGrid; width: number; height: number; limits: object; first?: boolean };
  const posts: Message[] = [];
  let worker: { onmessage: (event: { data: unknown }) => void } | undefined;
  vi.stubGlobal('GPUBufferUsage', {})
    .stubGlobal('GPUTextureUsage', {})
    .stubGlobal('GPUShaderStage', {})
    .stubGlobal('Worker', class {
      onmessage = (_: { data: unknown }) => {};
      constructor() { worker = this; }
      postMessage(message: Message) { posts.push(message); }
      terminate() {}
    });
  try {
    const build = vi.spyOn(psf, 'telescopeKernels');
    const at = (pixelScaleArcsec: number) => ({ ...TELESCOPE_PRESETS.hst, pixelScaleArcsec });
    const pass = new TelescopePass(device, 16, 16);
    const ready = vi.fn();
    pass.onPlan = ready;
    // Real optics are slow. The first frame draws Gaussians of the right width.
    pass.prepare(at(.5), undefined, false, true);
    expect(build).not.toHaveBeenCalled();
    expect(pass.pending).toBe(true);
    const first = posts.shift()!;
    // Steps come before the whole. Each is put in once, a frame each, though the whole is there by then.
    expect(first.first).toBe(true);
    const reach24: KernelMaker = (g, reach) => psf.telescopeKernels(g, Math.min(24, reach)), step = () => worker!.onmessage({ data: { key: first.key, first: true, plan: buildTransferPlan(first.grid, first.width, first.height, first.limits, undefined, true, reach24) } });
    step();
    expect(ready).toHaveBeenCalledTimes(1);
    build.mockClear();
    const jobs = () => (pass as unknown as { jobs: unknown[] }).jobs, gaussians = jobs();
    pass.prepare(at(.5), undefined, false, true);
    const middle = jobs();
    expect(middle).not.toBe(gaussians);
    pass.prepare(at(.5), undefined, false, true);
    expect(jobs()).toBe(middle);
    expect(pass.pending).toBe(true);
    expect(posts).toHaveLength(0);
    expect(build).not.toHaveBeenCalled();
    step();
    ready.mockClear();
    worker!.onmessage({ data: { key: first.key, plan: buildTransferPlan(first.grid, first.width, first.height, first.limits) } });
    expect(ready).toHaveBeenCalledTimes(1);
    pass.prepare(at(.5), undefined, false, true);
    expect(jobs()).not.toBe(middle);
    expect(pass.pending).toBe(true);
    pass.prepare(at(.5), undefined, false, true);
    expect(pass.pending).toBe(false);
    ready.mockClear();
    build.mockClear();
    pass.prepare(at(.55), undefined, false, true);
    expect(build).not.toHaveBeenCalled();
    expect(pass.pending).toBe(true);
    expect(posts.map(m => m.grid.pixelScaleArcsec)).toEqual([2 ** (Math.round(Math.log2(.55) * 64) / 64)]);
    const reply = ({ key, grid, width, height, limits }: Message) =>
      worker!.onmessage({ data: { key, plan: buildTransferPlan(grid, width, height, limits) } });
    reply(posts[0]!);
    expect(ready).toHaveBeenCalledTimes(1);
    // The zoom continues outwards, so the next step is built ahead.
    expect(posts[1]!.grid.pixelScaleArcsec).toBeCloseTo(posts[0]!.grid.pixelScaleArcsec! * 2 ** (1 / 64), 12);
    build.mockClear();
    pass.prepare(at(.55), undefined, false, true);
    expect(build).not.toHaveBeenCalled();
    expect(pass.pending).toBe(false);
    // Reversing to the installed plan cancels the outstanding request.
    pass.prepare(at(.57), undefined, false, true);
    expect(pass.pending).toBe(true);
    pass.prepare(at(.55), undefined, false, true);
    expect(pass.pending).toBe(false);
    reply(posts[1]!);
    expect(ready).toHaveBeenCalledTimes(1);
    expect(posts).toHaveLength(2);
    build.mockClear();
    // Readbacks never defer or quantise.
    pass.prepare(at(.55));
    expect(build).toHaveBeenCalledTimes(1);
    expect(pass.pending).toBe(false);
    // A jump beyond a quarter octave is never drawn with the old plan.
    pass.prepare(at(1.2), undefined, false, true);
    expect(build).toHaveBeenCalledTimes(1);
    expect(pass.pending).toBe(true);
    expect(JSON.stringify(posts.at(-1)!.grid.pixelScaleArcsec)).toBe(JSON.stringify(2 ** (Math.round(Math.log2(1.2) * 64) / 64)));
  } finally {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});

it.each([256, 512])('matches the radix-eight column butterfly to a direct DFT at N=%i', n => {
  // Last forward stage and first inverse stage share the same eight bins.
  const k = n/8 - 1;
  const roots = new Float32Array(n);
  for (let i=0; i<n/2; i++) {
    const angle = -2*Math.PI*i/n;
    roots.set([Math.cos(angle), Math.sin(angle)], 2*i);
  }
  const input = Float32Array.from({length: 16}, (_, i) => Math.sin(1.7*i));
  const result = new Float32Array(32);
  const shader = `
    const N = ${n}u;
    @group(0) @binding(0) var<storage,read> roots: array<vec2f>;
    @group(0) @binding(1) var<storage,read> signal: array<vec2f>;
    @group(0) @binding(2) var<storage,read_write> result: array<vec2f>;
    ${telescope.slice(telescope.indexOf('fn product('), telescope.indexOf('fn fft('))}
    ${telescope.slice(telescope.indexOf('alias Quad'), telescope.indexOf('fn beginColumn'))}
    @compute @workgroup_size(1) fn main(){
      var v: Octet;
      for (var i=0u; i<8u; i++) { v[i] = signal[i]; }
      let a = eight(v,${k}u,false);
      let b = eight(a,0u,true);
      for (var i=0u; i<8u; i++) { result[i] = a[i]; result[8u+i] = b[i]; }
    }`;
  new WgslExec(new WgslParser().parse(shader)).dispatchWorkgroups('main', 1, {0:[roots,input,result]});
  for (let j=0; j<8; j++) {
    let re=0, im=0;
    for (let i=0; i<8; i++) {
      const angle = -2*Math.PI*i*(k/n+j/8);
      const x=input[2*i]!, y=input[2*i+1]!;
      re += x*Math.cos(angle)-y*Math.sin(angle);
      im += x*Math.sin(angle)+y*Math.cos(angle);
    }
    expect(result[2*j]).toBeCloseTo(re, 5);
    expect(result[2*j+1]).toBeCloseTo(im, 5);
    const angle = -2*Math.PI*j*k/n;
    const x=input[2*j]!, y=input[2*j+1]!;
    expect(result[16+2*j]).toBeCloseTo(8*(x*Math.cos(angle)-y*Math.sin(angle)), 5);
    expect(result[17+2*j]).toBeCloseTo(8*(x*Math.sin(angle)+y*Math.cos(angle)), 5);
  }
});

it('lays a star at its true place, as wide and as round at every place within a pixel', () => {
  // The shares of `deposit` (telescope.wgsl), read from its own text.
  const text = readFileSync('src/shaders/photometric/telescope.wgsl', 'utf8'), row = /let shares = array<vec2f,4>\((.*)\);/.exec(text)![1]!, share = new Function('f', `const g = 1 - f; return [${row}]`) as (f: number) => number[];
  for (let k = 0; k <= 20; k++) {
    const f = k / 20, w = share(f), sum = w.reduce((a, b) => a + b, 0), mean = w.reduce((a, b, i) => a + b * (i - 1), 0), wide = w.reduce((a, b, i) => a + b * (i - 1 - mean) ** 2, 0);
    expect(sum).toBeCloseTo(1, 12); expect(mean).toBeCloseTo(f, 12); expect(wide).toBeCloseTo(1 / 3, 12); expect(Math.min(...w)).toBeGreaterThanOrEqual(0);
  }
});
