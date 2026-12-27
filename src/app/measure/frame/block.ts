import type { Move } from '../moves';

export interface BlockOptions { move: Move; drive: 'free' | 'display'; frames?: number; stopMs?: number; inFlight?: number }
export interface Raw { cost: (number | null)[]; latency: (number | null)[]; cpu: (number | null)[]; gpu: (number | null)[]; drawn: number; hidden: boolean; seconds: number }
