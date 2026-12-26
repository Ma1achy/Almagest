/** What a group of old makers of whole places must answer to be places of the engine (index.ts): a record of the land, which src/makers/flora/sites makes with its plants, and the things that stand on it. */
import type { Placed } from '../../flora/old/placed';
import type { Scene } from '../old/living-ground/kit.ts';

export interface Family {
  /** Names of its pictures. */ views: readonly string[];
  /** Level of standing water in the picture, m. Its own sheet of water is left out, the world draws one. */ sea?(view: string): number | undefined;
  /** Materials of water that lies at levels of its own, as rivers do: it stays, as a thing. */ flows?: readonly string[];
  /** The land and its plants alone, with the old camera in `at`, `to` and `fov` and the words of its sky in `view`. Quick: the page itself asks it. */ record(view: string): Placed & { at: [number, number, number] };
  /** On the axes of the record. Slow: only workers ask it. */ things(view: string): Scene;
}
/** The old makers tell their terminal what they did. */
export const quiet = <T>(f: () => T): T => { const say = console.log; console.log = () => {}; try { return f(); } finally { console.log = say; } };
