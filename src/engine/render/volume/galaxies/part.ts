import erf from '../../../../core/math/integration/erf.wgsl?raw';
import lattice from '../../../../core/random/lattice.wgsl?raw';
import gradient from '../../../../core/random/gradient.wgsl?raw';
import noise from '../march/noise.wgsl?raw';
import walk from '../tree/walk.wgsl?raw';
import type { VolumeShaderPart } from '../../picture/contract';
import record from './shaders/record.wgsl?raw';
import profile from './shaders/profile.wgsl?raw';
import threads from './shaders/threads.wgsl?raw';
import gas from './shaders/gas.wgsl?raw';
import stars from './shaders/stars.wgsl?raw';
import scatter from './shaders/scatter.wgsl?raw';
import clouds from './shaders/clouds.wgsl?raw';
import march from './shaders/march.wgsl?raw';
import picture from './shaders/picture.wgsl?raw';
import escape from './shaders/escape.wgsl?raw';
import phase from '../../shaders/phase.wgsl?raw';

export const GALAXY_HOOK = 1;

const laws = [erf, lattice, gradient, noise, walk, record, profile, threads, gas, stars, scatter, clouds, march];

export const galaxyPart: VolumeShaderPart = {
  id: 'galaxies',
  hookId: GALAXY_HOOK,
  modules: [...laws, picture],
  spanFn: 'galaxySpan',
  goFn: 'galaxyGo',
  beginFn: 'galaxyBegin',
  readingFn: 'galaxyReading',
  measure: { modules: [phase, ...laws, escape], entries: ['galaxyEscape', 'galaxyEscapeSum'] },
};
