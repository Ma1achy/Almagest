import { it, expect } from 'vitest';
import { filtered, sum, telescope } from './image';
import { fft2dInPlace, realTransfer } from '../../../../../../../src/engine/render/camera/optics';
import { serialFFT } from '../serial';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';

it('agrees with a single zero-padded full-frame FFT for a core plus distant spikes', () => {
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
  const code = serialFFT(telescope, 8);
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
