/** Every shader text the engine puts together, whole, for tools/kinds/naga.mjs. */
import { KINDS } from '../../../src/kinds/index';
import { groundCode, joinCode, lightCode, looseCode, looseDrawCode, mirrorCode, panesCode, pointsCode, seeCode, shadeCode, spotsCode } from '../../../src/engine/surface/pipes';
import { matterCode } from '../../../src/engine/matter/compose';
import curvesWgsl from '../../../src/shaders/photometric/body/curves.wgsl?raw';
import threadsWgsl from '../../../src/shaders/photometric/body/threads.wgsl?raw';
import threadsKeepWgsl from '../../../src/shaders/photometric/body/threads-keep.wgsl?raw';
import holeStarsWgsl from '../../../src/shaders/photometric/lens/stars.wgsl?raw';
import cullWgsl from '../../../src/shaders/photometric/tile-cull-count.wgsl?raw';
import { resolveShaderImports } from '../../../src/photometric/renderer';
import { withFlow } from '../../../src/photometric/volume/flow-wgsl';
import { MARCH_WGSL } from '../../../src/photometric/volume/march-wgsl';
import { VT_MARCH_WGSL } from '../../../src/photometric/volume/fill';
import { lightLayers } from '../../../src/photometric/light-layers';
import { STUDY_HOST_WGSL, withStudy } from '../../../src/photometric/study/study-wgsl';
import { PLANETARY_BUILD_WGSL } from '../../../src/photometric/study/planetary-make';
import { NET_BUILD_WGSL } from '../../../src/photometric/study/net';
import { bentStars } from '../../../src/photometric/lens/stars';
import { skyStandIn } from './sky-stand-in';
import { fillCode, marchCode } from '../../../src/photometric/body/hole/layer';
import cellWgsl from '../../../src/small/cell.wgsl?raw';
import { streamTexts } from '../../../src/photometric/body/living/stream';
import { mixes, smoky } from './trace-parts';
import { withFume } from '../../../src/photometric/body/fume';
import { layersCode, pictureCode, pointsCode as skyPoints, raysCode, sweepCode } from '../../../src/weather/march/sky';
import { blurCode, domeCode } from '../../../src/weather/march/dome';
import { frothCode } from '../../../src/photometric/body/living/foam';
import { towardCode } from '../../../src/weather/march/toward';
import { mapCodes } from '../../../src/weather/columns/maps';
import { viewCode } from '../../../src/photometric/lens/view';
import { birthMarchCode } from '../../../src/photometric/body/birth/layer';
import { boiledCode } from '../../../src/photometric/body/birth/boiled';
import { beltsCode } from '../../../src/photometric/body/birth/belts';
import { bakeCode } from '../../../src/engine/matter/tiles';
import sunviewMakeWgsl from '../../../src/shaders/photometric/body/sunview-make.wgsl?raw';
import { sunviewPart, withVeil } from '../../../src/photometric/body/sunview';
import { bodyTraceCode } from '../../../src/photometric/body/pass';
import firstLightWgsl from '../../../src/shaders/photometric/first-light.wgsl?raw';
import { petrovaThreads, sparkDrawCode, veilDrawCode } from '../../../src/photometric/gpu/petrova';
import petrovaPointsWgsl from '../../../src/shaders/photometric/petrova-points.wgsl?raw';
import { cellsCode, swarmCode } from '../../../src/photometric/body/cells';
import { matNearCode } from '../../../src/photometric/body/mat-near';
import { matBakeCode } from '../../../src/photometric/body/mat';
import petrovaSparksWgsl from '../../../src/shaders/photometric/petrova-sparks.wgsl?raw';
import petrovaVeilWgsl from '../../../src/shaders/photometric/petrova-veil.wgsl?raw';
import petrovaStarsWgsl from '../../../src/shaders/photometric/petrova-stars.wgsl?raw';
import petrovaLookWgsl from '../../../src/shaders/photometric/petrova-look.wgsl?raw';
import earlyWebWgsl from '../../../src/shaders/photometric/early-web.wgsl?raw';
import earlyStampsWgsl from '../../../src/shaders/photometric/early-stamps.wgsl?raw';
import firstGasWgsl from '../../../src/shaders/photometric/first-gas.wgsl?raw';

/** naga asks for a return after a loop that only ends by returning; the browsers' compilers do not (body/land.wgsl, page_spot). */
const returned = (code: string) => code.replace(/(fn page_spot\([\s\S]*?\n  \}\n)\}/, '$1  return PageSpot();\n}');
const sunView = (veil?: string) => returned(`${bodyTraceCode([sunviewPart])}\n${veil ? withVeil(sunviewMakeWgsl, veil) : sunviewMakeWgsl}`);

/** The march as the renderer puts it together, with a studied nebula of each kind (photometric/study/). */
const march = () => resolveShaderImports(MARCH_WGSL.replace('// #import ./volume/vt-sample.wgsl', `// #import ./dust-field.wgsl\n${VT_MARCH_WGSL}`));
export const studies = (): Record<string, string> => ({
  ...Object.fromEntries((['debris', 'planetary', 'net', 'edge'] as const).map(k => [`study-${k}`, withStudy(march(), STUDY_HOST_WGSL, k)])),
  'study-net-layers': lightLayers(withStudy(march(), STUDY_HOST_WGSL, 'net'), 3), 'study-planetary-build': PLANETARY_BUILD_WGSL, 'study-net-build': NET_BUILD_WGSL,
});

export const shaders = (): Record<string, string> => ({
  'birth-march': birthMarchCode(), 'birth-boiled': boiledCode(), 'birth-belts': beltsCode(),
  'star-threads': `${curvesWgsl}\n${threadsWgsl}`, 'star-threads-kept': threadsKeepWgsl,
  'hole-gas': fillCode(), 'hole-march': marchCode(), 'hole-march-sky': marchCode(skyStandIn), 'hole-march-fed': marchCode(skyStandIn, true, true), 'hole-march-fed-store': marchCode('', false, true), 'hole-stars': `@group(0) @binding(0) var<uniform> star_bend: StarBend;\n@group(0) @binding(1) var<storage, read_write> stars: array<vec4f>;\n${holeStarsWgsl}\n@compute @workgroup_size(1) fn place(@builtin(global_invocation_id) g: vec3u) { let s = star_seen(stars[g.x].xyz, false); stars[g.x] = vec4f(s.at, s.gain); }`,
  'stars-placed': resolveShaderImports(cullWgsl), 'stars-placed-bent': bentStars(resolveShaderImports(cullWgsl)), 'stars-placed-bent-flows': bentStars(withFlow(resolveShaderImports(cullWgsl))),
  ...Object.fromEntries(Object.entries({ ...mixes(), ...smoky() }).map(([name, code]) => [name, returned(code)])),
  'sun-view': sunView(), 'sun-view-veil': sunView('fn veil_on(body: u32, o: vec3f, way: vec3f, w0: f32, w1: f32) -> vec3f { return vec3f(1.0, w0, w1); }'),
  matter: `${matterCode()}
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> seen: array<vec4f>;
@compute @workgroup_size(1) fn main() {
  let m = mat_at(0u, vec3f(0.0), vec3f(0.0, 0.0, 1.0), 0.01, Cause(0.0, 0.5, 1.0, 0.0));
  let s = matter_skin(m);
  seen[0] = vec4f(matter_sun(s, vec3f(0.0, 0.0, 1.0), 0.005, vec3f(0.0, 0.0, 1.0)) + matter_sky(s, vec3f(1.0), vec3f(0.0, 0.0, 1.0)) + matter_warm(s, 300.0), 1.0);
}`,
  ...Object.fromEntries((['path', 'cluster', 'flight', 'warp', 'fall', 'space'] as const).map(k => [`bent-${k}`, viewCode(k, skyStandIn)])),
  'small-cell': cellWgsl, 'star-life-cells': cellsCode, 'star-life-swarms': swarmCode,
  ...studies(),
  'sea-froth': frothCode(), mirror: mirrorCode(), 'mirror-panes': mirrorCode(true), panes: panesCode(), ground: groundCode(), join: joinCode(), 'join-points': joinCode(true), points: pointsCode(), 'points-draw': spotsCode(), loose: looseCode(), 'loose-draw': looseDrawCode(),
  'matter-tiles': bakeCode(), 'early-first-light': firstLightWgsl, 'early-web': earlyWebWgsl, 'petrova-points': petrovaPointsWgsl, 'petrova-strands': petrovaThreads, 'petrova-look': petrovaLookWgsl, 'petrova-stars': petrovaStarsWgsl, 'petrova-veil': petrovaVeilWgsl, 'petrova-sparks': petrovaSparksWgsl, 'petrova-spark-draw': sparkDrawCode, 'petrova-veil-draw': veilDrawCode, 'mat-bake': matBakeCode, 'mat-near-bake': matNearCode, 'early-stamps': earlyStampsWgsl, 'early-first-gas': firstGasWgsl, ...streamTexts(), ...mapCodes(), 'cloud-toward': towardCode(), 'cloud-field': skyPoints(), 'cloud-layers': layersCode(), 'cloud-sweep': sweepCode(), 'cloud-rays': raysCode(), 'cloud-picture': pictureCode(), 'cloud-dome': domeCode(), 'cloud-dome-blur': blurCode(),
  ...Object.fromEntries(KINDS.map(k => [`light-${k.id}-fume`, withFume(lightCode(k))])),
  ...Object.fromEntries(KINDS.flatMap(k => [[`see-${k.id}`, seeCode(k)], [`light-${k.id}`, lightCode(k)], [`shade-${k.id}`, shadeCode(k)]])),
});
