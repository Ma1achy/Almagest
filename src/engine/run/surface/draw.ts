import type { Decision } from './decisions';
import type { Seen } from '../things/items';
import type { MadeAt, Resident } from './resident';

export interface Box { x0: number; y0: number; x1: number; y1: number }
export interface Draw { region?: number; decision?: Decision; nextPx?: number; seen: Seen; resident: Resident; made: MadeAt | null; level: number; mesh: number; corners: number; box: Box | null; first: number; count: number }
