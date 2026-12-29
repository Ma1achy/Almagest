/** The living ball as an optional part of the body trace (body/parts.ts). A scene without such a ball never asks for it. */
import { resolveWgslModule } from '../../gpu/wgsl-modules';
import type { TracePart } from '../parts';
import worldWgsl from '../../../shaders/photometric/body/living/world.wgsl?raw';
import shadeWgsl from '../../../shaders/photometric/body/living/shade.wgsl?raw';
import cloudReadWgsl from '../../../shaders/photometric/body/living/cloud-read.wgsl?raw';
import waterWgsl from '../../../shaders/photometric/body/living/water.wgsl?raw';
import wavesWgsl from '../../../shaders/photometric/body/living/waves.wgsl?raw';
import streamWgsl from '../../../shaders/photometric/body/living/stream.wgsl?raw';
import streamReadWgsl from '../../../shaders/photometric/body/living/stream-read.wgsl?raw';
import seaCommonWgsl from '../../../shaders/photometric/planet/sea-common.wgsl?raw';
import seaReadWgsl from '../../../shaders/photometric/planet/sea-read.wgsl?raw';
import rimsWgsl from '../../../shaders/photometric/body/living/rims.wgsl?raw';
import giantWgsl from '../../../shaders/photometric/body/living/giant.wgsl?raw';

export const LIVING_SOURCES = { 'body/living/rims.wgsl': rimsWgsl, 'body/living/world.wgsl': worldWgsl, 'body/living/shade.wgsl': shadeWgsl, 'body/living/cloud-read.wgsl': cloudReadWgsl, 'body/living/waves.wgsl': wavesWgsl, 'body/living/water.wgsl': waterWgsl, 'body/living/giant.wgsl': giantWgsl, 'body/living/stream.wgsl': streamWgsl, 'body/living/stream-read.wgsl': streamReadWgsl };
/** The wave passes' own readers, with their bindings as the trace's fourth group, and their table as a uniform: the trace has no storage buffer to spare. */
export const WIND_ROWS = 400;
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
export const livingPart: TracePart = { id: 'living', module: `${resolveWgslModule('body/living/world.wgsl', LIVING_SOURCES)}\n${seaText()}`, at: { surface: `if (b.id == living.body && r_px > LAND_PX) {
  let alive = life(b, id.xy, d, cos_t, select((cos_t - b.cos_a) * (cos_t + b.cos_a), (b.sin_a - sin_t) * (b.sin_a + sin_t), narrow), inside, r_px, pixel);
  light += through * alive.light;
  if (dist == 0.0) { dist = alive.dist; }
  through *= alive.through;
  continue;
}`, end: `textureStore(water_mirror, id.xy, vec4u(mirrored_word(), pack_light(mirrored.sky * view.omega / (len * len * len)), pack_light(mirrored.within * view.omega / (len * len * len)), mirrored_under()));` } };
