import { expect, it } from 'vitest';
import { overDesign } from '../../../../../src/makers/shared/light/sources/design';
import type { AirWindowsRecord } from '../../../../../src/makers/shared/light/records';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { packSunlight } from '../../../../../src/engine/render/matter/surface/sunlight';
import shaft from '../../../../../src/engine/render/matter/surface/shaft.wgsl?raw';
import { reachableShader } from '../../../../../src/engine/render/matter/surface/reachable';
import { steps } from '../../../../../src/universe/time/clock';
import { able, runNative } from '../../../helpers/native';
import { valueOf } from '../../../names/value';

const MARS_M = 3.39e6, FAR_M = 2.28e11;
const air: AirWindowsRecord = { kind: 'air-windows', wetSurface: false, address: 'mars', surfacePressurePa: 610, temperatureK: 215, gravityMS2: 3.72, gases: { co2: 0.96 }, observerAltitudeM: 0, areaM2: 1, dustDepthV: 0.12 };
const light = overDesign(steps(0), { radiusM: MARS_M, air, stars: [{ id: 'sun', positionM: [0, 0, FAR_M], radiusM: 7e8, temperatureK: 5772 }] });
const over = (sine: number) => valueOf(light.incident({ direction: [Math.sqrt(1 - sine * sine), 0, sine], cellM: 1 }, visibleBands));

it('keeps the sky of a low Sun dimmer than the beam that lights it, and lets it fade through dusk', () => {
  const noon = over(1), horizon = over(0), dusk = over(-0.05), night = over(-0.4);
  // source: the light that comes in on level ground is the beam times the sine of its height, and no sky gives back more
  for (const sine of [1, 0.5, 0.2]) expect(over(sine).skyNmgy[1]).toBeLessThan(0.3 * sine * valueOf(light.daylight(visibleBands)).lamps[0]!.fluxNmgy[1]);
  expect(horizon.skyNmgy[1]).toBeLessThan(0.3 * noon.skyNmgy[1]);
  expect(dusk.shadow).toBe(1);
  expect(dusk.skyNmgy[1]).toBeGreaterThan(0);
  expect(dusk.skyNmgy[1]).toBeLessThan(0.7 * horizon.skyNmgy[1]);
  expect(night.skyNmgy[1]).toBeLessThan(1e-3 * noon.skyNmgy[1]);
});

it.runIf(able)('gives the ground shader the same sky', () => {
  const sky = valueOf(light.daylight(visibleBands)), sines = [1, 0.5, 0.1, 0.01, -0.02, -0.08];
  const batch = { address: 'mars', frame: 0, names: [], firstPage: 0, pages: 1, vertices: 0, ranges: [] };
  const sunlight = packSunlight([{ batch, sky, index: 0, rows: [], age: 0 }], 1, { exposure: 1 } as never, (() => 0) as never);
  const seen = runNative(`
@group(0) @binding(0) var<storage, read> sunlight: array<vec4u>;
@group(0) @binding(1) var<storage, read> sines: array<f32>;
@group(0) @binding(2) var<storage, read_write> result: array<f32>;
${reachableShader(shaft, ['shaftAt', 'atmosphere'])}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let up = vec3f(sqrt(1.0 - sines[id.x] * sines[id.x]), 0.0, sines[id.x]);
  result[id.x] = shaftAt(atmosphere(0u), 0u, ${MARS_M}.0 * up, up, 0.0, 0.0).sky.y;
}`, [sunlight, new Float32Array(sines), new Float32Array(sines.length)], sines.length);
  for (const [i, sine] of sines.entries()) expect(seen[i]! / over(sine).skyNmgy[1], `sine ${sine}`).toBeCloseTo(1, 1);
});
