import type { Moment } from '../../time/clock';
import type { Gassy } from '../air/gassy';

export interface GasStarLook { gas: Gassy; seed: number; axes: number[]; mass: number; day: number; t: number; since: Moment }
