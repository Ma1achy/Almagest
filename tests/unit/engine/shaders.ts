/** Every shader text the engine puts together, whole, for tools/kinds/naga.mjs. */
import { KINDS } from '../../../src/kinds/index';
import { groundCode, joinCode, lightCode, mirrorCode, pointsCode, seeCode, shadeCode, spotsCode } from '../../../src/engine/surface/pipes';
import { matterCode } from '../../../src/engine/matter/compose';
import holeStarsWgsl from '../../../src/shaders/photometric/lens/stars.wgsl?raw';
import cullWgsl from '../../../src/shaders/photometric/tile-cull-count.wgsl?raw';
import { resolveShaderImports } from '../../../src/photometric/renderer';
import { withFlow } from '../../../src/photometric/volume/flow-wgsl';
import { bentStars } from '../../../src/photometric/lens/stars';
import { skyStandIn } from './sky-stand-in';
import { fillCode, marchCode } from '../../../src/photometric/body/hole/layer';
import { streamTexts } from '../../../src/photometric/body/living/stream';
import { mixes, smoky } from './trace-parts';
import { withFume } from '../../../src/photometric/body/fume';
import { layersCode, pictureCode, pointsCode as skyPoints, raysCode, sweepCode } from '../../../src/weather/march/sky';
import { blurCode, domeCode } from '../../../src/weather/march/dome';
import { frothCode } from '../../../src/photometric/body/living/foam';
import { towardCode } from '../../../src/weather/march/toward';
import { mapCodes } from '../../../src/weather/columns/maps';
import { bakeCode } from '../../../src/engine/matter/tiles';

export const shaders = (): Record<string, string> => ({
  'hole-gas': fillCode(), 'hole-march': marchCode(), 'hole-march-sky': marchCode(skyStandIn), 'hole-stars': `@group(0) @binding(0) var<uniform> star_bend: StarBend;\n@group(0) @binding(1) var<storage, read_write> stars: array<vec4f>;\n${holeStarsWgsl}\n@compute @workgroup_size(1) fn place(@builtin(global_invocation_id) g: vec3u) { let s = star_seen(stars[g.x].xyz, false); stars[g.x] = vec4f(s.at, s.gain); }`,
  'stars-placed': resolveShaderImports(cullWgsl), 'stars-placed-bent': bentStars(resolveShaderImports(cullWgsl)), 'stars-placed-bent-flows': bentStars(withFlow(resolveShaderImports(cullWgsl))),
  // naga asks for a return after a loop that only ends by returning; the browsers' compilers do not (body/land.wgsl, page_spot).
  ...Object.fromEntries(Object.entries({ ...mixes(), ...smoky() }).map(([name, code]) => [name, code.replace(/(fn page_spot\([\s\S]*?\n  \}\n)\}/, '$1  return PageSpot();\n}')])),
  matter: `${matterCode()}
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> seen: array<vec4f>;
@compute @workgroup_size(1) fn main() {
  let m = mat_at(0u, vec3f(0.0), vec3f(0.0, 0.0, 1.0), 0.01, Cause(0.0, 0.5, 1.0, 0.0));
  let s = matter_skin(m);
  seen[0] = vec4f(matter_sun(s, vec3f(0.0, 0.0, 1.0), 0.005, vec3f(0.0, 0.0, 1.0)) + matter_sky(s, vec3f(1.0), vec3f(0.0, 0.0, 1.0)) + matter_warm(s, 300.0), 1.0);
}`,
  'sea-froth': frothCode(), mirror: mirrorCode(), ground: groundCode(), join: joinCode(), 'join-points': joinCode(true), points: pointsCode(), 'points-draw': spotsCode(),
  'matter-tiles': bakeCode(), ...streamTexts(), ...mapCodes(), 'cloud-window-said': mapCodes(true)['cloud-window'], 'cloud-columns-said': mapCodes(true)['cloud-columns'], 'cloud-toward': towardCode(), 'cloud-field': skyPoints(), 'cloud-layers': layersCode(), 'cloud-sweep': sweepCode(), 'cloud-rays': raysCode(), 'cloud-picture': pictureCode(), 'cloud-dome': domeCode(), 'cloud-dome-blur': blurCode(), 'cloud-toward-towers': towardCode(true), 'cloud-field-towers': skyPoints(true), 'cloud-picture-towers': pictureCode(true), 'cloud-picture-shine': pictureCode(true, true), 'cloud-dome-towers': domeCode(true),
  ...smoky(), ...Object.fromEntries(KINDS.map(k => [`light-${k.id}-fume`, withFume(lightCode(k))])),
  ...Object.fromEntries(KINDS.flatMap(k => [[`see-${k.id}`, seeCode(k)], [`light-${k.id}`, lightCode(k)], [`shade-${k.id}`, shadeCode(k)]])),
});
