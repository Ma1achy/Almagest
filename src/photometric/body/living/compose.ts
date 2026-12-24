/** The trace with a living ball in it: the text of body/trace.wgsl, unchanged, with one line put in and the living parts after it. A scene without such a ball never asks for this. */
import { resolveWgslModule } from '../../gpu/wgsl-modules';
import worldWgsl from '../../../shaders/photometric/body/living/world.wgsl?raw';
import shadeWgsl from '../../../shaders/photometric/body/living/shade.wgsl?raw';
import cloudReadWgsl from '../../../shaders/photometric/body/living/cloud-read.wgsl?raw';
import wavesWgsl from '../../../shaders/photometric/body/living/waves.wgsl?raw';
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
export function livingTrace(trace: string): string {
  if (trace.split(BEFORE).length !== 2) throw new Error('The body trace has no single place for a living planet');
  return `${trace.replace(BEFORE, () => LINE + BEFORE)}\n${resolveWgslModule('body/living/world.wgsl', LIVING_SOURCES)}`;
}
