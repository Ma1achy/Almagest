// The lit edge of a cloud (engine/study/edge-gas.ts) against the old program's own picture: 64 pixels wide, two planes, every light in twelve places.
import { expect, it } from 'vitest';
import data from '../../../../src/engine/study/edge/map.json';
import { DEPTH_PC, EDGE_LINES, edgePlane, edgeShape } from '../../../../src/engine/study/edge-gas';

it('gives the old light of every band and line, behind the old dust', () => {
  const W = 64, { H } = edgeShape(W), dz = DEPTH_PC / 2, tau = new Float64Array(H * W), I = new Float64Array(H * W * EDGE_LINES), R = new Float64Array(H * W * 6);
  for (let k = 0; k < 2; k++) {
    const p = edgePlane(-DEPTH_PC / 2 + (k + .5) * dz, W);
    for (let i = 0; i < H * W; i++) {
      const dA = p.dust[i]! * dz;
      for (let b = 0; b < EDGE_LINES; b++) { const kx = data.kext[b]! * .921, t = kx * dA; I[i * EDGE_LINES + b]! += p.lines[i * EDGE_LINES + b]! * dz * Math.exp(-kx * tau[i]!) * (t > 1e-4 ? -Math.expm1(-t) / t : 1); }
      for (let b = 0; b < 6; b++) R[i * 6 + b]! += p.radio[i * 6 + b]! * dz;
      tau[i]! += dA;
    }
  }
  let worst = { off: 0, what: '' };
  data.test.at.forEach(([j, i], k) => {
    const at = j! * W + i!;
    expect(tau[at]! / data.test.av[k]!).toBeCloseTo(1, 3);
    const same = (is: number, want: number, what: string) => { const off = want > 0 ? Math.abs(is / want - 1) : is; if (off > worst.off) worst = { off, what: `${what} at ${i}, ${j}` }; };
    for (let b = 0; b < EDGE_LINES; b++) same(I[at * EDGE_LINES + b]!, data.test.lines[k * EDGE_LINES + b]!, data.bands[b]!);
    for (let b = 0; b < 6; b++) same(R[at * 6 + b]!, data.test.radio[k * 6 + b]!, `radio ${b}`);
  });
  expect(worst.off, worst.what).toBeLessThan(5e-3);
});
