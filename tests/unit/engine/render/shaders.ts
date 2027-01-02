import ratioWgsl from '../../../../src/core/physics/light/emission/ratio.wgsl?raw';
import radiationWgsl from '../../../../src/core/physics/light/planck.gen.wgsl?raw';
import fresnelWgsl from '../../../../src/core/physics/light/fresnel.wgsl?raw';
import erfWgsl from '../../../../src/core/math/integration/erf.wgsl?raw';
import { heatCode } from '../../../../src/engine/render/camera/senses/samples';
import { matterCode } from '../../../../src/engine/render/matter/compose';
import curvesWgsl from '../../../../src/kinds/cosmos/star/corona/curves.wgsl?raw';
import threadsWgsl from '../../../../src/kinds/cosmos/star/corona/threads/pass.wgsl?raw';
import threadsKeepWgsl from '../../../../src/kinds/cosmos/star/corona/threads/keep.wgsl?raw';
import holeStarsWgsl from '../../../../src/engine/render/light/lens/sky/stars.wgsl?raw';
import { STUDY_HOST_WGSL, withStudy } from '../../../../src/engine/render/nebulae/wgsl';
import { PLANETARY_BUILD_WGSL } from '../../../../src/engine/render/nebulae/planetary/grids';
import { NET_BUILD_WGSL } from '../../../../src/engine/render/nebulae/net/channels';
import { skyStandIn } from './sky-stand-in';
import rayStepWgsl from '../../../../src/core/math/integration/ray-step.wgsl?raw';
import cellWgsl from '../../../../src/kinds/life/microscopic/cell.wgsl?raw';
import srgbWgsl from '../../../../src/engine/render/shaders/srgb.wgsl?raw';
import numbersWgsl from '../../../../src/core/math/numbers.wgsl?raw';
import sandWgsl from '../../../../src/kinds/life/microscopic/ground/sand.wgsl?raw';
import filmWgsl from '../../../../src/kinds/life/microscopic/view/film.wgsl?raw';
import swarmWgsl from '../../../../src/kinds/life/microscopic/cell/swarm.wgsl?raw';
import hideWgsl from '../../../../src/kinds/life/microscopic/tissues/skin.wgsl?raw';
import zWgsl from '../../../../src/kinds/life/microscopic/tissues/geometry.wgsl?raw';
import { layersCode, pictureCode, pointsCode as skyPoints, sweepCode } from '../../../../src/kinds/land/weather/march/sky';
import { blurCode, domeCode } from '../../../../src/kinds/land/weather/march/dome';
import { towardCode } from '../../../../src/kinds/land/weather/march/fill';
import { mapCodes } from '../../../../src/kinds/land/weather/columns/windows';
import { viewCode } from '../../../../src/engine/render/light/lens/view-rows';
import { boiledCode } from '../../../../src/kinds/cosmos/birth-disc/belts/boiled';
import { fieldCode } from '../../../../src/kinds/cosmos/birth-disc/belts/rows';
import { beltsCode } from '../../../../src/kinds/cosmos/birth-disc/belts';
import { bakeCode } from '../../../../src/engine/render/matter/surface/tiles';
import { waterCode } from '../../../../src/engine/render/waters/pass.gpu';
import firstLightWgsl from '../../../../src/kinds/cosmos/primordial/background/first-light.wgsl?raw';
import earlyWebWgsl from '../../../../src/kinds/cosmos/primordial/web/pass.wgsl?raw';
import earlyDarkWgsl from '../../../../src/kinds/cosmos/primordial/web/dark.wgsl?raw';
import earlyStampsWgsl from '../../../../src/kinds/cosmos/primordial/web/stamps.wgsl?raw';
import { drawnShader } from '../../../../src/engine/render/drawn/records';
import { galaxyPart } from '../../../../src/engine/render/volume/galaxies/part';
import { gatherCode, meterCode, pyramidCode, toneCode } from '../../../../src/engine/render/camera/developed/code';
import { giantPart } from '../../../../src/kinds/land/planet/giants/globe/part';
import { airPart } from '../../../../src/engine/render/volume/air/part';
import { waterPart } from '../../../../src/engine/render/waters/part';
import { sheetBuildCode } from '../../../../src/engine/render/volume/nebulae/sheet-job';
import { volumeCode, volumeSweepCode } from '../../../../src/engine/render/volume/march/shader';
import remnantMedium from '../../../../src/engine/render/volume/march/remnant.wgsl?raw';
import { composeCode } from '../../../../src/engine/render/picture/shader-code';
import leakSource from '../../../../src/engine/render/film/instant/leak.wgsl?raw';
import instantSource from '../../../../src/engine/render/film/shaders/instant.wgsl?raw';
import { flat } from '../../../../src/engine/render/debug-picture/code';
import rowsCode from '../../../../src/engine/render/views/rows.wgsl?raw';
import paintCode from '../../../../src/engine/render/views/paint.wgsl?raw';
import censusCode from '../../../../src/engine/render/views/census.wgsl?raw';
import { petrovaShaders } from '../../../../src/engine/render/star-life/shaders';
import { hitsCode, marchCode } from '../../../../src/kinds/cosmos/black-hole/picture/code';
import { starComposeCode, starFamilies } from '../../../../src/kinds/cosmos/star/picture/shader-code';
import { cloudSweepCode, cloudVolumeCode } from '../../../../src/engine/render/volume/clouds/volume';
import { sheetCode } from '../../../../src/engine/render/ground/sheet-code';
import latticeWgsl from '../../../../src/core/random/lattice.wgsl?raw';
import gasMaps from '../../../../src/makers/cosmos/galaxy/physics/dust/gas/grid/maps.wgsl?raw';
import { carryCode as carriedCode } from '../../../../src/engine/render/light/carried/pass.gpu';
import acceptedGasMaps from '../../../../src/makers/cosmos/galaxy/generator/gas/maps.wgsl?raw';

const laws = import.meta.glob<string>('../../../../src/makers/land/terrain/patterns/chip/*.gen.wgsl', { query: '?raw', import: 'default', eager: true });

export const plainMarch = ['prims_begin', 'prim_glow', 'prim_near', 'neb_light'].map(mark => `// #place ${mark}\n\n`).join('');
export const studies = (): Record<string, string> => ({
  ...Object.fromEntries((['debris', 'planetary', 'net', 'edge'] as const).map(k => [`study-${k}`, withStudy(plainMarch, STUDY_HOST_WGSL, k)])),
  'study-planetary-build': PLANETARY_BUILD_WGSL, 'study-net-build': NET_BUILD_WGSL,
});

export const shaders = (): Record<string, string> => ({
  ...Object.fromEntries(Object.entries(petrovaShaders()).map(([name, code]) => [`petrova-${name}`, code])),
  ...Object.fromEntries(Object.entries(laws).map(([path, text]) => [`ground-sheet-${path.slice(path.lastIndexOf('/') + 1, -'.gen.wgsl'.length)}`, sheetCode(text)])),
  ...Object.fromEntries(Array.from({ length: 12 }, (_, bit) => starFamilies(1 << bit)).filter(families => families.length).map(families => [`star-of-${families.join('-')}`, starComposeCode(families)])),
  'star-of-none': starComposeCode([]), 'hole-march': marchCode(false), 'hole-march-fed': marchCode(true), 'hole-hits': hitsCode(),
  'volume-clouds': cloudVolumeCode(), 'volume-clouds-sweep': cloudSweepCode(), 'light-fill-galaxies': galaxyPart.fill!.modules.join('\n'),
  ...Object.fromEntries((['cells', 'marks', 'page'] as const).map(k => [`drawn-${k}`, drawnShader(k)])), 'light-compose': composeCode([]),
  'light-compose-galaxies': composeCode([galaxyPart]), 'look-gather': gatherCode(), 'look-meter': meterCode(), 'look-pyramid': pyramidCode(), 'look-tone': toneCode(), 'light-compose-air': composeCode([airPart], 'body'), 'light-compose-giants': composeCode([giantPart], 'body'), 'light-compose-waters': composeCode([airPart, waterPart], 'body'), 'light-measure-galaxies': galaxyPart.measure!.modules.join('\n'), 'nebula-shell': sheetBuildCode(),
  'volume-remnant': volumeCode(remnantMedium), 'volume-remnant-sweep': volumeSweepCode(remnantMedium),
  'film-leak': leakSource, 'film-instant': instantSource, 'look-rows': flat + rowsCode, 'look-census': flat + rowsCode + censusCode, 'look-paint': paintCode, 'gas-maps': latticeWgsl + gasMaps, 'gas-maps-accepted': acceptedGasMaps,
  'birth-boiled': boiledCode(), 'birth-belts': beltsCode(), 'birth-field': fieldCode(),
  'star-threads': `${erfWgsl}\n${curvesWgsl}\n${threadsWgsl}`, 'star-threads-kept': threadsKeepWgsl,
  'hole-stars': `@group(0) @binding(0) var<uniform> star_bend: StarBend;\n@group(0) @binding(1) var<storage, read_write> stars: array<vec4f>;\n${holeStarsWgsl}\n@compute @workgroup_size(1) fn place(@builtin(global_invocation_id) g: vec3u) { let s = star_seen(stars[g.x].xyz, false); stars[g.x] = vec4f(s.at, s.gain); }`,
  matter: `${matterCode()}
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read_write> seen: array<vec4f>;
@compute @workgroup_size(1) fn main() {
  let m = mat_at(0u, vec3f(0.0), vec3f(0.0, 0.0, 1.0), 0.01, Cause(0.0, 0.5, 1.0, 0.0));
  let s = matter_skin(m);
  seen[0] = vec4f(matter_sun(s, vec3f(0.0, 0.0, 1.0), 0.005, vec3f(0.0, 0.0, 1.0)) + matter_sky(s, vec3f(1.0), vec3f(0.0, 0.0, 1.0)) + matter_warm(s, 300.0), 1.0);
}`,
  ...Object.fromEntries((['path', 'cluster', 'flight', 'warp', 'fall', 'space'] as const).map(k => [`bent-${k}`, viewCode(k, skyStandIn)])),
  'small-cell': srgbWgsl + rayStepWgsl + zWgsl + cellWgsl,
  'small-sand': srgbWgsl + rayStepWgsl + zWgsl + filmWgsl + fresnelWgsl + numbersWgsl + sandWgsl,
  'small-hide': srgbWgsl + rayStepWgsl + zWgsl + filmWgsl + fresnelWgsl + radiationWgsl + ratioWgsl + numbersWgsl + hideWgsl,
  'small-swarm': swarmWgsl,
  'study-planetary-build': PLANETARY_BUILD_WGSL, 'study-net-build': NET_BUILD_WGSL,
  warmth: heatCode, 'carried-whole': carriedCode('whole'), 'carried-look': carriedCode('look'),
  'matter-tiles': bakeCode(), water: waterCode(), 'early-first-light': firstLightWgsl, 'early-web': srgbWgsl + numbersWgsl + earlyWebWgsl, 'early-stamps': earlyStampsWgsl, 'early-dark': numbersWgsl + earlyDarkWgsl, ...mapCodes(), 'cloud-toward': towardCode(), 'cloud-field': skyPoints(), 'cloud-layers': layersCode(), 'cloud-sweep': sweepCode(), 'cloud-picture': pictureCode(), 'cloud-dome': domeCode(), 'cloud-dome-blur': blurCode(),
});

/** The calls that take their shader from a variable, and the compiled texts that it can hold. */
export const throughVariables: Readonly<Record<string, readonly string[]>> = {
  'app/measure/capture/screen-stamp.gpu.ts stampCode(dot)': ['app/measure/capture/screen-stamp.gpu.ts stampCode'],
  'engine/render/balls/host.gpu.ts text': ['engine/render/balls/host.gpu.ts ballsCode', 'engine/render/balls/host.gpu.ts ballsLookCode'],
  'engine/render/camera/developed/chain.gpu.ts code': ['look-gather', 'look-meter', 'look-pyramid', 'look-tone'],
  'engine/render/camera/lens/eye/senses.gpu.ts code': ['engine/render/camera/lens/eye/shaders.ts eyeRetinaCode', 'engine/render/camera/lens/eye/shaders.ts eyeResponseCode'],
  'engine/render/drawn/paint/pipelines.gpu.ts drawnShader(f)': ['drawn-cells', 'drawn-marks', 'drawn-page'],
  'engine/render/ground/sheet.gpu.ts sheetCode(text.value)': Object.keys(laws).map(path => `ground-sheet-${path.slice(path.lastIndexOf('/') + 1, -'.gen.wgsl'.length)}`),
  'engine/render/light/carried/pass.gpu.ts carryCode(kind)': ['carried-whole', 'carried-look'],
  'engine/render/light/lens/view/layer.gpu.ts viewCode(kind, sky)': ['bent-path', 'bent-cluster', 'bent-flight', 'bent-warp', 'bent-fall', 'bent-space'],
  'engine/render/matter/surface/picture.gpu.ts code(ground)': ['ground-far-soil', 'ground-plain', 'ground-flat', 'ground-flat-soil', 'ground-read-soil', 'ground-sky'],
  "engine/render/picture/screen.gpu.ts modules.join('\\n')": ['light-measure-galaxies'],
  "engine/render/picture/screen.gpu.ts composeCode(parts, 'body')": ['light-compose-air', 'light-compose-giants', 'light-compose-waters'],
  "engine/render/picture/volume-fills.gpu.ts fill.modules.join('\\n')": ['light-fill-galaxies'],
  ...Object.fromEntries(Object.keys(petrovaShaders()).filter(name => name !== 'tone').map(name => [`engine/render/star-life/petrova.gpu.ts code.${name}`, [`petrova-${name}`]])),
  'engine/render/things/hits/pass.gpu.ts code': ['thing-hits', 'thing-looks'],
  'engine/render/things/mist/pass.gpu.ts code': ['engine/render/things/mist/pass.gpu.ts mistCode', 'mist-look'],
  'engine/render/things/pipes.gpu.ts code': ['thing-tree', 'thing-herb'],
  'engine/render/views/ground/readings.gpu.ts code()': ['ground-readings', 'ground-shaded-by'],
  'engine/render/volume/march/picture.gpu.ts volumeCode(mediumWgsl, skyGiverWgsl)': ['volume-clouds', 'volume-remnant'],
  'engine/render/volume/march/picture.gpu.ts volumeSweepCode(mediumWgsl, skyGiverWgsl)': ['volume-clouds-sweep', 'volume-remnant-sweep'],
  'kinds/cosmos/black-hole/picture/host.gpu.ts code': ['hole-march', 'hole-march-fed', 'hole-hits'],
  'kinds/cosmos/primordial/picture.gpu.ts spec.code()': ['slab', 'foreground', 'youngGalaxy', 'gasClouds', 'develop'].map(name => `kinds/cosmos/primordial/shaders/code.ts ${name}ShaderCode`),
  'kinds/cosmos/primordial/web/pass.gpu.ts flat ? numbersWgsl + darkWgsl : stampWgsl': ['early-dark', 'early-stamps'],
  'kinds/cosmos/star/picture/host.gpu.ts starComposeCode(families)': ['star-of-none', 'star-of-sun'],
  'kinds/land/weather/columns/maps.gpu.ts code': ['cloud-window', 'cloud-columns', 'cloud-finish', 'cloud-wide'],
  'kinds/land/weather/march/dome/maker.gpu.ts code': ['cloud-dome', 'cloud-dome-blur'],
};
