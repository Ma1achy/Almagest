import { Table } from '../../../../engine/memory/table';

/** Struct ThreadView of threads.wgsl. `hot`: 0 depth and light of the hydrogen line, or light alone; 1 hot gas, by its heat; 3 two sorts of light, the first two rows of `line`, with no star before or behind them. */
export const ThreadRows = new Table('THREADS', { right: ['x', 'y', 'z', 'focal'], up: ['x', 'y', 'z', 'points'], ahead: ['x', 'y', 'z', 'hot'], eye: ['x', 'y', 'z'], size: ['width', 'height', 'blur'], line: 5 } as const);
/** Pieces of thread in one pass, four corners each; the frame may be cut after every pass. */
export const PIECES_A_PASS = 5e5;
