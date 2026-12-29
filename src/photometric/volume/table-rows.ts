/** Where each part of the shared table begins. The places do not depend on how many galaxies a scene has: one that comes or goes moves no row of another. */
import { HII_TABLE_ROWS } from './hii-gpu';
import { VT_EYE_ROWS, VT_FRAME_ROWS, VT_GAS_BLOCK_ROWS, VT_SHELL_ROWS, VT_SYSTEM_ROWS } from './layout';
import { PN_TABLE_ROWS } from './pn-gpu';
import { SHELLS_MAX } from './remnants';
import { MAX_SYSTEMS } from './scene';

const EYE = VT_FRAME_ROWS + VT_SYSTEM_ROWS * MAX_SYSTEMS, GAS = EYE + VT_EYE_ROWS * MAX_SYSTEMS;
const HII = GAS + VT_GAS_BLOCK_ROWS * MAX_SYSTEMS, SHELL = HII + HII_TABLE_ROWS, PN = SHELL + VT_SHELL_ROWS * 2 * SHELLS_MAX;

/** By the galaxy's number, below MAX_SYSTEMS. */
export const systemRow = (i: number) => VT_FRAME_ROWS + VT_SYSTEM_ROWS * i;
export const eyeRow = (i: number) => EYE + VT_EYE_ROWS * i;
export const gasRow = (i: number) => GAS + VT_GAS_BLOCK_ROWS * i;
/** For all galaxies together. */
export const HII_ROW = HII, SHELL_ROW = SHELL, PN_ROW = PN;
/** After all others: the finer lists of the nodes' prims (prim-cells.ts), four numbers a row. A node that finds no room is tried whole. */
export const CELL_ROW = PN + PN_TABLE_ROWS, CELL_ROWS = 32768;
export const TABLE_ROWS = CELL_ROW + CELL_ROWS;
