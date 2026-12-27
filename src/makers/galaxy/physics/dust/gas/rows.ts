import { Table } from '../../../../../engine/memory/table';

export const GAS_TABLE = 64;
export const GasParams = new Table('GAS_PARAM', {
  geom: ['rMin', 'lnSpan', 'nR', 'nPhi'],
  bubble0: ['x', 'y', 'z', 'radius'], bubble1: ['north', 'south', 'shell', 'on'],
  misc: ['lifted', 'driving', 'digHeight', 'digShare'],
  profile: 2 * GAS_TABLE,
  /** Named clouds and measured ones together; H-alpha of the disc's star formation (10^41 erg/s); hydrogen over dust in warm gas; the measured ones, which come last. */
  clouds: ['count', 'halpha', 'warm', 'near'],
} as const);
