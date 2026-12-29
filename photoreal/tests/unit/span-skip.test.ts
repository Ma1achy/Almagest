import { expect, test } from 'vitest';
import { GAMER_LACUNARITY, gamerResolve } from '../../src/photometric/physics/dust/gamer';
import { fineTransport, type Bands } from '../harness/fine-transport';

test('beam cutoff at the minimum supported ratio leaves no resolved octaves', () => {
  let width = 0.5;
  for (const lac of GAMER_LACUNARITY) {
    expect(gamerResolve(width)).toBe(0);
    expect(1.04 * lac).toBeGreaterThan(1);
    width *= 1.04 * lac;
  }
});

test('paired halo column agrees with fine transfer for a fixed source function', () => {
  const phi = (x: number) => x === 0 ? 1 : -Math.expm1(-x) / x;
  const bands: Bands = [0, 0.5, 1.5];
  for (const [a, b] of [[1, 1], [0, 1], [-2, -1], [1, -2], [-2, 1], [0.01, 0.010001]] as const) {
    const dz = Math.abs(b - a);
    const mean = a * b < 0
      ? (Math.abs(a) * phi(Math.abs(a)) + Math.abs(b) * phi(Math.abs(b))) / dz
      : Math.exp(-Math.min(Math.abs(a), Math.abs(b))) * phi(dz);
    const reference = fineTransport(1, s => {
      const rho = Math.exp(-Math.abs(a + (b - a) * s));
      return { extinction: [0, 0.5 * rho, 1.5 * rho], emission: [rho, rho, rho] };
    }, [], 1 / 8192);
    bands.forEach((k, i) => {
      expect(reference.tau[i]).toBeCloseTo(k * mean, 7);
      expect(reference.light[i]).toBeCloseTo(mean * phi(k * mean), 7);
    });
  }
});
