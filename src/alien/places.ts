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
import { stage } from './old/alien-beasts/cases.ts';
import { staging } from './animals';

type Base = 'limn' | 'tethra' | 'dyad' | 'halyard' | 'mere' | 'salina' | 'ebb' | 'nox' | 'aloft' | 'sel' | 'vesper' | 'lyre' | 'rove' | 'pane' | 'keel' | 'umbra';
const BASES: readonly Base[] = ['limn', 'tethra', 'dyad', 'halyard', 'mere', 'salina', 'ebb', 'nox', 'aloft', 'sel', 'vesper', 'lyre', 'rove', 'pane', 'keel', 'umbra'];
/** Places of the makers of animals (aliens-2, aliens-vesper, alien-beasts), each with animals of its own on ground of its own, and the world of alien-lands it is on. */
const ON = {
  plain: 'sel', garden: 'sel', gorge: 'lyre', shade: 'vesper', edge: 'vesper',
  'at-grove': 'vesper', 'at-grove-front': 'vesper', 'at-veil': 'vesper', 'at-deadfall': 'vesper', 'at-scroll': 'vesper', 'at-dabble': 'vesper', 'at-coatrack': 'vesper', 'at-cortege': 'vesper', 'at-fanhand': 'vesper', 'at-shadeglider': 'vesper', 'at-lanternbell': 'vesper', company: 'vesper',
  grazers: 'sel', leapers: 'lyre', nest: 'lyre', rollers: 'pane', drifters: 'rove', ringer: 'holm', browsers: 'holm', drink: 'holm', giant: 'holm', hider: 'holm', fliers: 'holm', colony: 'holm',
} as const;
export type AnimalPlace = keyof typeof ON;
export const ANIMAL_PLACES = Object.keys(ON) as readonly AnimalPlace[];
export type AlienId = Base | AnimalPlace;
export const ALIENS: readonly AlienId[] = [...BASES, ...ANIMAL_PLACES];
export const hasAnimals = (id: AlienId): id is AnimalPlace => id in ON;
/** The world of alien-lands a place is on, by its old name; for the places of that maker and of the animals' makers. */
export const homeWorld = (id: AlienId): string => hasAnimals(id) ? ON[id] : id === 'umbra' ? 'holm' : id;
/** The place of alien-lands that is on the same world: what holds for the world is told there. */
export const sameWorld = (id: AlienId): Base => hasAnimals(id) ? ON[id] === 'holm' ? 'umbra' : ON[id] : id;
/** Which of a place's old pictures, and the old words that change it. */
export interface AlienView { id: AlienId; /** `wide` when left out; places of alien-lands have one picture. Of alien-beasts: `body`, `face` for a camera at the animal. */ cam?: string; words?: Readonly<Record<string, string>>; /** Also what lies beside and behind that picture. */ around?: boolean }
export interface OldView { eye: [number, number, number]; look: [number, number, number]; fov: number; size: [number, number]; suns: number[]; [word: string]: unknown }
export interface AlienScene { scene: Scene; view: OldView; /** Of its globe, m. */ radiusM: number }
function animalView(id: AnimalPlace, cam: string | undefined, words: Record<string, string>) {
  const made = DESIGNED[id] ?? VESPER[id]; if (made) return made(words);
  const shot = (cam ?? 'place') as 'place';
  return staging({ stage: `${id} ${shot}`, words: { ...words } }, () => stage(id, shot, words));
}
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
    const words = { ...v.words }, old = hasAnimals(v.id) ? animalView(v.id, v.cam, words) : isWild(v.id) ? view(`${v.id}-${v.cam ?? 'wide'}`, words) : WORLDVIEWS[v.id]!(words), radiusM = isWild(v.id) ? wild(PLACES[v.id]!.world).radius : world(homeWorld(v.id)).radius;
    const s: AlienScene = { scene: old.scene, view: old.view as unknown as OldView, radiusM };
    if (made.size >= MOST) made.delete(made.keys().next().value!);
    made.set(key, s);
    return s;
  } finally { console.log = say; LOOK.around = false; }
}
