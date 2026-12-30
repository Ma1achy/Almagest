import { expect, it } from 'vitest';
import { stefanWm2K4 } from '../../../../../src/core/physics/constants';
import thermal from '../../../../../src/engine/simulate/particles/thermal.wgsl?raw';
import { particleEvaluate } from '../../../../../src/engine/simulate/particles/law.twin';
import { packSourceConfigInto, SOURCE_CFG_FLOATS, SOURCE_HEADER_WORDS } from '../../../../../src/engine/simulate/particles/pack';
import { able, runNative } from '../../../helpers/native';
import { makeSource } from './source';

type Exchange = readonly [initialK: number, ambientK: number, ageS: number, convectionWm2K: number, emissivity: number, capacityJm2K: number];

// source: Incropera et al., lumped heat balance C dT/dt = -h(T-Ta) - εσ(T⁴-Ta⁴), integrated directly by RK4.
function reference([initialK, ambientK, ageS, convectionWm2K, emissivity, capacityJm2K]: Exchange, increment: number): number {
  const rate = (kelvin: number) => -(convectionWm2K * (kelvin - ambientK)
    + emissivity * stefanWm2K4 * (kelvin ** 4 - ambientK ** 4)) / capacityJm2K;
  let kelvin = initialK;
  let leftS = ageS;
  while (leftS > 0 && Math.abs(kelvin - ambientK) > 1e-8) {
    const derivative = (convectionWm2K + 4 * emissivity * stefanWm2K4 * Math.max(kelvin, ambientK) ** 3) / capacityJm2K;
    const dt = Math.min(leftS, increment / derivative);
    const first = rate(kelvin);
    const second = rate(kelvin + dt * first / 2);
    const third = rate(kelvin + dt * second / 2);
    const last = rate(kelvin + dt * third);
    kelvin += dt / 6 * (first + 2 * second + 2 * third + last);
    leftS -= dt;
  }
  return kelvin;
}

it.skipIf(!able)('keeps thermal exchange between the initial and ambient temperatures and matches the resolved heat balance', () => {
  const cases: Exchange[] = [
    [1360, 290, 8, 60, 0, 100],
    [2250, 290, 1e-4, 60, 0.88, 0.02],
    [2650, 290, 0.02, 60, 0.88, 1],
    [3500, 290, 0.0003, 60, 0.88, 1],
    [3500, 290, 1e3, 60, 0.88, 1],
    [100, 290, 2, 60, 0.88, 0.5],
    [2250, 290, 0.12, 0, 0.88, 1],
    [2650, 0, 0.01, 0, 0.88, 1],
    [900, 900, 30, 60, 0.88, 1],
  ];
  const code = `${thermal}
    @group(0) @binding(0) var<storage, read> inputs: array<f32>;
    @group(0) @binding(1) var<storage, read_write> output: array<f32>;
    @compute @workgroup_size(1)
    fn probe(@builtin(global_invocation_id) id: vec3u) {
      let i = id.x * 6u;
      output[id.x] = particle_temperature(inputs[i], inputs[i + 1u], inputs[i + 2u], inputs[i + 3u], inputs[i + 4u], inputs[i + 5u]);
    }`;
  const actual = runNative(code, [Float32Array.from(cases.flat()), new Float32Array(cases.length)], cases.length);
  let worstK = 0;
  for (const [i, input] of cases.entries()) {
    const [initial, ambient] = input;
    const exact = reference(input, 0.005);
    expect(exact).toBeCloseTo(reference(input, 0.0025), 5);
    expect(actual[i]).toBeGreaterThanOrEqual(Math.min(initial, ambient));
    expect(actual[i]).toBeLessThanOrEqual(Math.max(initial, ambient));
    worstK = Math.max(worstK, Math.abs(actual[i]! - exact));
  }
  expect(actual[0]).toBeCloseTo(290 + (1360 - 290) * Math.exp(-60 * 8 / 100), 4);
  if (process.env.PARTICLE_THERMAL === '1') console.log('Largest exchange error in K', worstK);
  expect(worstK).toBeLessThan(0.5);
});

it('uses the resolved temperature for a living spark in the particle evaluator', () => {
  const source = makeSource('sparks', { originM: [0, 0, 15] });
  const cfg = new Float32Array(SOURCE_CFG_FLOATS);
  const words = new Uint32Array(SOURCE_HEADER_WORDS);
  packSourceConfigInto(source, cfg, 0, words, 0);
  const ageS = 0.2;
  const sample = particleEvaluate(Array.from(cfg), Array.from(words), 0, 0, ageS, 0, 0.125, 0.125, 0);
  expect(sample[0]).toBe(1);
  const capacity = source.parts.body.particleDensityKgM3 * 950 * sample[9]! / 6;
  const exact = reference([source.parts.optical.initialTemperatureK, 290, ageS, 60, 0.88, capacity], 0.005);
  expect(Math.abs(sample[12]! - exact)).toBeLessThan(0.5);
});
