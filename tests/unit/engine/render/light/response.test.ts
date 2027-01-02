import { expect, it } from 'vitest';
import { able, runNative } from '../../../helpers/native';
import { measureSection, type SectionAsk } from '../../../../../src/core/physics/light/within/profile';
import { exitWords, prepareProfile, type Profile } from '../../../../../src/engine/render/light/within/profile';
import response from '../../../../../src/engine/render/light/within/response.wgsl?raw';
import type { Vector3 } from '../../../../../src/core/math/vec';

const layer = { index: 1.35, lossPerM: [80, 150, 250] as Vector3, scatterPerM: [500, 750, 1000] as Vector3,
  asymmetryG: 0.45, thicknessM: 0.002 };
const slab: SectionAsk = { layers: [layer], cosine: 1, packets: 16384, seed: 287 };
const wedge = { ...slab, slope: -1, cosine: 0.2 };
const sheet = { ...slab, layers: [{ ...layer, thicknessM: 0.0002 }] };
const sphere = { ...slab, radiusM: layer.thicknessM / 2 };
const coat = { ...layer, index: 1.6, thicknessM: 0.00015, lossPerM: [3500, 2500, 1200] as Vector3 };
const stack = { ...slab, layers: [coat, layer] };

const shader = `${response}
@group(0) @binding(0) var<storage, read> sections: array<WithinExit>;
@group(0) @binding(1) var<storage, read> lengths: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> output: array<vec4f>;
@compute @workgroup_size(1)
fn read_section(@builtin(global_invocation_id) id: vec3u) {
  let front = within_at_length(sections[0], sections[2], lengths[0].xy, lengths[0].z);
  let rear = within_at_length(sections[1], sections[3], lengths[0].xy, lengths[0].z);
  let flux = vec3f(3.14159265359);
  let light = within_light(front, rear, select(flux, vec3f(0), id.x == 1u), select(vec3f(0), flux, id.x == 1u), lengths[0].w);
  let sharp = select(light.reflection, light.transmission, id.x == 1u);
  output[id.x * 2u] = vec4f(sharp + light.diffuseWm2Sr + light.singleWm2Sr, 0);
  output[id.x * 2u + 1u] = vec4f(light.radiusPx, 0);
}`;

function fit(ask: SectionAsk, rear?: SectionAsk) {
  const result = prepareProfile(ask, rear);
  if (!result.ok) throw Error(JSON.stringify(result.error));
  return result.value;
}

function quick(short: Profile, long = short, chordM = short.thicknessM) {
  const sections = [short, long].flatMap(p => [exitWords(p.reflected), exitWords(p.transmitted)]);
  return runNative(shader, [new Float32Array(sections.flatMap(words => [...words])),
    new Float32Array([short.thicknessM, long.thicknessM, chordM, 0.0001]), new Float32Array(16)], 2);
}

it.runIf(able)('preserves the three-band energy of each profile and checks an independent walk', () => {
  for (const shape of [slab, sphere, wedge, sheet]) {
    const profile = fit(shape, 'slope' in shape ? shape : undefined);
    const exact = measureSection(shape);
    if (!exact.ok) throw Error(JSON.stringify(exact.error));
    const values = quick(profile);
    const held = measureSection({ ...shape, seed: 101 });
    if (!held.ok) throw Error(JSON.stringify(held.error));
    let maximum = 0, energyError = 0, packingError = 0;
    for (let c = 0; c < 3; c++) {
      const total = values[c]! + values[8 + c]!;
      energyError = Math.max(energyError, Math.abs(total + exact.value.absorbed[c]! - 1));
      for (const side of ['front', 'rear'] as const) {
        const exit = held.value[side];
        const input = side === 'front' ? profile.reflected : profile.transmitted;
        const offset = side === 'front' ? c : c + 8;
        const actual = values[offset]!;
        expect(values[offset + 4]).toBeGreaterThan(0);
        packingError = Math.max(packingError, Math.abs(actual - input.ballistic[c]! - input.single[c]! - input.multiple[c]!));
        maximum = Math.max(maximum, Math.abs(actual - exit.ballistic[c]! - exit.single[c]! - exit.multiple[c]!));
      }
    }
    expect(packingError).toBeLessThan(0.000001);
    expect(maximum).toBeLessThan(0.005);
    expect(energyError).toBeLessThan(0.005);
  }
});

it.runIf(able)('uses the measured reverse stack and interpolates both exits with chord length', () => {
  const forward = fit(stack);
  const reverse = measureSection({ ...stack, layers: [...stack.layers].reverse() });
  expect(reverse.ok && reverse.value.rear).toEqual(forward.transmitted);
  const thin = fit(sheet), thick = fit(slab);
  const near = quick(thin), far = quick(thick);
  const mid = quick(thin, thick, (thin.thicknessM + thick.thicknessM) / 2);
  expect(near[8]).toBeGreaterThan(far[8]!);
  for (const i of [0, 1, 2, 8, 9, 10]) expect(mid[i]).toBeCloseTo((near[i]! + far[i]!) / 2, 6);
  expect(prepareProfile(wedge)).toMatchObject({ ok: false, error: { kind: 'invalid-walk' } });
  expect(prepareProfile({ ...stack, maxEvents: 1 })).toMatchObject({ ok: false, error: { kind: 'unfinished-walk' } });
});
