import { airModules } from '../../../../../src/engine/render/volume/air/laws';
import { drawNative } from '../../../helpers/native';
import type { Vector3 } from '../../../../../src/core/math/vec';
import { cross } from '../../../../../src/core/math/vec';
import { skyRgb } from '../../../../../src/engine/render/light/sky/bands';

export function airRaysShader(): string {
  return [
    '@group(0) @binding(0) var<storage, read> airParams: array<f32>;',
    '@group(0) @binding(1) var<storage, read> volume_store: array<vec4f>;',
    '@group(0) @binding(2) var<storage, read> airDirs: array<f32>;',
    '@group(0) @binding(3) var<storage, read_write> airOut: array<f32>;',
    ...airModules,
    `@compute @workgroup_size(1, 1, 1) fn main(@builtin(global_invocation_id) id: vec3u) {
      airOpen(0u);
      let i = id.x;
      let oKm = vec3f(airParams[0], airParams[1], airParams[2]);
      let pxRad = airParams[3];
      let includeGround = airParams[4] > 0.5;
      let includeDisc = airParams[5] > 0.5;
      let d = normalize(vec3f(airDirs[3u * i], airDirs[3u * i + 1u], airDirs[3u * i + 2u]));
      let res = airInterval(AirSegment(0.0, 1e27, true, false, 4096u, 0u, 0.5, false, false), 0u, oKm, d, pxRad, includeGround, includeDisc);
      let o = i * 8u;
      airOut[o] = res.radiance.x;
      airOut[o + 1u] = res.radiance.y;
      airOut[o + 2u] = res.radiance.z;
      airOut[o + 3u] = res.radiance.w;
      airOut[o + 4u] = res.transmission.x;
      airOut[o + 5u] = res.transmission.y;
      airOut[o + 6u] = res.transmission.z;
      airOut[o + 7u] = res.transmission.w;
    }`,
  ].join('\n');
}

export function airFrameShader(): string {
  return [
    '@group(0) @binding(0) var<storage, read> airParams: array<f32>;',
    '@group(0) @binding(1) var<storage, read> volume_store: array<vec4f>;',
    '@group(0) @binding(2) var<storage, read_write> airOut: array<f32>;',
    ...airModules,
    `@compute @workgroup_size(1, 1, 1) fn main(@builtin(global_invocation_id) id: vec3u) {
      airOpen(0u);
      let w = u32(airParams[0]);
      let h = u32(airParams[1]);
      let focalPx = airParams[2];
      let fwd = vec3f(airParams[6], airParams[7], airParams[8]);
      let rt = vec3f(airParams[9], airParams[10], airParams[11]);
      let upV = vec3f(airParams[12], airParams[13], airParams[14]);
      let includeDisc = airParams[15] > 0.5;
      let aboveGround = airParams[16] > 0.5;
      let oKm = vec3f(airParams[3], airParams[4], airParams[5] + select(0.0, airGroundZ(0u, airParams[3], airParams[4]), aboveGround));
      let across = (f32(id.x) + 0.5 - 0.5 * f32(w)) / focalPx;
      let rise = (0.5 * f32(h) - f32(id.y) - 0.5) / focalPx;
      let d = normalize(fwd + rt * across + upV * rise);
      let res = airInterval(AirSegment(0.0, 1e27, true, false, 4096u, 0u, 0.5, false, false), 0u, oKm, d, 1.0 / focalPx, true, includeDisc);
      let rgb = airBandsToRgb(0u, res.radiance);
      let o = (id.y * w + id.x) * 6u;
      airOut[o] = rgb.x;
      airOut[o + 1u] = rgb.y;
      airOut[o + 2u] = rgb.z;
      let trR = max(0.0, airWord(AIR_H_RGB)) * res.transmission.x
        + max(0.0, airWord(AIR_H_RGB + 1u)) * res.transmission.y
        + max(0.0, airWord(AIR_H_RGB + 2u)) * res.transmission.z
        + max(0.0, airWord(AIR_H_RGB + 3u)) * res.transmission.w;
      let trG = max(0.0, airWord(AIR_H_RGB + 4u)) * res.transmission.x
        + max(0.0, airWord(AIR_H_RGB + 5u)) * res.transmission.y
        + max(0.0, airWord(AIR_H_RGB + 6u)) * res.transmission.z
        + max(0.0, airWord(AIR_H_RGB + 7u)) * res.transmission.w;
      let trB = max(0.0, airWord(AIR_H_RGB + 8u)) * res.transmission.x
        + max(0.0, airWord(AIR_H_RGB + 9u)) * res.transmission.y
        + max(0.0, airWord(AIR_H_RGB + 10u)) * res.transmission.z
        + max(0.0, airWord(AIR_H_RGB + 11u)) * res.transmission.w;
      airOut[o + 3u] = trR;
      airOut[o + 4u] = trG;
      airOut[o + 5u] = trB;
    }`,
  ].join('\n');
}

export function drawAirRaysWgsl(packed: Float32Array, eyeKm: Vector3, directions: Float32Array,
  pixelRad: number, includeGround = true, includeDisc = true): { radiance: Float32Array; transmission: Float32Array } {
  const count = directions.length / 3;
  const params = new Float32Array([eyeKm[0], eyeKm[1], eyeKm[2], pixelRad, Number(includeGround), Number(includeDisc)]);
  const out = drawNative(airRaysShader(), [params, packed, directions, new Float32Array(count * 8)], [count, 1], 2);
  const radiance = new Float32Array(count * 4);
  const transmission = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    radiance.set(out.subarray(i * 8, i * 8 + 4), i * 4);
    transmission.set(out.subarray(i * 8 + 4, i * 8 + 8), i * 4);
  }
  return { radiance, transmission };
}

export function drawAirFrameWgsl(packed: Float32Array, eyeKm: Vector3, width: number, height: number,
  focalPx: number, forward: Vector3, right: Vector3, withTransmission = false, includeDisc = true,
  aboveGround = false): { rgb: Float32Array; transmission?: Float32Array } {
  const up = cross(right, forward);
  const params = new Float32Array([width, height, focalPx, ...eyeKm, ...forward, ...right, ...up, Number(includeDisc), Number(aboveGround)]);
  const raw = drawNative(airFrameShader(), [params, packed, new Float32Array(width * height * 6)], [width, height], 3);
  const rgb = new Float32Array(width * height * 3);
  const trWeight = [0, 1, 2].map(c => skyRgb.reduce((s, b) => s + Math.max(0, b[c]!), 0));
  const transmission = withTransmission ? new Float32Array(width * height * 3) : undefined;
  for (let i = 0; i < width * height; i++) {
    rgb[3 * i] = raw[6 * i]!;
    rgb[3 * i + 1] = raw[6 * i + 1]!;
    rgb[3 * i + 2] = raw[6 * i + 2]!;
    if (transmission) {
      transmission[3 * i] = raw[6 * i + 3]! / trWeight[0]!;
      transmission[3 * i + 1] = raw[6 * i + 4]! / trWeight[1]!;
      transmission[3 * i + 2] = raw[6 * i + 5]! / trWeight[2]!;
    }
  }
  return { rgb, transmission };
}
