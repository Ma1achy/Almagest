import { expect, it } from 'vitest';
import kerr from '../../../../../../../src/engine/render/light/lens/path/kerr.wgsl?raw';
import { compute } from '../../../shaders/compute';

// source: kerrStart, kerrH and kerrStep in path/kerr.ts before the fourth-order branch was removed.
const rays = [
  [0, 0.012096577515622112, 0.1053085645888534, 0.39730169304070856, 0.5266995571724625, 0.08095593048449833, 0.8461877304246138, -6.380669294177984, 6.661044713095685, 3.334298208821682, 0],
  [-0.75, 0.011772817266466793, 0.10524688809632575, 0.40577049614367755, 0.5281927598908754, 0.07946963122700168, 0.8453975067075604, -6.418761875159211, 6.719637605862891, 3.3786877673384184, -0.002619998550907177],
  [0.875, 0.01244268149826517, 0.10543153195379656, 0.39276348664919236, 0.5248695898663398, 0.08296702717535792, 0.8471294639895494, -6.366721896425677, 6.634905248009612, 3.29491269289199, 0.0022863693123690147],
] as const;
const advance = compute(kerr, `
  let a = given[i];
  let p = kerr_start(vec3f(6.0, 0.0, 8.0), vec3f(-0.8, 0.6, 0.0), a);
  let h = kerr_h(p, a, 20.0);
  let q = kerr_step(p, a, h);
  result[offset] = h;
  result[offset + 1u] = q.u;
  result[offset + 2u] = q.v;
  for (var j = 0u; j < 3u; j++) {
    result[offset + 3u + j] = q.n[j];
    result[offset + 6u + j] = q.m[j];
  }
  result[offset + 9u] = q.psi;`, 10);

it('advances the same ray one fourth-order step for either spin and none', () => {
  const out = advance(Float32Array.from(rays, r => r[0]), rays.length);
  rays.forEach((r, i) => r.slice(1).forEach((x, k) => {
    expect(out[10 * i + k]).toBeCloseTo(x, 5);
  }));
});
