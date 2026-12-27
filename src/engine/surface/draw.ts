import type { Decision } from './decisions';
import type { Seen } from '../items';
import type { Box } from './frame';
import type { MadeAt, Resident } from './resident';

export interface Draw { region?: number; decision?: Decision; nextPx?: number; seen: Seen; resident: Resident; made: MadeAt | null; level: number; mesh: number; corners: number; box: Box | null; first: number; count: number }
