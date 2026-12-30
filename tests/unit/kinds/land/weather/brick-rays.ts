import flat from '../../../../../src/engine/render/debug-picture/pass.wgsl?raw';
import srgb from '../../../../../src/engine/render/shaders/srgb.wgsl?raw';
import march from './sliced-brick.wgsl?raw';

export const cloudCode = () => [flat, srgb, march].join('\n');
