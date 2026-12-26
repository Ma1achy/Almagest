/** The march's text: dust-volume-march.wgsl with its own parts (march/) in their places. Its other imports stay for the resolver. */
import list from './shaders/dust-volume-march.wgsl?raw';
import bindings from './shaders/march/bindings.wgsl?raw';
import ray from './shaders/march/ray.wgsl?raw';
import light from './shaders/march/light.wgsl?raw';
import regions from './shaders/march/regions.wgsl?raw';
import stars from './shaders/march/stars.wgsl?raw';
import segments from './shaders/march/segments.wgsl?raw';
import state from './shaders/march/state.wgsl?raw';
import whole from './shaders/march/whole.wgsl?raw';
import tiles from './shaders/march/tiles.wgsl?raw';
import asks from './shaders/march/asks.wgsl?raw';
import subspans from './shaders/march/subspans.wgsl?raw';
import classify from './shaders/march/classify.wgsl?raw';
import tail from './shaders/march/tail.wgsl?raw';
import starlit from './shaders/march/starlit.wgsl?raw';
import dense from './shaders/march/dense.wgsl?raw';
import prim from './shaders/march/prim.wgsl?raw';

const PARTS: Readonly<Record<string, string>> = { bindings, ray, light, regions, stars, segments, state, whole, tiles, asks, subspans, classify, tail, starlit, dense, prim };
export const MARCH_WGSL = list.replace(/^\/\/ #import \.\/march\/(\w+)\.wgsl$/gm, (_, name: string) => {
  const part = PARTS[name];
  if (part === undefined) throw new Error(`dust-volume-march.wgsl lists a part that march-wgsl.ts does not have: ${name}`);
  return part;
});

/** The march with the text that reads the volume put in where its own file asks for vt-sample.wgsl. */
export const marchWith = (sample: string): string => {
  const asked = /^\/\/ #import \S*vt-sample\.wgsl$/m;
  if (!asked.test(MARCH_WGSL)) throw new Error('dust-volume-march.wgsl no longer asks for vt-sample.wgsl');
  return MARCH_WGSL.replace(asked, () => `// #import ./dust-field.wgsl\n${sample}`);
};
