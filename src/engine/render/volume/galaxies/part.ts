import rayWork from '../../../../core/math/integration/ray-work.wgsl?raw';
import rayStep from '../../../../core/math/integration/ray-step.wgsl?raw';
import numbers from '../../../../core/math/numbers.wgsl?raw';
import lattice from '../../../../core/random/lattice.wgsl?raw';
import gradient from '../../../../core/random/gradient.wgsl?raw';
import noise from '../march/noise.wgsl?raw';
import walk from '../tree/walk.wgsl?raw';
import { GALAXY_ESCAPE_HANDS, GalaxyColour } from './layout';
import { LIGHT_FILL } from './light-table';
import type { VolumeShaderPart } from '../../picture/contract';
import record from './shaders/record.wgsl?raw';
import profile from './shaders/profile.wgsl?raw';
import threads from './shaders/threads.wgsl?raw';
import gas from './shaders/gas.wgsl?raw';
import bar from '../../../../makers/cosmos/galaxy/physics/stellar/bar.wgsl?raw';
import stars from './shaders/stars.wgsl?raw';
import lightTable from './shaders/light-table.wgsl?raw';
import scatter from './shaders/scatter.wgsl?raw';
import clouds from './shaders/clouds.wgsl?raw';
import march from './shaders/march.wgsl?raw';
import erf from '../../../../core/math/integration/erf.wgsl?raw';
import { nebulaShaders } from '../nebulae/shaders';
import peak from './shaders/peak.wgsl?raw';
import picture from './shaders/picture.wgsl?raw';
import lightFill from './shaders/light-fill.wgsl?raw';
import escape from './shaders/escape.wgsl?raw';
import phase from '../../shaders/phase.wgsl?raw';

export const GALAXY_HOOK = 1;
const ESCAPE_GROUPS = 2;

const laws = [rayStep, rayWork, numbers, lattice, gradient, noise, walk, record, profile, threads, gas, bar, stars, lightTable, scatter, clouds, erf, ...nebulaShaders, march];

export const galaxyPart: VolumeShaderPart = {
  id: 'galaxies',
  space: 'deep',
  hookId: GALAXY_HOOK,
  modules: [...laws, peak, picture],
  spanFn: 'galaxySpan',
  goFn: 'galaxyGo',
  peakFn: 'galaxyPeak',
  beginFn: 'galaxyBegin',
  readingFn: 'galaxyReading',
  fill: { modules: [phase, ...laws.filter(law => law !== march && law !== scatter), lightFill], ...LIGHT_FILL },
  measure: {
    modules: [phase, ...laws, escape], piece: 'galaxyEscape', pieces: GALAXY_ESCAPE_HANDS / ESCAPE_GROUPS, groups: ESCAPE_GROUPS, raysEach: 1,
    sum: 'galaxyEscapeSum', blend: 'galaxyEscapeBlend', answerFloat: GalaxyColour.float('escape'), knownFloat: GalaxyColour.float('escape', 'known'),
  },
};
