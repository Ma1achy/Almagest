import type { Moment } from '../clock';
import type { Gassy } from './gassy';

export interface GasStarLook { gas: Gassy; seed: number; axes: number[]; mass: number; day: number; t: number; since: Moment }
