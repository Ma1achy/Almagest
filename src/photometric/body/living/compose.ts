/** The living ball as an optional part of the body trace (body/parts.ts). A scene without such a ball never asks for it. */
import { resolveWgslModule } from '../../gpu/wgsl-modules';
import type { TracePart } from '../parts';
import worldWgsl from '../../../shaders/photometric/body/living/world.wgsl?raw';
import shadeWgsl from '../../../shaders/photometric/body/living/shade.wgsl?raw';
import oldWeatherWgsl from '../../../shaders/photometric/body/living/old-weather.wgsl?raw';
import oldWaterWgsl from '../../../shaders/photometric/body/living/old-water.wgsl?raw';
import oldFoamWgsl from '../../../shaders/photometric/body/living/old-foam.wgsl?raw';
import cloudReadWgsl from '../../../shaders/photometric/body/living/cloud-read.wgsl?raw';
import seaLightWgsl from '../../../shaders/photometric/body/sea.wgsl?raw';
import waterWgsl from '../../../shaders/photometric/body/living/water.wgsl?raw';
import wavesWgsl from '../../../shaders/photometric/body/living/waves.wgsl?raw';
import streamWgsl from '../../../shaders/photometric/body/living/stream.wgsl?raw';
import streamReadWgsl from '../../../shaders/photometric/body/living/stream-read.wgsl?raw';
import seaCommonWgsl from '../../../shaders/photometric/planet/sea-common.wgsl?raw';
import seaReadWgsl from '../../../shaders/photometric/planet/sea-read.wgsl?raw';
import rimsWgsl from '../../../shaders/photometric/body/living/rims.wgsl?raw';
import giantWgsl from '../../../shaders/photometric/body/living/giant.wgsl?raw';

export const LIVING_SOURCES = { 'body/living/rims.wgsl': rimsWgsl, 'body/living/world.wgsl': worldWgsl, 'body/living/shade.wgsl': shadeWgsl, 'body/living/old-weather.wgsl': oldWeatherWgsl, 'body/living/old-water.wgsl': oldWaterWgsl, 'body/living/cloud-read.wgsl': cloudReadWgsl, 'body/living/waves.wgsl': wavesWgsl, 'body/living/water.wgsl': waterWgsl, 'body/living/giant.wgsl': giantWgsl, 'body/living/stream.wgsl': streamWgsl, 'body/living/stream-read.wgsl': streamReadWgsl };
/** The wave passes' own readers, with their bindings as the trace's fourth group, and their table as a uniform: the trace has no storage buffer to spare. */
export const WIND_ROWS = 564;
/** Rows of that table after the winds: the state of the old sea's foam (old-foam.wgsl `FoamState`), its levels, the light of its water, the levels of its lace. */
export const FOAM_ROWS = { state: 244, levels: 250, water: 290, lace: 340 } as const;
/** Where that file finds its pages: squares behind the waves (foam.ts, sea-maker/plan.ts `sheet`), four of 256 a page, then the lace. */
const foamText = () => `${oldFoamWgsl}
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
  const put = (s: string, a: string, b: string) => { if (!s.includes(a)) throw new Error(`The sea's text has no "${a}"`); return s.replaceAll(a, b); };
  let c = put(seaCommonWgsl, '@group(0)', '@group(3)'), r = seaReadWgsl;
  c = put(c, 'var<storage, read> tab: array<f32>', `var<uniform> tab: array<vec4f, ${WIND_ROWS}>`);
  c = put(c, 'mix(tab[o], tab[o + 1u], x - f32(i))', 'mix(tab[o >> 2u][o & 3u], tab[(o + 1u) >> 2u][(o + 1u) & 3u], x - f32(i))');
  // One wind for the plane below the eye: it comes in the planet's own numbers, and the wind's texture is not bound.
  c = put(c, 'fn wind_at(', 'fn wind_of_pages(') + '\nfn wind_at(x: vec2f) -> Wind { return Wind(living.gusts.x, living.gusts.y, 0.0, living.gusts.zw); }';
  // The three planes of a band lie in one array: movement, slopes, spreads, each for all bands. One texture of the trace instead of three.
  r = put(r, '@group(1) @binding(0)', '@group(3) @binding(5)'); r = put(r, '@group(1) @binding(1) var t_move:', '@group(3) @binding(6) var t_waves:');
  r = put(r, '@group(1) @binding(2) var t_slope: texture_2d_array<f32>;\n', ''); r = put(r, '@group(1) @binding(3) var t_spread: texture_2d_array<f32>;\n', '');
  r = put(r, 'textureSampleLevel(t_move,', 'textureSampleLevel(t_waves,');
  r = put(r, 'textureSampleGrad(t_slope, s_tile, uv, i,', 'textureSampleGrad(t_waves, s_tile, uv, i + u32(W.num.x),'); r = put(r, 'textureSampleGrad(t_spread, s_tile, uv, i,', 'textureSampleGrad(t_waves, s_tile, uv, i + 2u * u32(W.num.x),');
  return `${c}\n${r}`;
}
/** A living ball drawn whole, its air and clouds with it, in place of the trace's own ground, air and plain sphere. */
export const livingPart: TracePart = { id: 'living', module: `${resolveWgslModule('body/living/world.wgsl', LIVING_SOURCES)}\n${seaLightWgsl}\n${seaText()}\n${foamText()}`, at: { surface: `if (b.id == living.body && r_px > LAND_PX) {
  let alive = life(b, id.xy, d, cos_t, select((cos_t - b.cos_a) * (cos_t + b.cos_a), (b.sin_a - sin_t) * (b.sin_a + sin_t), narrow), inside, r_px, pixel);
  light += through * alive.light;
  if (dist == 0.0) { dist = alive.dist; }
  through *= alive.through;
  continue;
}`, about_sent: 'if (u32(balls[living.body].land) == ground + 1u) { o += second * living.sand.rgb; }', end: `textureStore(water_mirror, id.xy, vec4u(mirrored_word(), pack_light(mirrored.sky * view.omega / (len * len * len)), pack_light(mirrored.within * view.omega / (len * len * len)), mirrored_under()));` } };
