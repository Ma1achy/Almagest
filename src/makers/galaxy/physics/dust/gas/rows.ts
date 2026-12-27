/** One galaxy's gas parameters as rows of four numbers: the uniform GasMapParams (dust-density.wgsl), and the same in the tables of the tree and of the starlight. */
import { Table } from '../../../../../engine/memory/table';

/** Radial rows of the per-phase height and Mach table. */
export const GAS_TABLE = 64;
export const GasParams = new Table('GAS_PARAM', {
  /** Inner radius (scene units), ln(outer / inner), the map's rows by radius and columns by azimuth. */
  geom: ['rMin', 'lnSpan', 'nR', 'nPhi'],
  /** Local Bubble: centre, radius in the plane; to the north, to the south, its shell, 1 where there is one. */
  bubble0: ['x', 'y', 'z', 'radius'], bubble1: ['north', 'south', 'shell', 'on'],
  /** Scale height of the lifted gas, driving b, scale height of the diffuse ionised gas (scene units), its share. */
  misc: ['lifted', 'driving', 'digHeight', 'digShare'],
  /** [2 k] rms heights of H2, cold HI, warm HI, phase of the arms; [2 k + 1] variances of the log density. */
  profile: 2 * GAS_TABLE,
  /** Named clouds and measured ones together; H-alpha of the disc's star formation (10^41 erg/s); hydrogen over dust in warm gas; the measured ones, which come last. */
  clouds: ['count', 'halpha', 'warm', 'near'],
} as const);
