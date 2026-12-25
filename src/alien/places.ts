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
import { VIEWS as DESIGNED } from './old/aliens-2/places.ts';
import { VIEWS as VESPER } from './old/aliens-vesper/places.ts';
import { CASES, stage } from './old/alien-beasts/cases.ts';
import { staging } from './animals';

export type AlienId = 'limn' | 'tethra' | 'dyad' | 'halyard' | 'mere' | 'salina' | 'ebb' | 'nox' | 'aloft' | 'sel' | 'vesper' | 'lyre' | 'rove' | 'pane' | 'keel' | 'umbra';
export const ALIENS: readonly AlienId[] = ['limn', 'tethra', 'dyad', 'halyard', 'mere', 'salina', 'ebb', 'nox', 'aloft', 'sel', 'vesper', 'lyre', 'rove', 'pane', 'keel', 'umbra'];
/** Which of a place's old pictures, and the old words that change it. */
export interface AlienView { id: AlienId; /** `wide` when left out; places of alien-lands have one picture. */ cam?: string; words?: Readonly<Record<string, string>>; /** Also what lies beside and behind that picture. */ around?: boolean }
export interface OldView { eye: [number, number, number]; look: [number, number, number]; fov: number; size: [number, number]; suns: number[]; [word: string]: unknown }
export interface AlienScene { scene: Scene; view: OldView; /** Of its globe, m. */ radiusM: number }
/** Pictures of animals in these worlds, by the makers of the animals: a `cam` of their own on the world they stand on. `browsers place`: a case of the first makers and its shot. */
export const ANIMAL_CAMS: Readonly<Record<string, AlienId>> = { plain: 'sel', garden: 'sel', gorge: 'lyre', shade: 'vesper', edge: 'vesper', ...Object.fromEntries(Object.keys(VESPER).map(n => [n, 'vesper' as const])) };
const STAGE_WORLD: Readonly<Record<string, string>> = { grazers: 'sel', leapers: 'lyre', nest: 'lyre', rollers: 'pane', drifters: 'rove' };
/** The old world a picture is of. */
const worldOf = (v: AlienView): string => { const name = v.cam?.split(' ')[0] ?? ''; return name in CASES ? STAGE_WORLD[name] ?? 'holm' : v.id === 'umbra' ? 'holm' : v.id; };
function animalView(cam: string, words: Record<string, string>) { const made = DESIGNED[cam] ?? VESPER[cam]; if (made) return made(words); const [name, shot] = cam.split(' '); return name! in CASES ? staging({ stage: cam, words: { ...words } }, () => stage(name!, (shot ?? 'place') as 'place', words)) : undefined; }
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
    const words = { ...v.words }, old = (v.cam && animalView(v.cam, words)) ?? (isWild(v.id) ? view(`${v.id}-${v.cam ?? 'wide'}`, words) : WORLDVIEWS[v.id]!(words)), radiusM = isWild(v.id) ? wild(PLACES[v.id]!.world).radius : world(worldOf(v)).radius;
    const s: AlienScene = { scene: old.scene, view: old.view as unknown as OldView, radiusM };
    if (made.size >= MOST) made.delete(made.keys().next().value!);
    made.set(key, s);
    return s;
  } finally { console.log = say; LOOK.around = false; }
}
