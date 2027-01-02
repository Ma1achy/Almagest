import erfWgsl from '../../../core/math/integration/erf.wgsl?raw';
import numbersWgsl from '../../../core/math/numbers.wgsl?raw';
import hashWgsl from '../light/sky/hash.wgsl?raw';
import spreadWgsl from '../shaders/spread.wgsl?raw';
import srgbWgsl from '../shaders/srgb.wgsl?raw';
import { resolveWgslModule } from '../gpu/wgsl-modules';
import hueWgsl from './petrova/hue.wgsl?raw';
import lookWgsl from './petrova/look.wgsl?raw';
import pointsWgsl from './petrova/points.wgsl?raw';
import sparkDrawWgsl from './petrova/spark-draw.wgsl?raw';
import sparkViewWgsl from './petrova/spark-view.wgsl?raw';
import sparksWgsl from './petrova/sparks.wgsl?raw';
import starsWgsl from './petrova/stars.wgsl?raw';
import strandsWgsl from './petrova/strands.wgsl?raw';
import toneWgsl from './petrova/tone.wgsl?raw';
import veilDrawWgsl from './petrova/veil/draw.wgsl?raw';
import veilViewWgsl from './petrova/veil/view.wgsl?raw';
import veilWgsl from './petrova/veil/field.wgsl?raw';

const WGSL_SOURCES = {
  'core/math/integration/erf.wgsl': erfWgsl,
  'core/math/numbers.wgsl': numbersWgsl,
  'engine/render/light/sky/hash.wgsl': hashWgsl,
  'engine/render/shaders/spread.wgsl': spreadWgsl,
  'engine/render/shaders/srgb.wgsl': srgbWgsl,
  'engine/render/star-life/petrova/hue.wgsl': hueWgsl,
  'engine/render/star-life/petrova/points.wgsl': pointsWgsl,
  'engine/render/star-life/petrova/strands.wgsl': strandsWgsl,
  'engine/render/star-life/petrova/stars.wgsl': starsWgsl,
  'engine/render/star-life/petrova/veil/view.wgsl': veilViewWgsl,
  'engine/render/star-life/petrova/veil/field.wgsl': veilWgsl,
  'engine/render/star-life/petrova/veil/draw.wgsl': veilDrawWgsl,
  'engine/render/star-life/petrova/spark-view.wgsl': sparkViewWgsl,
  'engine/render/star-life/petrova/sparks.wgsl': sparksWgsl,
  'engine/render/star-life/petrova/spark-draw.wgsl': sparkDrawWgsl,
  'engine/render/star-life/petrova/look.wgsl': lookWgsl,
  'engine/render/star-life/petrova/tone.wgsl': toneWgsl,
} as const satisfies Readonly<Record<string, string>>;
type Petrova = keyof typeof WGSL_SOURCES extends infer Path ? Path extends `engine/render/star-life/petrova/${infer Name}.wgsl` ? Name : never : never;

const resolved = (name: Petrova): string =>
  resolveWgslModule(`engine/render/star-life/petrova/${name}.wgsl`, WGSL_SOURCES);

export interface PetrovaShaders {
  readonly points: string;
  readonly strands: string;
  readonly stars: string;
  readonly veil: string;
  readonly veilDraw: string;
  readonly sparks: string;
  readonly sparkDraw: string;
  readonly look: string;
  readonly tone: string;
}

export function petrovaShaders(): PetrovaShaders {
  return {
    points: resolved('points'),
    strands: resolved('strands'),
    stars: resolved('stars'),
    veil: resolved('veil/field'),
    veilDraw: resolved('veil/draw'),
    sparks: resolved('sparks'),
    sparkDraw: resolved('spark-draw'),
    look: resolved('look'),
    tone: resolved('tone'),
  };
}
