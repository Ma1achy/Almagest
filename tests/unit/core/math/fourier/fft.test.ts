import { expect, it } from 'vitest';
import { fft, fft3 } from '../../../../../src/core/math/fourier/fft';
import { Fft } from '../../../../../src/core/math/fourier/mixed-radix';
import { fft1 } from '../../../../../src/names/picture/fft';
import { fft1dStrided } from '../../../../../src/engine/render/camera/telescope/optics/transform';
import { fourier } from '../../../../../src/makers/shared/sound/wave/fourier';
import { Fft2 } from '../../../../../src/makers/land/terrain/landforms/fft';

it('places the delayed impulse on exact quarter turns and respects each inverse convention', () => {
  for (const transform of [fft, fourier]) {
    const n = 1024, re = new Float64Array(n), im = new Float64Array(n);
    re[1] = 1;
    transform(re, im, false);
    expect(re[n / 4]).toBe(0);
    expect(im[n / 4]).toBe(-1);
    transform(re, im, true);
    expect(re[1]).toBe(transform === fft ? n : 1);
  }
  const re = Float64Array.of(0, 1, 0, 0), im = new Float64Array(4);
  fft1(re, im, -1);
  expect([...im]).toEqual([0, -1, 0, 1]);
  fft1(re, im, 1);
  expect(re[1]).toBe(4);
});

it('keeps strided neighbours untouched and the transposed terrain plane in order', () => {
  const re = Float64Array.of(7, 0, 7, 1, 7, 0, 7, 0), im = new Float64Array(8);
  for (const back of [false, true]) fft1dStrided(re, im, 1, 2, 4, back);
  expect([...re]).toEqual([7, 0, 7, 1, 7, 0, 7, 0]);
  const terrain = new Fft2(4), x = new Float32Array(16), y = new Float32Array(16);
  x[1] = 1;
  terrain.run(x, y, false);
  expect(y[4]).toBe(-1);
  terrain.run(x, y, true);
  expect(x[1]).toBe(1);
  fft3(re, im, 2, false);
  fft3(re, im, 2, true);
  expect([...re]).toEqual([56, 0, 56, 8, 56, 0, 56, 0]);
});

it('agrees with the DFT shift theorem at binary, mixed and prime lengths', () => {
  for (const n of [32, 45, 47]) {
    const x = new Float64Array(n), y = new Float64Array(n);
    x[1] = 1;
    Fft.of(n).run(x, y);
    for (let i = 0; i < n; i++) {
      expect(x[i]).toBeCloseTo(Math.cos(2 * Math.PI * i / n), 13);
      expect(y[i]).toBeCloseTo(-Math.sin(2 * Math.PI * i / n), 13);
    }
  }
});
