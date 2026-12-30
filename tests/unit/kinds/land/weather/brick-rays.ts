import flat from '../../../../../src/engine/render/debug-picture/pass.wgsl?raw';
import srgb from '../../../../../src/engine/render/shaders/srgb.wgsl?raw';
import march from './sliced-brick.wgsl?raw';

export const cloudCode = () => [flat, srgb, march].join('\n');

export const cloudRayCode = () => [
  flat.slice(0, flat.indexOf('@group(0) @binding(1)')),
  march.slice(0, march.indexOf('struct CloudVertex')),
  march.slice(march.indexOf('fn crossings('), march.indexOf('struct CloudPixel')),
].join('\n');
