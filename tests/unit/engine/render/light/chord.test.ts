import { expect, it } from 'vitest';
import { able, runNative } from '../../../helpers/native';
import type { WithinPoint } from '../../../../../src/engine/render/light/within/gives';
import { curveCode, packCurve, surfaceCurve } from '../../../../../src/engine/render/light/within/curve';
import { prepareProfile } from '../../../../../src/engine/render/light/within/profile';
import { visibleCoefficients } from '../../../../../src/core/physics/matter/substances/tables/scattering';

function profile(thicknessM: number) {
  const record = visibleCoefficients('flesh');
  if (!record.ok) throw Error(record.error.what);
  const result = prepareProfile({ layers: [{ ...record.value, thicknessM }], packets: 1024, cosine: 1, seed: 287 });
  if (!result.ok) throw Error(JSON.stringify(result.error));
  return result.value;
}

it.runIf(able)('reads the typed chord table from an existing host buffer, including both endpoints', () => {
  const profiles = [0.0005, 0.001, 0.0015].map(profile);
  const packed = packCurve(profiles);
  if (!packed.ok) throw Error(packed.error.says);
  const data = new Float32Array(4 + packed.value.length);
  data.set(packed.value, 4);
  const shader = `
    @group(0) @binding(0) var<storage, read> material: array<vec4f>;
    @group(0) @binding(1) var<storage, read_write> output: array<vec4f>;
    ${curveCode('material[row]')}
    @compute @workgroup_size(1)
    fn sample_material(@builtin(global_invocation_id) id: vec3u) {
      let chordM = f32(id.x + 1u) * 0.0005;
      if (!within_covers(1u, chordM)) { return; }
      let profile = within_profile(1u, chordM);
      output[id.x] = vec4f(profile.reflected.single, profile.transmitted.radialMomentM.y);
      let hit = within_surface(profile, vec3f(0.0), vec3f(3.14159265359), vec3f(0.0), 0.0001, chordM, false, 0u);
      output[id.x + 4u] = vec4f(hit.reflectedWm2Sr, hit.transmission.x);
    }`;
  const output = runNative(shader, [data, new Float32Array(32)], 4);
  for (const [i, row] of profiles.entries()) {
    expect(output[4 * i + 16]).toBeCloseTo(row.transmitted.single[0] + row.transmitted.multiple[0], 6);
    expect(output[4 * i + 19]).toBeCloseTo(row.transmitted.ballistic[0], 6);
    expect(output[4 * i + 3]).toBeCloseTo(row.transmitted.radialMomentM[1], 10);
    for (let c = 0; c < 3; c++) expect(output[4 * i + c]).toBeCloseTo(row.reflected.single[c]!, 6);
  }
  expect(output[12]).toBe(0);
  expect(packCurve([]).ok).toBe(false);
  expect(packCurve([...profiles, profile(0.003)])).toMatchObject({ ok: false, error: { kind: 'invalid-chords' } });
});

it('prepares the same table from a material sample and rejects chords lost in device precision', () => {
  const record = visibleCoefficients('flesh');
  if (!record.ok) throw Error(record.error.what);
  const zeros: WithinPoint['normal'] = [0, 0, 0];
  const point: WithinPoint = { seed: 287, incident: { frontWm2: zeros, rearWm2: zeros }, normal: [1, 0, 0],
    material: 'flesh', parts: [{ id: 'flesh', share: 1, optics: record.value, transportM: zeros }] };
  const chords = [0.001, 0.002];
  const profiles = chords.map(profile);
  expect(surfaceCurve(point, chords, 1, 1024)).toEqual(packCurve(profiles));
  expect(surfaceCurve(point, [-1], 1, 1024)).toMatchObject({ ok: false, error: { kind: 'invalid-walk' } });
  for (const thicknessM of [1e-50, 1e50]) {
    expect(packCurve([{ ...profiles[0]!, thicknessM }]).ok).toBe(false);
  }
});
