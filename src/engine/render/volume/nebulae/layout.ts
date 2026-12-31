import { Table } from '../../../../core/memory/table';

const GAS_GROUPS = 6;
export const NEBULAE_MOST = 200;

export const CLOUD_KEEPS = 16;

export const CloudHead = new Table('DARK_CLOUDS', {
  counts: ['nebulae:u32', 'first:u32', 'reach'],
  keeps: CLOUD_KEEPS / 4,
} as const);

export const NebulaRow = new Table('NEBULA', {
  place: ['x', 'y', 'z', 'reach'],
  what: ['map:u32', 'form:u32', 'stir:u32', 'eddies'],
  size: ['unit', 'least', 'most', 'radiusPc'],
  shape: ['n', 'second', 'third', 'fourth'],
  more: ['phaseX', 'phaseY', 'phaseZ', 'behind'],
  own: ['x', 'y', 'z', 'along'],
  cloud: ['x', 'y', 'z', 'sigma'],
  giant: ['x', 'y', 'z', 'wide'],
  groups: GAS_GROUPS,
  grains: ['r', 'g', 'b'],
  scatters: ['r', 'g', 'b', 'asymmetry'],
} as const);
