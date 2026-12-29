import type { Feeds } from './record';

export interface FeedingLook { giver: string; feeds: Feeds; seed: number; turn?: number; crust?: [number, number]; axes: number[]; period: number }
