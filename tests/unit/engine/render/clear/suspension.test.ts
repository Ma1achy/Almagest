import { expect, it } from 'vitest';
import { ClearScene } from '../../../../../src/engine/render/clear/contract';
import { packClearScene } from '../../../../../src/engine/render/clear/pack';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { valueOf } from '../../../names/value';
import { nativeAble, probeClearWgsl } from './native-clear';

function water(timeS: number, scatteringShare = 1) {
  const scene = new ClearScene({ width: 1, height: 1, focalPx: 100 }, visibleBands, valueOf(channelsOf(visibleBands)));
  scene.addMedium({ address: 'shelf', shape: { type: 'slab', fromM: 0, toM: 10 },
    refractiveIndex: 1.33, absorptionPerM: [0, 0, 0], scatteringPerM: [0.02, 0.02, 0.02], molecularScatteringPerM: [0, 0, 0],
    asymmetryG: 0, emissionWm3Sr: [0, 0, 0], ambientIrradianceWm2: [0, 0, 0],
    suspension: { seed: 5, eyeM: [0, 0, 0], right: [1, 0, 0], down: [0, 1, 0], forward: [0, 0, 1], timeS,
      populations: [{ address: 'snow', radiusM: 0.01, numberPerM3: 1000, velocityMps: [0, 0.002, 0], scatteringShare }] } });
  return scene;
}

it.runIf(nativeAble)('resolves moving grains near the eye with the same total scattering as distant haze', () => {
  const count = 256 * 256;
  const probe = (t: number) => probeClearWgsl(`
    let offset = bitcast<u32>(prim_data[clr_meds_off() + 3u].w);
    let eye = vec3f((f32(idx % 256u) + 0.5) / 256.0, (f32(idx / 256u) + 0.5) / 256.0, 0.0);
    let dir = vec3f(0.0, 0.0, 1.0);
    let near = clr_particle_density(offset, eye, dir, 0.0, 1.0);
    let far = clr_particle_density(offset, eye, dir, 3.0, 4.0);
    let path = clr_transport(eye, dir, -dir, 0.0, 1.0, 1u, 0u, 0u, 0.0,
      ClrTransport(vec3f(0), vec3f(1), vec3f(0), 0u, 0u));
    probe_out[idx] = vec4f(near, far, path.opticalDepth.y, path.transmission.y);
  `, water(t), new Float32Array(count * 4), count, 1);
  const image = probe(0);
  let sum = 0, depth = 0, peak = 0, far = 0;
  for (let i = 0; i < image.length; i += 4) {
    sum += image[i]!;
    peak = Math.max(peak, image[i]!);
    far += image[i + 1]!;
    depth += image[i + 2]!;
  }
  expect(peak).toBeGreaterThan(2);
  expect(far).toBe(count);
  expect(sum / count).toBeCloseTo(1, 2);
  expect(depth / count).toBeCloseTo(0.02, 3);
  expect(probe(1).some((v, i) => image[i] !== v)).toBe(true);
  expect(probe(0).every((v, i) => image[i] === v)).toBe(true);
});

it('rejects double spending the particulate scattering budget', () => {
  expect(packClearScene(water(0, 1.01), 1 << 20)).toMatchObject({ ok: false, error: { law: 'suspension' } });
});
