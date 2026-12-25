/**
 * The places of the old makers of alien worlds (old/wild-worlds, old/alien-lands), by name, for the engine: each is asked once for a scene, which holds its things and says what ground, water,
 * trees and rock it wants. All on the axes of its own land, m, z up; far ground sinks from the old eye on as its globe does.
 */
import { LOOK, type Scene } from './old/living-ground/kit.ts';
import { WORLDVIEWS } from './old/alien-lands/worlds.ts';
import { PLACES } from './old/wild-worlds/places.ts';
import { view } from './old/wild-worlds/views.ts';
import { wild } from './old/wild-worlds/record.ts';
import { world } from './old/alien-lands/world.ts';

export type AlienId = 'limn' | 'tethra' | 'dyad' | 'halyard' | 'mere' | 'salina' | 'ebb' | 'nox' | 'aloft' | 'sel' | 'vesper' | 'lyre' | 'rove' | 'pane' | 'keel' | 'umbra';
export const ALIENS: readonly AlienId[] = ['limn', 'tethra', 'dyad', 'halyard', 'mere', 'salina', 'ebb', 'nox', 'aloft', 'sel', 'vesper', 'lyre', 'rove', 'pane', 'keel', 'umbra'];
/** Which of a place's old pictures, and the old words that change it. */
export interface AlienView { id: AlienId; /** `wide` when left out; places of alien-lands have one picture. */ cam?: string; words?: Readonly<Record<string, string>>; /** Also what lies beside and behind that picture. */ around?: boolean }
export interface OldView { eye: [number, number, number]; look: [number, number, number]; fov: number; size: [number, number]; suns: number[]; [word: string]: unknown }
export interface AlienScene { scene: Scene; view: OldView; /** Of its globe, m. */ radiusM: number }
export const isWild = (id: AlienId): boolean => id in PLACES;
const made = new Map<string, AlienScene>(), MOST = 2;
export const sceneKey = (v: AlienView): string => JSON.stringify([v.id, v.cam ?? 'wide', v.words ?? {}, !!v.around]);
export function alienScene(v: AlienView): AlienScene {
  const key = sceneKey(v), had = made.get(key);
  if (had) return had;
  const say = console.log;
  // The old makers tell their terminal what they did.
  console.log = () => {}; LOOK.around = !!v.around;
  try {
    const words = { ...v.words }, old = isWild(v.id) ? view(`${v.id}-${v.cam ?? 'wide'}`, words) : WORLDVIEWS[v.id]!(words), radiusM = isWild(v.id) ? wild(PLACES[v.id]!.world).radius : world(v.id === 'umbra' ? 'holm' : v.id).radius;
    const s: AlienScene = { scene: old.scene, view: old.view as unknown as OldView, radiusM };
    if (made.size >= MOST) made.delete(made.keys().next().value!);
    made.set(key, s);
    return s;
  } finally { console.log = say; LOOK.around = false; }
}
