import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import phaseWgsl from '../../../../../src/engine/render/shaders/phase.wgsl?raw';
import { INV_FOUR_PI, THREE_OVER_EIGHT_PI, phaseCs, phaseHg, phaseHg3 } from '../../../../../src/core/physics/light/phase.twin';

const integrateSphere = (fn: (mu: number) => number, steps = 4000) => {
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    const theta = Math.PI * (i + 0.5) / steps;
    sum += fn(Math.cos(theta)) * Math.sin(theta) * (Math.PI / steps);
  }
  return 2 * Math.PI * sum;
};

it('conserves energy over the full sphere and matches Rayleigh at g = 0', () => {
  expect(INV_FOUR_PI).toBeCloseTo(1 / (4 * Math.PI), 7);
  expect(THREE_OVER_EIGHT_PI).toBeCloseTo(3 / (8 * Math.PI), 7);
  for (const g of [-0.3, 0, 0.45, 0.76, 0.92]) {
    expect(integrateSphere(mu => phaseHg(mu, g)), `HG g=${g}`).toBeCloseTo(1, 3);
    expect(integrateSphere(mu => phaseCs(mu, g)), `CS g=${g}`).toBeCloseTo(1, 3);
  }
  for (const mu of [-1, -0.5, 0, 0.5, 1]) {
    expect(phaseHg(mu, 0)).toBeCloseTo(1 / (4 * Math.PI), 7);
    expect(phaseCs(mu, 0)).toBeCloseTo(3 / (16 * Math.PI) * (1 + mu * mu), 7);
  }
});

it('keeps the whole forward peak of cloud droplets round the sun', () => {
  // source: the closed form at mu = 1 is (1 + g) / (4 pi (1 - g)^2)
  for (const g of [0.97, 0.996]) {
    expect(phaseHg(1, g) * 4 * Math.PI * (1 - g) ** 2 / (1 + g), `peak at g=${g}`).toBeCloseTo(1, 3);
    expect(integrateSphere(mu => phaseHg(mu, g), 60000), `whole at g=${g}`).toBeCloseTo(1, 2);
  }
});

it('matches the WGSL phase functions on an emulated chip', () => {
  const cases: [number, number][] = [[-1, 0.76], [-0.2, 0.5], [0, 0], [0.6, 0.85], [0.99, 0.92]];
  const code = `${phaseWgsl}
@group(0) @binding(0) var<storage, read> pairs: array<vec2f>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = pairs[id.x];
  let v3 = phase_hg3(vec3f(p.x, p.x * 0.5, -p.x), vec3f(p.y, 0.2, -0.3));
  out[id.x] = vec4f(phase_hg(p.x, p.y), phase_cs(p.x, p.y), v3.x, v3.z);
}`;
  const out = new Float32Array(4 * cases.length);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [cases.length, 1, 1], {
    0: { 0: new Float32Array(cases.flat()), 1: out },
  });
  cases.forEach(([mu, g], i) => {
    const v3 = phaseHg3([mu, Math.fround(mu * 0.5), -mu], [g, Math.fround(0.2), Math.fround(-0.3)]);
    [phaseHg(mu, g), phaseCs(mu, g), v3[0]!, v3[2]!].forEach((own, k) => {
      expect(out[4 * i + k]! / own, `${k} at mu=${mu} g=${g}`).toBeCloseTo(1, 5);
    });
  });
});
