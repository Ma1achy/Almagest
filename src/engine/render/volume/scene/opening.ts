import { smoothstep01 } from '../../../../core/math/smooth';
import { OPEN_PX } from '../../level/galaxies';
import { TAKES_MS } from './passing';

// source: OURS, half as wide again as where a galaxy opens: its dot has given all its light to its map by then
const OPENED_PX = 1.5 * OPEN_PX;

export const opening = (sinceMs: number) => sinceMs < TAKES_MS;
export const ownShare = (radiusPx: number, sinceMs: number) => smoothstep01(OPEN_PX, OPENED_PX, radiusPx) * smoothstep01(0, TAKES_MS, sinceMs);
