import flat from '../../debug-picture/pass.wgsl?raw';
import srgb from '../../shaders/srgb.wgsl?raw';
import phase from '../../shaders/phase.wgsl?raw';
import lattice from '../../../../core/random/lattice.wgsl?raw';
import gradient from '../../../../core/random/gradient.wgsl?raw';
import types from './types.wgsl?raw';
import air from './air.wgsl?raw';
import noise from './noise.wgsl?raw';
import light from './light.wgsl?raw';
import march from './march.wgsl?raw';
import sweep from './sweep.wgsl?raw';

export function volumeCode(mediumWgsl: string) {
  return [flat, srgb, phase, lattice, gradient, types, air, noise, mediumWgsl, light, march].join('\n');
}

export function volumeSweepCode(mediumWgsl: string) {
  return [phase, lattice, gradient, types, air, noise, mediumWgsl, light, sweep].join('\n');
}
