import type { Way } from '../journey/ride';
import type { Frame } from '../core/frames';
import type { Flight } from './travel';

export interface Ride { way: Way; fast: number; until?: number }
export interface Trip { ride?: Ride; way: Flight; u: number; frame: Frame; name: string; speed: number; end?: () => void; stands?: number; high?: number; raised?: number; fine?: boolean; afloat?: boolean; shift?: number; asks?: { u: number; left: number }; pace?: number }
