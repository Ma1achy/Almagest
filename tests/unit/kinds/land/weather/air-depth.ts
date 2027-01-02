import { drawNative } from '../../../helpers/native';
import { composeCode } from '../../../../../src/engine/render/picture/shader-code';
import { composeUniformWords, packLightScene } from '../../../../../src/engine/render/picture/pack';
import { galaxyPart } from '../../../../../src/engine/render/volume/galaxies/part';
import type { LightScene, VolumeShaderPart } from '../../../../../src/engine/render/picture/contract';
import { valueOf } from '../../../names/value';

export function airDepth(picture: LightScene, part: VolumeShaderPart, depthM = 200, rays?: Float32Array) {
  const packed = valueOf(packLightScene(picture, undefined, 64 << 20));
  const source = composeCode([galaxyPart, part]);
  const count = rays ? rays.length / 2 : 3;
  const laws = source.slice(0, source.indexOf('fn pic_ray_seed')), [rayWidth] = /^var<private> pic_ray_px.*$/m.exec(source)!;
  const probe = laws + `
${laws.includes(rayWidth!) ? '' : rayWidth}
@group(0) @binding(9) var<storage, read> rays: array<vec2f>;
@group(0) @binding(10) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn probeDepth(@builtin(global_invocation_id) id: vec3u) {
  let hook = bitcast<u32>(prim_data[1].z);
  let eye = vec3f(rays[id.x].x, 0.0, 6371060.0);
  let ray = normalize(vec3f(rays[id.x].y, 0.0, 1.0));
  let limitM = select(${depthM.toFixed(1)}, 100.0, id.x == 0u && ${!rays});
  airBegin();
  let span = pic_custom_vol_span(0u, hook, 0u, ray, eye, limitM, 0.5);
  var first = VolumePart(vec3f(0.0), vec3f(1.0), 0u);
  if (id.x == 2u && ${!rays}) { first = pic_custom_vol_go(0u, hook, 0u, 100.0, false); }
  let rest = pic_custom_vol_go(0u, hook, 0u, span.y, true);
  result[id.x * 2u] = vec4f(first.light + first.transmission * rest.light, span.y);
  result[id.x * 2u + 1u] = vec4f(first.transmission * rest.transmission, f32(airReading(2u)));
}`;
  return drawNative(probe, [composeUniformWords(packed, 0, 1), packed.views, packed.tileData, packed.primitives,
    new Float32Array(16), packed.surfaceHits, new Float32Array(12), packed.volumeStore, packed.skyStore, rays ?? new Float32Array(count * 2), new Float32Array(count * 8)],
  [count, 1], 2);
}
