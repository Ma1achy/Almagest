import { Table } from '../../../../../../core/memory/table';

export const GAS_TABLE = 64;
export const GasParams = new Table('GAS_PARAM', {
  geom: ['rMin', 'lnSpan', 'nR', 'nPhi'],
  bubble0: ['x', 'y', 'z', 'radius'], bubble1: ['north', 'south', 'shell', 'on'],
  misc: ['lifted', 'driving', 'digHeight', 'digShare'],
  profile: 2 * GAS_TABLE,
  clouds: ['count', 'halpha', 'warm', 'near'],
} as const);
