/** Trees for a world's climate, by the engine's copy of the old maker, put among the known species under the world's name as the old one did. */
import { SPECIES } from '../../../flora/old/species';
import { invent, type World } from '../../../flora/trees/invent';
export type { World };
export function people(tag: string, w: World, n: number, seed = 1): string[] { const out: string[] = []; for (let i = 0; i < n; i++) { const k = `${tag}-${i + 1}`; SPECIES[k] ??= invent(k, w, seed * 100 + i); out.push(k); } return out; }
