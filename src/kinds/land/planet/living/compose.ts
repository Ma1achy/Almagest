import latticeWgsl from '../../../../core/random/lattice.wgsl?raw';
import fresnelWgsl from '../../../../core/physics/light/fresnel.wgsl?raw';
import erfWgsl from '../../../../core/math/integration/erf.wgsl?raw';
import mirrorWgsl from '../../../../engine/render/waters/mirror.wgsl?raw';
import { broken } from '../../../../core/result';
import { resolveWgslModule } from '../../../../engine/render/gpu/wgsl-modules';
import type { TracePart } from '../../../../engine/render/worlds/trace-part.gpu';
import worldWgsl from './world.wgsl?raw';
import airLightWgsl from './air/light.wgsl?raw';
import puffsWgsl from './air/puffs.wgsl?raw';
import seaLightPartWgsl from './sea/light.wgsl?raw';
import groundLightWgsl from './ground/light.wgsl?raw';
import shadeWgsl from './shade.wgsl?raw';
import oldWeatherWgsl from './air/earth.wgsl?raw';
import oldWaterWgsl from './sea/reflection.wgsl?raw';
import oldFoamWgsl from './sea/lace.wgsl?raw';
import phaseWgsl from '../../../../engine/render/shaders/phase.wgsl?raw';
import cloudReadWgsl from './air/cloud-read.wgsl?raw';
import seaLightWgsl from './sea/surface.wgsl?raw';
import waterWgsl from './sea/water.wgsl?raw';
import wavesWgsl from './sea/waves.wgsl?raw';
import streamWgsl from './stream/index.wgsl?raw';
import streamReadWgsl from './stream/read.wgsl?raw';
import seaCommonWgsl from '../shaders/sea/common.wgsl?raw';
import seaReadWgsl from '../shaders/sea/read.wgsl?raw';
import rimsWgsl from './air/rims.wgsl?raw';
import giantWgsl from './giants/model.wgsl?raw';

export const LIVING_SOURCES = {
  'core/physics/light/fresnel.wgsl': fresnelWgsl,
  'core/math/integration/erf.wgsl': erfWgsl,
  'engine/render/waters/mirror.wgsl': mirrorWgsl,
  'kinds/land/planet/living/air/rims.wgsl': rimsWgsl,
  'kinds/land/planet/living/air/light.wgsl': airLightWgsl,
  'kinds/land/planet/living/air/puffs.wgsl': puffsWgsl,
  'kinds/land/planet/living/sea/light.wgsl': seaLightPartWgsl,
  'kinds/land/planet/living/ground/light.wgsl': groundLightWgsl,
  'kinds/land/planet/living/world.wgsl': worldWgsl,
  'kinds/land/planet/living/shade.wgsl': shadeWgsl,
  'kinds/land/planet/living/air/earth.wgsl': oldWeatherWgsl,
  'kinds/land/planet/living/sea/reflection.wgsl': oldWaterWgsl,
  'kinds/land/planet/living/air/cloud-read.wgsl': cloudReadWgsl,
  'kinds/land/planet/living/sea/waves.wgsl': wavesWgsl,
  'kinds/land/planet/living/sea/water.wgsl': waterWgsl,
  'kinds/land/planet/living/giants/model.wgsl': giantWgsl,
  'kinds/land/planet/living/stream/index.wgsl': streamWgsl,
  'kinds/land/planet/living/stream/read.wgsl': streamReadWgsl,
};
export const WIND_ROWS = 564;
export const FOAM_ROWS = { state: 244, levels: 250, water: 290, lace: 340 } as const;
const foamText = () => `${phaseWgsl}\n${oldFoamWgsl}
var<private> foam: FoamState;
fn foam_load() { let a = tab[${FOAM_ROWS.state}]; let b = tab[${FOAM_ROWS.state + 1}]; foam = FoamState(a.x, a.y, a.z, a.w, b.xy, b.z, b.w, tab[${FOAM_ROWS.state + 2}], tab[${FOAM_ROWS.state + 3}], tab[${FOAM_ROWS.state + 4}], tab[${FOAM_ROWS.state + 5}]); }
fn foam_level(k: u32) -> f32 { return tab[${FOAM_ROWS.levels}u + (k >> 2u)][k & 3u]; }
fn lace_level(k: u32) -> f32 { return tab[${FOAM_ROWS.lace}u + (k >> 2u)][k & 3u]; }
fn sea_row(k: u32) -> vec3f { return tab[${FOAM_ROWS.water}u + k].rgb; }
fn foam_square(q: u32) -> u32 { return 3u * u32(W.num.x) + 4u + q; }
fn foam_cell(q: u32, c: vec2i) -> vec2f { let i = vec2u(c); let v = textureLoad(t_waves, i & vec2u(255u), foam_square(4u * q + 2u * (i.y >> 8u) + (i.x >> 8u)), 0); return vec2f(v.x + v.z, v.y); }
fn lace_cell(z: u32, c: vec2i) -> vec3f {
  let i = vec2u(c); var v = vec4f(0.0); let side = 256u >> z;
  if (z <= 5u) { v = textureLoad(t_waves, i % side, foam_square(16u + 4u * (i.y / side) + i.x / side), z); } else { v = textureLoad(t_waves, i + vec2u(32u - (2048u >> z), 0u), foam_square(32u), 0); }
  let u = v.x + v.w; return vec3f(u, v.y + u * u, v.z);
}`;
function seaText(): string {
  const put = (s: string, a: string, b: string) => { if (!s.includes(a)) broken(`The sea's text has no "${a}"`); return s.replaceAll(a, b); };
  let c = put(seaCommonWgsl, '@group(0)', '@group(3)'), r = seaReadWgsl;
  c = put(c, 'var<storage, read> tab: array<f32>', `var<uniform> tab: array<vec4f, ${WIND_ROWS}>`);
  c = put(c, 'mix(tab[o], tab[o + 1u], x - f32(i))', 'mix(tab[o >> 2u][o & 3u], tab[(o + 1u) >> 2u][(o + 1u) & 3u], x - f32(i))');
  c = put(c, 'fn wind_at(', 'fn wind_of_pages(') + '\nfn wind_at(x: vec2f) -> Wind { return Wind(living.gusts.x, living.gusts.y, 0.0, living.gusts.zw); }';
  r = put(r, '@group(1) @binding(0)', '@group(3) @binding(5)'); r = put(r, '@group(1) @binding(1) var t_move:', '@group(3) @binding(6) var t_waves:');
  r = put(r, '@group(1) @binding(2) var t_slope: texture_2d_array<f32>;\n', ''); r = put(r, '@group(1) @binding(3) var t_spread: texture_2d_array<f32>;\n', '');
  r = put(r, 'textureSampleLevel(t_move,', 'textureSampleLevel(t_waves,');
  r = put(r, 'textureSampleGrad(t_slope, s_tile, uv, i,', 'textureSampleGrad(t_waves, s_tile, uv, i + u32(W.num.x),'); r = put(r, 'textureSampleGrad(t_spread, s_tile, uv, i,', 'textureSampleGrad(t_waves, s_tile, uv, i + 2u * u32(W.num.x),');
  return `${c}\n${r}`;
}
export const livingPart: TracePart = { id: 'living', shares: [latticeWgsl], module: `${resolveWgslModule('kinds/land/planet/living/world.wgsl', LIVING_SOURCES)}\n${seaLightWgsl}\n${seaText()}\n${foamText()}`, at: { surface: `if (b.id == living.body && r_px > LAND_PX) {
  let alive = life(b, id.xy, d, cos_t, select((cos_t - b.cos_a) * (cos_t + b.cos_a), (b.sin_a - sin_t) * (b.sin_a + sin_t), narrow), inside, r_px, pixel);
  light += through * alive.light;
  if (dist == 0.0) { dist = alive.dist; }
  through *= alive.through;
  continue;
}`, about_sent: 'if (u32(balls[living.body].land) == ground + 1u) { o += second * living.sand.rgb; }', end: `textureStore(water_mirror, id.xy, vec4u(mirrored_word(), pack_light(mirrored.sky * view.omega / (len * len * len)), pack_light(mirrored.within * view.omega / (len * len * len)), mirrored_under()));` } };
