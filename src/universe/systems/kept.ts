// source: kept system records frozen 2026-12-25 (ui/place/index.ts)
import type { StarSystem } from './record';
import records from './kept.json';
export const KEPT = records as unknown as Readonly<Record<string, Pick<StarSystem, 'bodies' | 'pairs' | 'belts'> | undefined>>;
