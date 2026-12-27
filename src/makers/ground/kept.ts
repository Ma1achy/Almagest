import type { OldSky } from '../flora/sites/places';
import list from './kept.json';
import type { Maker } from './makers';

export interface Kept {   at: [face: number, u: number, v: number]; level: number; eye: [number, number, number]; look: [number, number, number]; fov: number;   sky?: OldSky }
export function spotOf(id: string): Pick<Kept, 'at' | 'level'> | undefined { const k = (list as unknown as Readonly<Record<string, Kept>>)[id]; return k && { at: k.at, level: k.level }; }
export function keptOf(m: Maker): Kept { const k = (list as unknown as Readonly<Record<string, Kept>>)[m]; if (!k) throw new Error(`Nothing is kept of '${m}': see tests/unit/makers/ground/kept.test.ts`); return k; }
