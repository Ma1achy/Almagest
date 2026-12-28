import { expect, it } from 'vitest';
import { PopulationWeights, populationWeights } from '../../../../../../../src/makers/cosmos/galaxy/scene/stellar/partition';
import { RADIATIVE_SPLAT_3D_FLOATS as stride, Word } from '../../../../../../../src/makers/cosmos/galaxy/types';

it('debits measured stars once without rescaling their catalogue flux', () => {
  const base = new Float32Array(2 * stride);
  base[Word.log_amp] = Math.log(Math.expm1(3));
  base[Word.dust_or_neb] = -1;
  base[stride + Word.log_amp] = Math.log(Math.expm1(2));
  const weights = populationWeights(10, base, new Float32Array(), new Float32Array(2), 0, 2);
  expect(weights[0]).toBe(1);
  expect(weights[1]).toBeCloseTo(3.5, 6);
});

it('reuses its buffers and softplus cache with the weights of a fresh call', () => {
  const slots = 40, first = 4;
  const base = new Float32Array(10 * stride), dynamic = new Float32Array(30 * stride);
  const fill = (seed: number) => {
    for (let i = 0; i < 10; i++) { base[i * stride + Word.log_amp] = Math.sin(seed + i) * 25; base[i * stride + Word.dust_or_neb] = i % 4 ? 1 : -1; }
    for (let i = 0; i < 30; i++) dynamic[i * stride + Word.log_amp] = Math.cos(seed * (i + 1)) * 30;
  };
  const fades = Float32Array.from({length: slots + 4}, (_, i) => (i % 5) / 4);
  const reused = new PopulationWeights();
  for (const seed of [1, 1, 2, 2.5]) {
    fill(seed);
    const fresh = populationWeights(7, base, dynamic, fades, first, slots, 3);
    expect(Array.from(reused.compute(7, base, dynamic, fades, first, slots, 3))).toEqual(Array.from(fresh));
  }
});

it('folds the immutable catalogue before the moving stars without changing f32 weights', () => {
  const cached = new PopulationWeights();
  const dynamic = Float32Array.from({ length: 12 * stride }, (_, i) => Math.sin(i) * 25);
  const fades = Float32Array.from({ length: 80 }, (_, i) => i / 80);
  for (const count of [15, 0, 37]) {
    const base = Float32Array.from({ length: count * stride }, (_, i) => Math.cos(i) * 25);
    cached.setResident(base);
    for (const n of [0, 10, 3, 12]) {
      dynamic[Word.log_amp] = n;
      const end = 7 + count + n;
      const reference = populationWeights(200, base, dynamic, fades, 7, end, 2);
      const got = cached.compute(200, base, dynamic, fades, 7, end, 2);
      expect(new Uint32Array(got.buffer, 0, got.length)).toEqual(new Uint32Array(reference.buffer, 0, reference.length));
    }
  }
});
