/**
 * What the page needs to know of a place before its ground has come: where it lies on its globe (tools/ground/spots.ts found the spots), the level its heights count from (m over the globe, on the world of ui/search/by-name.ts), and the eye, the point looked at and the
 * light of its old picture. The makers say the same, but take up to seconds, and only workers ask them. tests/unit/makers/ground/kept.test.ts writes the list and holds it to them.
 */
import type { OldSky } from '../flora/sites/places';
import list from './kept.json';
import type { Maker } from './makers';

export interface Kept { /** On the ground's cube: face, u, v. */ at: [face: number, u: number, v: number]; level: number; eye: [number, number, number]; look: [number, number, number]; fov: number; /** Of the places where things grow. */ sky?: OldSky }
/** Of a place whose camera and light are kept elsewhere: the imagined ones by their id (src/makers/alien/places/worlds.ts), those of old ages by `l-` and their name (src/makers/fauna/cast/worlds.ts); tests/unit/makers/alien/sites.test.ts writes them. */
export function spotOf(id: string): Pick<Kept, 'at' | 'level'> | undefined { const k = (list as unknown as Readonly<Record<string, Kept>>)[id]; return k && { at: k.at, level: k.level }; }
export function keptOf(m: Maker): Kept { const k = (list as unknown as Readonly<Record<string, Kept>>)[m]; if (!k) throw new Error(`Nothing is kept of '${m}': see tests/unit/makers/ground/kept.test.ts`); return k; }
