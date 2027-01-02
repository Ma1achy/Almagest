import { expect, it } from 'vitest';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import type { Sphere } from '../../../../../src/engine/simulate/worlds/scene';
import { StarTableCache } from '../../../../../src/kinds/cosmos/star/picture/cache';
import { packStars, STAR_FLAG_SIMPLE_CORONA, STAR_HEADER_VEC4S, starComposeUniformWords, type StarInput } from '../../../../../src/kinds/cosmos/star/picture/pack';
import { starRecordFromSphere } from '../../../../../src/kinds/cosmos/star/picture/records';
import { starComposeCode } from '../../../../../src/kinds/cosmos/star/picture/shader-code';
import { DAY, SUN_K, SUN_M } from '../../../../../src/universe/systems/record';
import { able, drawNative } from '../../../helpers/native';
import { valueOf } from '../../../names/value';

const VIEW = { width: 32, height: 32, focalPx: 700 }, channels = valueOf(channelsOf(visibleBands)), cache = new StarTableCache();
const code = starComposeCode()
  .replace(/@group\(0\) @binding\([345]\) var \w+: [^;]+;/g, '')
  .replace(/@binding\(6\) var<storage, read_write> star_hits/, '@binding(3) var<storage, read_write> star_hits')
  .replace(/textureLoad\(hole_seen, [^,]+, 0\)/g, 'vec4u(0u)')
  .replace(/textureDimensions\(t_study\)/g, 'vec3u(1u)')
  .replace(/textureSampleLevel\(t_study, s_study, vec3f\(uv, [\d.]+\), 0\.0\)/g, 'vec4f(0.0)');

function star(id: string, seed: number, radiusPx: number, asidePx: number): Omit<StarInput, 'emitterId'> {
  const distM = SUN_M * VIEW.focalPx / radiusPx, sphere: Sphere = { id, position: [0, 0, 0], radiusM: SUN_M, temperatureK: SUN_K, star: { seed, day: 25.38 * DAY, gravity: 274, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1] } };
  return { record: starRecordFromSphere(sphere, 'g>s>' + id, 'g', 0n), sight: { eye: [-asidePx * distM / VIEW.focalPx, 0, -distM], camera: (v: [number, number, number]) => v } as unknown as StarInput['sight'], frame: 0, unitM: 1, laid: undefined };
}
function drawn(...stars: readonly Omit<StarInput, 'emitterId'>[]) {
  const packed = valueOf(packStars(stars.map((one, i) => ({ ...one, emitterId: i + 1 })), VIEW, channels, cache, true));
  expect(packed.starCount).toBe(stars.length);
  expect(packed.flags & STAR_FLAG_SIMPLE_CORONA).toBeTruthy();
  const out = drawNative(code, [starComposeUniformWords(packed), packed.headers, packed.tables, new Float32Array(16 * VIEW.width * VIEW.height)], [VIEW.width, VIEW.height]);
  return { packed, light: Array.from({ length: VIEW.width * VIEW.height }, (_, i) => out[16 * i + 5]!) };
}

it.skipIf(!able)('draws the rays of a small corona from the seed of its star, whoever else stands nearer', () => {
  const sun = star('sol', 70003, 5, 0), alone = drawn(sun), second = drawn(star('near', 9, 8, 500), sun);
  expect(second.packed.addresses.indexOf('g>s>sol')).toBe(1);
  // source: WGSL, a device may take a float below 2^-126 for nought, so the seed is told as a whole number and not as bits
  for (const [{ packed }, slot] of [[alone, 0], [second, 1]] as const) expect(packed.headers[4 * (slot * STAR_HEADER_VEC4S + 3) + 3]).toBe(70003 % 65536);
  expect(Math.max(...alone.light)).toBeGreaterThan(0);
  const most = Math.max(...alone.light), apart = (other: readonly number[]) => Math.max(...alone.light.map((light, i) => light > 0 && light < .01 * most ? Math.abs(other[i]! / light - 1) : 0));
  expect(apart(second.light)).toBeLessThan(1e-4);
  expect(apart(drawn(star('sol', 4, 5, 0)).light)).toBeGreaterThan(.05);
}, 120_000);
