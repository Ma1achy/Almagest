import { expect, it } from 'vitest';
import { succeeded } from '../../../../../src/core/result';
import { surfaceBeams } from '../../../../../src/makers/shared/light/sources/incident';
import type { AirWindowsRecord } from '../../../../../src/makers/shared/light/records';
import { valueOf } from '../../../names/value';
import { able, runNative } from '../../../helpers/native';
import shaft from '../../../../../src/engine/render/matter/surface/shaft.wgsl?raw';
import { reachableShader } from '../../../../../src/engine/render/matter/surface/reachable';

const RADIUS_M = 6371e3, FAR_M = 1.496e11, HZ = 299792458e6;
const UM = [.61, .55, .465];
const air = { address: 'the air of the test', surfacePressurePa: 101325, temperatureK: 288, gravityMS2: 9.81, gases: { o2: .21 }, observerAltitudeM: 0, areaM2: 1, dustDepthV: .0078 } as unknown as AirWindowsRecord;
const bands = { channels: [], z: 0 } as never;
const beams = surfaceBeams(0n as never, RADIUS_M, air, () => succeeded({ occluders: [], lamps: [{ id: 'sun', positionM: [FAR_M, 0, 0], radiusM: 6.96e8,
  channels: UM.map((um, index) => ({ index, weight: 1, fluxNmgy: 1, band: { id: `c${index}`, nuLoHz: HZ / (um + .02), nuHiHz: HZ / (um - .02) } })) }] } as never));
const sines = [.1, .2588, .5, 1];
const under = (sine: number) => valueOf(beams.incident({ direction: [sine, Math.sqrt(1 - sine * sine), 0], cellM: 1, heightM: 0 }, bands));

it.each(sines)('lets no square metre of ground get more from Sun and sky than falls on the air over it, Sun at sine %f', sine => {
  const { directNmgy, skyNmgy } = under(sine);
  for (const c of [0, 1, 2]) {
    expect(directNmgy[c]! * sine + skyNmgy[c]!).toBeLessThanOrEqual(sine);
    expect(skyNmgy[c]!).toBeGreaterThan(0);
  }
});
it('lights the ground and fills the shade as the air of the original does with the Sun at 15 degrees', () => {
  // source: cloud/land-kinds land-kinds/light.ts sky(), its Sun and the light of its whole sky on level ground, over the light above the air
  const original = { sun: [.728, .629, .404], sky: [.0236, .0408, .0765] }, { directNmgy, skyNmgy } = under(.2588);
  original.sun.forEach((sun, c) => expect(Math.abs(directNmgy[c]! / sun - 1)).toBeLessThan(.12));
  original.sky.forEach((sky, c) => expect(Math.abs(skyNmgy[c]! / sky - 1)).toBeLessThan(.3));
});
it.runIf(able)('gives the chip the same light of the sky', () => {
  const table = valueOf(beams.daylight(bands)), lamp = table.lamps[0]!;
  const code = `
@group(0) @binding(0) var<storage, read> sunlight: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> result: array<f32>;
${reachableShader(shaft, ['shaftAt'])}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let sines = array<f32, 4>(${sines.join(', ')});
  let up = vec3f(sines[id.x], sqrt(1.0 - sines[id.x] * sines[id.x]), 0.0);
  result[id.x] = shaftAt(Atmosphere(${RADIUS_M}.0, ${table.scaleM}, 0.0, 1.0, 0u, 0u, 1u, ${table.angles}u), 0u, up * ${RADIUS_M}.0, up, 0.0, 0.0).sky.z;
}`;
  const words = Float32Array.from([...lamp.disc.positionM, lamp.disc.radiusM, ...lamp.fluxNmgy, 0, ...lamp.air]);
  const chip = runNative(code, [words, new Float32Array(4)], 4);
  sines.forEach((sine, i) => expect(chip[i]! / under(sine).skyNmgy[2]).toBeCloseTo(1, 1));
});
