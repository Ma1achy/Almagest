// What a painted page says lies there chooses the grain (kinds/planet/land/page/land.wgsl, painted_soil).
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import landWgsl from '../../../../../../src/kinds/planet/land/page/land.wgsl?raw';
import { DRY } from '../../../../../../src/kinds/planet/land/ground/relief';
import { LIVE } from '../../../../../../src/kinds/planet/living/ground/relief';

const fn = landWgsl.slice(landWgsl.indexOf('fn painted_soil('), landWgsl.indexOf('fn lie_on('));
const asked = (many: number) => {
  const out = new Float32Array(16);
  new WgslExec(new WgslParser().parse(`struct Soil { sent: vec3f }
struct Body { soils: array<Soil, 8> }
struct Lands { bodies: array<Body, 1> }
var<private> lands: Lands;
var<private> ground: u32;
@group(0) @binding(0) var<storage, read_write> out: array<f32>;
${fn}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { ground = 0u; for (var i = 0u; i < ${many}u; i++) { lands.bodies[0].soils[i].sent = vec3f(0.1); } out[id.x] = f32(painted_soil(id.x)); }`)).dispatchWorkgroups('main', [16, 1, 1], { 0: { 0: out } });
  return [...out];
};
it('gives snow, leaves, sand and rock their own rows on a living world, and loose soil to all else', () => {
  const live = asked(LIVE.length), name = (way: number) => LIVE[live[way]!];
  expect([2, 6, 7, 10, 11, 12].map(name)).toEqual(['snow', 'leaves', 'leaves', 'leaves', 'dark sand', 'basalt']);
  for (const way of [0, 1, 3, 4, 5, 8, 9, 13, 14, 15]) expect(name(way), String(way)).toBe('stained soil');
});
it('names no soil that a dry world does not have', () => { for (const s of asked(DRY.length)) expect(s).toBeLessThan(DRY.length); });
