import { expect, it } from 'vitest';
import { decodePq, decodeSrgb, encodePq, encodeSrgb } from '../../src/photometric/gpu/display';

it('round trips SDR and PQ across both transfer functions including the knees', () => {
  let srgb = 0, pq = 0;
  for (const x of [0.0031308, 0.04045, ...Array.from({length: 65536}, (_, i) => i / 65535)]) {
    srgb = Math.max(srgb, Math.abs(x-decodeSrgb(encodeSrgb(x))), Math.abs(x-encodeSrgb(decodeSrgb(x))));
    pq = Math.max(pq, Math.abs(x-decodePq(encodePq(10000*x))/10000), Math.abs(x-encodePq(decodePq(x))));
  }
  console.log('G7.4 maximum normalised error', {srgb, pq});
  expect(srgb).toBeLessThan(1e-5);
  expect(pq).toBeLessThan(1e-5);
  expect(encodePq(100)).toBeCloseTo(0.50807842, 7);
  expect(encodeSrgb(0.18)).toBeCloseTo(0.46135613, 7);
});
