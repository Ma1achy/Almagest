/** Star systems that people were led to (ui/place/index.ts), whole: suns, worlds, moons and the seeds of their ground, as the maker had them on 25 December 2026. It may change; these do not. */
import type { StarSystem } from './record';
import records from './kept.json';
export const KEPT = records as unknown as Readonly<Record<string, Pick<StarSystem, 'bodies' | 'pairs' | 'belts'> | undefined>>;
