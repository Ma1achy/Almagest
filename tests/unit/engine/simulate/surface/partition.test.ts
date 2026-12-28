import { expect, it } from 'vitest';
import { distanceTo } from '../../../../../src/engine/simulate/surface/partition';

it('reads each triangle once for the whole distance search', () => {
  let reads = 0;
  const faces = 16;
  const positions = Float32Array.from({ length: faces * 9 }, (_, k) => [0, 0, 0, 1, 0, 0, 0, 1, 0][k % 9]! + (k % 3 === 2 ? Math.floor(k / 9) : 0));
  const p = new Proxy(positions, {
    get(buffer, key) {
      if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
      return Reflect.get(buffer, key, buffer);
    },
  });
  const f = Uint32Array.from({ length: faces * 3 }, (_, i) => i);
  const distance = distanceTo({ p, f });
  for (let z = 0; z < faces; z++) {
    expect(distance([0.25, 0.25, z + 0.25])).toBe(0.25);
    expect(distance([4, 0, z])).toBe(3);
  }
  expect(reads, 'Use the packed corners for bounds and subsequent probes').toBe(positions.length);
});
