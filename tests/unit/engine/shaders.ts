/** Every shader text the engine puts together, whole, for tools/kinds/naga.mjs. */
import { KINDS } from '../../../src/kinds/index';
import { groundCode, joinCode, lightCode, seeCode, shadeCode } from '../../../src/engine/surface/pipes';
import { matterCode } from '../../../src/engine/matter/compose';
import { skyStandIn } from './sky-stand-in';
import { fillCode, marchCode } from '../../../src/photometric/body/hole/layer';
import { mixes } from './trace-parts';

export const shaders = (): Record<string, string> => ({
  'hole-gas': fillCode(), 'hole-march': marchCode(), 'hole-march-sky': marchCode(skyStandIn),
  // naga asks for a return after a loop that only ends by returning; the browsers' compilers do not (body/land.wgsl, page_spot).
  ...Object.fromEntries(Object.entries(mixes()).map(([name, code]) => [name, code.replace(/(fn page_spot\([\s\S]*?\n  \}\n)\}/, '$1  return PageSpot();\n}')])),
  matter: `${matterCode()}
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> seen: array<vec4f>;
@compute @workgroup_size(1) fn main() {
  let m = mat_at(0u, vec3f(0.0), vec3f(0.0, 0.0, 1.0), 0.01, Cause(0.0, 0.5, 1.0, 0.0));
  let s = matter_skin(m);
  seen[0] = vec4f(matter_sun(s, vec3f(0.0, 0.0, 1.0), 0.005, vec3f(0.0, 0.0, 1.0)) + matter_sky(s, vec3f(1.0), vec3f(0.0, 0.0, 1.0)) + matter_warm(s, 300.0), 1.0);
}`,
  ground: groundCode(), join: joinCode(),
  ...Object.fromEntries(KINDS.flatMap(k => [[`see-${k.id}`, seeCode(k)], [`light-${k.id}`, lightCode(k)], [`shade-${k.id}`, shadeCode(k)]])),
});
