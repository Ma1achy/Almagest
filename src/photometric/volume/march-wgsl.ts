/** The march's text: dust-volume-march.wgsl with its own parts (march/) in their places. Its other imports stay for the resolver. */
import list from '../../shaders/photometric/dust-volume-march.wgsl?raw';
import bindings from '../../shaders/photometric/march/bindings.wgsl?raw';
import ray from '../../shaders/photometric/march/ray.wgsl?raw';
import light from '../../shaders/photometric/march/light.wgsl?raw';
import regions from '../../shaders/photometric/march/regions.wgsl?raw';
import stars from '../../shaders/photometric/march/stars.wgsl?raw';
import segments from '../../shaders/photometric/march/segments.wgsl?raw';
import state from '../../shaders/photometric/march/state.wgsl?raw';
import whole from '../../shaders/photometric/march/whole.wgsl?raw';
import tiles from '../../shaders/photometric/march/tiles.wgsl?raw';
import subspans from '../../shaders/photometric/march/subspans.wgsl?raw';
import classify from '../../shaders/photometric/march/classify.wgsl?raw';
import tail from '../../shaders/photometric/march/tail.wgsl?raw';
import starlit from '../../shaders/photometric/march/starlit.wgsl?raw';
import dense from '../../shaders/photometric/march/dense.wgsl?raw';
import prim from '../../shaders/photometric/march/prim.wgsl?raw';

const PARTS: Readonly<Record<string, string>> = { bindings, ray, light, regions, stars, segments, state, whole, tiles, subspans, classify, tail, starlit, dense, prim };
export const MARCH_WGSL = list.replace(/^\/\/ #import \.\/march\/(\w+)\.wgsl$/gm, (_, name: string) => {
  const part = PARTS[name];
  if (part === undefined) throw new Error(`dust-volume-march.wgsl lists a part that march-wgsl.ts does not have: ${name}`);
  return part;
});
