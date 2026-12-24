/** The trace with a living ball in it: the text of body/trace.wgsl, unchanged, with one line put in and the living parts after it. A scene without such a ball never asks for this. */
import { resolveWgslModule } from '../../gpu/wgsl-modules';
import worldWgsl from '../../../shaders/photometric/body/living/world.wgsl?raw';
import shadeWgsl from '../../../shaders/photometric/body/living/shade.wgsl?raw';
import cloudReadWgsl from '../../../shaders/photometric/body/living/cloud-read.wgsl?raw';
import wavesWgsl from '../../../shaders/photometric/body/living/waves.wgsl?raw';
import seaCommonWgsl from '../../../shaders/photometric/planet/sea-common.wgsl?raw';
import seaReadWgsl from '../../../shaders/photometric/planet/sea-read.wgsl?raw';
import giantWgsl from '../../../shaders/photometric/body/living/giant.wgsl?raw';

export const LIVING_SOURCES = { 'body/living/world.wgsl': worldWgsl, 'body/living/shade.wgsl': shadeWgsl, 'body/living/cloud-read.wgsl': cloudReadWgsl, 'body/living/waves.wgsl': wavesWgsl, 'body/living/giant.wgsl': giantWgsl };
/** Where a ball that is large enough for its ground is taken up. If the trace changes there, this fails aloud and a test does so first. */
export const BEFORE = '    if (b.land > 0.5 && r_px > LAND_PX) {\n';
const LINE = `    if (b.id == living.body && r_px > LAND_PX) {
      let alive = life(b, id.xy, d, cos_t, select((cos_t - b.cos_a) * (cos_t + b.cos_a), (b.sin_a - sin_t) * (b.sin_a + sin_t), narrow), inside, r_px, pixel);
      light += through * alive.light;
      if (dist == 0.0) { dist = alive.dist; }
      through *= alive.through;
      continue;
    }
`;
/** The wave passes' own readers, with their bindings as the trace's fourth group, and their table as a uniform: the trace has no storage buffer to spare. */
export const WIND_ROWS = 400;
function seaText(): string {
  const put = (s: string, a: string, b: string) => { if (!s.includes(a)) throw new Error(`The sea's text has no "${a}"`); return s.replaceAll(a, b); };
  let c = put(seaCommonWgsl, '@group(0)', '@group(3)'), r = seaReadWgsl;
  c = put(c, 'var<storage, read> tab: array<f32>', `var<uniform> tab: array<vec4f, ${WIND_ROWS}>`);
  c = put(c, 'mix(tab[o], tab[o + 1u], x - f32(i))', 'mix(tab[o >> 2u][o & 3u], tab[(o + 1u) >> 2u][(o + 1u) & 3u], x - f32(i))');
  // One wind for the plane below the eye: it comes in the planet's own numbers, and the wind's texture is not bound.
  c = put(c, 'fn wind_at(', 'fn wind_of_pages(') + '\nfn wind_at(x: vec2f) -> Wind { return Wind(living.gusts.x, living.gusts.y, 0.0, living.gusts.zw); }';
  for (let k = 3; k >= 0; k--) r = put(r, `@group(1) @binding(${k})`, `@group(3) @binding(${5 + k})`);
  return `${c}\n${r}`;
}
export function livingTrace(trace: string): string {
  if (trace.split(BEFORE).length !== 2) throw new Error('The body trace has no single place for a living planet');
  return `${trace.replace(BEFORE, () => LINE + BEFORE)}\n${resolveWgslModule('body/living/world.wgsl', LIVING_SOURCES)}\n${seaText()}`;
}
