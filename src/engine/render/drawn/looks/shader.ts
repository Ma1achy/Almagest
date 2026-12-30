import srgb from '../../shaders/srgb.wgsl?raw';
import lattice from '../../../../core/random/lattice.wgsl?raw';
import law from './law.wgsl?raw';
import pass from './pass.wgsl?raw';
import { resolveWgslModule } from '../../gpu/wgsl-modules';

export const looksShader = () => resolveWgslModule('engine/render/drawn/looks/pass.wgsl', {
  'engine/render/drawn/looks/pass.wgsl': pass,
  'engine/render/drawn/looks/law.wgsl': law,
  'core/random/lattice.wgsl': lattice,
  'engine/render/shaders/srgb.wgsl': srgb,
});
