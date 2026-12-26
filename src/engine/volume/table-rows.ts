/** Where each part of the shared table begins. The places do not depend on how many galaxies a scene has: one that comes or goes moves no row of another. */
import { HII_TABLE_ROWS } from '../../kinds/nebula/hii-gpu';
import { VT_EYE_ROWS, VT_FRAME_ROWS, VT_GAS_BLOCK_ROWS, VT_SHELL_ROWS, VT_SYSTEM_ROWS } from './layout';
import { PN_TABLE_ROWS } from '../../kinds/nebula/pn-gpu';
import { SHELLS_MAX } from '../../kinds/remnant/population';
import { MAX_SYSTEMS } from './scene';

const EYE = VT_FRAME_ROWS + VT_SYSTEM_ROWS * MAX_SYSTEMS, GAS = EYE + VT_EYE_ROWS * MAX_SYSTEMS;
const HII = GAS + VT_GAS_BLOCK_ROWS * MAX_SYSTEMS, SHELL = HII + HII_TABLE_ROWS, PN = SHELL + VT_SHELL_ROWS * 2 * SHELLS_MAX;

/** By the galaxy's number, below MAX_SYSTEMS. */
export const systemRow = (i: number) => VT_FRAME_ROWS + VT_SYSTEM_ROWS * i;
export const eyeRow = (i: number) => EYE + VT_EYE_ROWS * i;
export const gasRow = (i: number) => GAS + VT_GAS_BLOCK_ROWS * i;
/** For all galaxies together. */
export const HII_ROW = HII, SHELL_ROW = SHELL, PN_ROW = PN;
export const TABLE_ROWS = PN + PN_TABLE_ROWS;
