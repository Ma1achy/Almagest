export { gentle } from '../../../flora/old/sites';
export { smooth } from './kit.ts';
/** The seeded planet's own land. The islands stand over the engine's land instead (engine/isles-over.ts); who asks for it here gets rolling hills of its climate. */
import { gentle } from '../../../flora/old/sites';
import type { Site } from './place.ts';
export const planet = (o: { lon: number; lat: number; find?: boolean; seed?: number }): Site => gentle(o.seed ?? 21, { T: 8, wet: 0.6, relief: 60, cover: 0.93, patch: 260 });
