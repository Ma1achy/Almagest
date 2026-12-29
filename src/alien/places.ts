/**
 * The places of the old makers of alien worlds (old/wild-worlds, old/alien-lands), by name, for the engine: each is asked once for a scene, which holds its things and says what ground, water,
 * trees and rock it wants. All on the axes of its own land, m, z up; far ground sinks from the old eye on as its globe does.
 */
import { Enough, LOOK, Scene, type V3 } from './old/living-ground/kit.ts';
import { VIEWS } from './old/alien-lands/views.ts';
import { type Stage, build } from './old/studio-worlds/stage.ts';
import { STAGES } from './old/studio-worlds/stages.ts';
import type { World } from './old/other-life/matter.ts';
import { readPlace, shot } from './old/studio-life/place.ts';
import { WORLDVIEWS } from './old/alien-lands/worlds.ts';
import { PLACES } from './old/wild-worlds/places.ts';
import { view } from './old/wild-worlds/views.ts';
import { wild } from './old/wild-worlds/record.ts';
import { WORLDS as NEAR } from './old/earth-cousins/worlds.ts';
import { siteHere, siteSoon } from './old/living-ground/sites.ts';
import type { Bare } from './old/living-ground/place.ts';
import { ORBITS, orbitView } from './globe';
import { rim, shine } from './hung';
import kept from './views.json';
import { VIEWS as DESIGNED } from './old/aliens-2/places.ts';
import { VIEWS as VESPER } from './old/aliens-vesper/places.ts';
import { stage } from './old/alien-beasts/cases.ts';
import { staging } from './animals';
import { VIEWS as SETTLED } from './old/other-peoples/views.ts';
import './old/other-peoples/scenes.ts';
import { SIMMER } from './old/other-peoples/scene-thrum.ts';
import { height, make, view as shown, type Built } from './old/studio-peoples/make.ts';
import { all as folk, people, type Studio as Folk } from './old/studio-peoples/people.ts';
import { VIEWS as USED } from './old/alien-technology/views.ts';
import { SCENES as AT_WORK } from './old/alien-technology/places.ts';
import { WORLDS as HOLDS, type World as Home } from './old/alien-lands/world.ts';
import { COUSINS, type CousinId, isCousin } from './cousins';
import { ISLE_IDS, ISLE_WORLD, type IsleId, isIsle, isleCamera, isleOf, isleSky } from '../alien-seas/isles';
import { ALL_SEA_IDS, SEA_IDS, type SeaId, isSea, seaCamera, seaOf, seaSeen } from '../alien-seas/places';
import { seasCore } from '../alien-seas/seas';
import { TABLE, type TableView, tableHere, tableScene, tableSoon } from './sky-isles';
import { DARK, type DarkId, isDark, rockHere, rockPlaceOf, rockSoon, rockView } from './rock-world';
import { cousinView } from './cousin-view';
import { OTHERS, type OtherId, isOther, otherView } from './others';

/** Places of studio-worlds: each one strong idea (old/studio-worlds/stages.ts). */
export const STUDIO = ['blanch', 'launder', 'rondel', 'hassock', 'lampstone', 'clerel', 'foreday', 'roundel', 'sizzle', 'burgeon', 'dither', 'foil', 'lapbow', 'octomoss', 'burnel', 'rowel', 'sift', 'staylight', 'druse', 'setfog', 'dangle', 'rimesun', 'seam', 'nilmoor', 'thickair', 'slake', 'nettle', 'loudfall', 'wheeltide', 'aerfrost'] as const;
export type StudioId = (typeof STUDIO)[number];
export const isStudio = (id: string): id is StudioId => (STUDIO as readonly string[]).includes(id);
export const stageOf = (id: StudioId): Stage => STAGES[id[0]!.toUpperCase() + id.slice(1)]!;
/** Asked as for a finished picture (studio-worlds/draw.ts). */
const built = (id: StudioId): { scene: Scene; view: Record<string, unknown> } => build(id, stageOf(id), { size: [1600, 900], q: 1, air: '', disc: t => t.of });
/** Places of studio-life: webs of things that are no beasts (old/studio-life/places.json). */
export const LIFE = ['cord', 'dawnplain', 'drycharge', 'duskhills', 'falsefloor', 'foamcoast', 'glide', 'hotplate', 'longday', 'sawtooth', 'setting', 'settling', 'swing', 'unfrozen', 'upfall'] as const;
export type LifeId = (typeof LIFE)[number];
export const isLife = (id: string): id is LifeId => (LIFE as readonly string[]).includes(id);
/** A place made over a ground that another maker of alien-lands told of. */
type Told = Exclude<AlienId, StudioId | LifeId | FolkPlace | OtherId | DarkId | IsleId | SeaId>;
/** A place whose world is one of alien-lands'. */
type OfLands = Exclude<Told, CousinId>;
type Base = 'limn' | 'tethra' | 'dyad' | 'halyard' | 'mere' | 'salina' | 'ebb' | 'nox' | 'aloft' | 'sel' | 'vesper' | 'lyre' | 'rove' | 'pane' | 'keel' | 'umbra' | 'floor' | 'fungus' | 'patch' | 'belt' | 'table' | 'flood';
const BASES: readonly Base[] = ['limn', 'tethra', 'dyad', 'halyard', 'mere', 'salina', 'ebb', 'nox', 'aloft', 'sel', 'vesper', 'lyre', 'rove', 'pane', 'keel', 'umbra', 'floor', 'fungus', 'patch', 'belt', 'table', 'flood'];
/** Places of the makers of animals (aliens-2, aliens-vesper, alien-beasts), each with animals of its own on ground of its own, and the world of alien-lands it is on. */
const ON = {
  plain: 'sel', garden: 'sel', gorge: 'lyre', shade: 'vesper', edge: 'vesper',
  'at-grove': 'vesper', 'at-grove-front': 'vesper', 'at-veil': 'vesper', 'at-deadfall': 'vesper', 'at-scroll': 'vesper', 'at-dabble': 'vesper', 'at-coatrack': 'vesper', 'at-cortege': 'vesper', 'at-fanhand': 'vesper', 'at-shadeglider': 'vesper', 'at-lanternbell': 'vesper', company: 'vesper',
  grazers: 'sel', leapers: 'lyre', nest: 'lyre', rollers: 'pane', drifters: 'rove', ringer: 'holm', browsers: 'holm', drink: 'holm', giant: 'holm', hider: 'holm', fliers: 'holm', colony: 'holm',
} as const;
/** Places of other peoples (cloud/other-peoples), each a settlement grown from the people's record, with some of them at what they do. Three of their worlds are their own. */
const PEOPLED = { 'latch-door': 'sel', 'latch-nest': 'sel', 'umbrel-door': 'vesper', 'umbrel-air': 'vesper', 'pend-town': 'lyre', 'pend-door': 'lyre', 'thrum-city': 'simmer', 'thrum-door': 'simmer', 'toll-town': 'basin', 'toll-door': 'basin', 'weft-door': 'stillsea', 'weft-air': 'stillsea' } as const;
/** Places where things of those peoples are at work (cloud/alien-technology), by the world each is on. */
const WHERE: Readonly<Record<string, string>> = { sel: 'sel', vesper: 'vesper', night: 'vesper', lyre: 'lyre', simmer: 'simmer', sea: 'stillsea', rock: 'basin' };
export type ToolPlace = `tool-${string}`;
export const TOOL_PLACES = Object.keys(AT_WORK as object).map(k => `tool-${k}` as ToolPlace);
const TOOLED = Object.fromEntries(Object.entries(AT_WORK as Record<string, { place: string }>).map(([k, s]) => [`tool-${k}`, WHERE[s.place]!]));
export const isTooled = (id: string): id is ToolPlace => id in TOOLED;
/** Peoples of one strong idea each (cloud/studio-peoples), those whose place was drawn. Each is on a world of its own, told in its record. */
export type FolkPlace = `folk-${string}`;
const FOLK = Object.fromEntries((folk() as (Folk & { look?: unknown })[]).filter(p => p.look).map(p => [`folk-${p.id}`, p])) as Record<string, Folk & { look: { stuff: unknown; place: { land?: unknown[]; water?: { z: number }; light: Record<string, number | number[]>; views: Record<string, { reach?: number; skip?: string[] }> } } }>;
export const FOLK_PLACES = Object.keys(FOLK) as FolkPlace[];
export const isFolk = (id: string): id is FolkPlace => id in FOLK;
export const folkOf = (id: FolkPlace) => FOLK[id]!;
function folkView(id: FolkPlace, cam = 'far') {
  const R = people(id.slice(5)) as Folk & { seed: number; look: { stuff: unknown; place: { land?: unknown[]; views: Record<string, { reach?: number; skip?: string[] }> } } }, L = { stuff: R.look.stuff, place: R.look.place, seed: R.seed } as never, w = R.look.place.views[cam]!, v = shown(L, cam, height((R.look.place.land ?? []) as never, R.seed)) as { eye: V3; k: Record<string, unknown> };
  return { scene: (make(L, { eye: v.eye, reach: w.reach ?? 900, skip: w.skip }) as Built).scene as unknown as Scene, view: v.k };
}
export type PeoplePlace = keyof typeof PEOPLED;
export const PEOPLE_PLACES = Object.keys(PEOPLED) as readonly PeoplePlace[];
export const isPeopled = (id: string): id is PeoplePlace => id in PEOPLED;
/** Worlds by their old names. The basin of the rock world lies under a hundred atmospheres of carbon dioxide at 210 C and has no daylight; the sea world is told by its warmth and sun alone: the rest is ours. */
export const HOMES: Readonly<Record<string, Home>> = { ...HOLDS, simmer: { ...HOLDS.earth!, ...SIMMER }, basin: { ...HOLDS.earth!, name: 'basin', seed: 1207, g: 19, p0: 1e7, air: 335, T: 210, swing: 0, wet: 0, wind: 0.05, stars: [{ flux: 1e-4, teff: 4000 }] }, stillsea: { ...HOLDS.earth!, name: 'stillsea', seed: 1999, T: 15, wet: 1, stars: [{ flux: 1361, teff: 5600 }] } };
const world = (n: string): Home => HOMES[n]!;
export type AnimalPlace = keyof typeof ON;
export const ANIMAL_PLACES = Object.keys(ON) as readonly AnimalPlace[];
export type AlienId = Base | AnimalPlace | PeoplePlace | ToolPlace | FolkPlace | StudioId | LifeId | CousinId | OtherId | DarkId | IsleId | SeaId;
export const ALIENS: readonly AlienId[] = [...BASES, ...ANIMAL_PLACES, ...PEOPLE_PLACES, ...TOOL_PLACES, ...FOLK_PLACES, ...STUDIO, ...LIFE, ...COUSINS, ...OTHERS, ...DARK, ...ISLE_IDS, ...SEA_IDS, ...ALL_SEA_IDS];
export const hasAnimals = (id: AlienId): id is AnimalPlace => id in ON;
/** Places of the world of floating islands (alien-lands/views.ts), with the pictures of each, the first where none is asked for: the floor of the great forest, the fungus wood, a log in it, and the belt. */
export const OF_HOLM: Partial<Record<AlienId, readonly string[]>> = { floor: ['floor-day', 'floor-night'], fungus: ['fungus'], patch: ['patch'], belt: ['dawn', 'below', 'stand', 'falls'], table: TABLE };
/** Places that open by their names and stand in no list, by the owner's word. */
export const UNLISTED: readonly AlienId[] = ALL_SEA_IDS;
/** Whether a place can be asked now; if not, its land is sent for. */
export const alienHere = (id: AlienId, onHere?: () => void): boolean => isDark(id) ? rockHere(onHere) : id === 'table' ? tableHere(onHere) : isIsle(id) || isSea(id) ? seasCore.here(onHere) : id !== 'belt' || siteHere(onHere);
/** Until it can. */
export const alienSoon = async (id: AlienId): Promise<void> => { if (id === 'belt') await siteSoon(); if (isDark(id)) await rockSoon(); if (id === 'table') await tableSoon(); if (isIsle(id) || isSea(id)) await seasCore.soon(); };
/** The world of alien-lands a place is on, by its old name; for the places of that maker and of the animals' makers. */
export const homeWorld = (id: AlienId): string => isPeopled(id) ? PEOPLED[id] : isTooled(id) ? TOOLED[id]! : hasAnimals(id) ? ON[id] : id === 'umbra' || id in OF_HOLM ? 'holm' : id;
/** The place of alien-lands that is on the same world: what holds for the world is told there. */
export const sameWorld = (id: OfLands): Base | 'simmer' | 'basin' | 'stillsea' => isPeopled(id) ? PEOPLED[id] : isTooled(id) ? TOOLED[id]! as 'basin' : hasAnimals(id) ? ON[id] === 'holm' ? 'umbra' : ON[id] : id;
/** Which of a place's old pictures, and the old words that change it. */
export interface AlienView { id: AlienId; /** `wide` when left out; places of alien-lands have one picture, those of `OF_HOLM` the pictures named there. Of alien-beasts: `body`, `face` for a camera at the animal. */ cam?: string; words?: Readonly<Record<string, string>>; /** Also what lies beside and behind that picture. */ around?: boolean }
export interface OldView { eye: [number, number, number]; look: [number, number, number]; fov: number; size: [number, number]; suns: number[]; [word: string]: unknown }
export interface AlienScene { scene: Scene; view: OldView; /** Of its globe, m. */ radiusM: number }
/** Radius of the dark world (old/rock-world/world.ts `HOME`). */
export const DARK_RADIUS_M = 1.7 * 6.371e6;
/** A place of the dark world: its camera. What stands there is of its own kind (kinds/rock-place). By night, for hardly any day comes down to its ground. */
const darkView = (id: DarkId): { scene: Scene; view: Record<string, unknown> } => ({ scene: new Scene(), view: { ...rockView(rockPlaceOf(id)), size: [1600, 1000], sun: [200, -40], suns: [] } });
/** A view of the floating islands: its camera and sun. What stands there is of its own kind (kinds/sea-isle). */
const isleView = (id: IsleId): { scene: Scene; view: Record<string, unknown> } => { const v = isleOf(id), { el, az, gain } = isleSky(v); return { scene: new Scene(), view: { ...isleCamera(v), size: [1920, 1080], sun: [az, el], suns: [], gain } }; };
/** A view of an alien sea: its camera and sun. What stands and swims there is of its own kind (kinds/sea-life). */
const seaView = (id: SeaId): OldView => ({ ...seaCamera(seaOf(id)), size: [1920, 1080], sun: [...seaSeen(seaOf(id)).sun], suns: [] });
function animalView(id: AnimalPlace, cam: string | undefined, words: Record<string, string>) {
  const made = DESIGNED[id] ?? VESPER[id]; if (made) return made(words);
  const shot = (cam ?? 'place') as 'place';
  return staging({ stage: `${id} ${shot}`, words: { ...words } }, () => stage(id, shot, words));
}
/** As heavy a world as ours is for its size; small ones are kept from being too small for the land on them. */
export const folkRadius = (id: FolkPlace): number => 6.371e6 * Math.max(0.05, Math.min(1.2, folkOf(id).world.g));
/** Their records tell no size of the world. */
export const LIFE_RADIUS_M = 6e6;
/** Of a world near to Earth, by its pull; its record tells no size either. */
export const cousinRadius = (id: CousinId): number => 6.371e6 * Math.sqrt(NEAR[id]!.g);
const lifeShot = (id: LifeId, cam?: string): { scene: World; view: Record<string, unknown> } => { const { w, view } = shot(readPlace(id), { ...cam && { cam } }); return { scene: w, view }; };
/** Ebb thirteen metres under its flood, its cups shut: a place of its own here, for the ground of a place has one level of water. */
const ebb = PLACES.ebb!;
PLACES.flood = { ...ebb, cams: { wide: ebb.cams.flood! }, build: (sc, w, c, o) => ebb.build(sc, w, c, { ...o, flood: '1' }) };
export const FLOOD_M = 13;
export const isWild = (id: AlienId): boolean => id in PLACES;
const made = new Map<string, AlienScene>(), MOST = 2;
export const sceneKey = (v: AlienView): string => JSON.stringify([v.id, v.cam ?? '', v.words ?? {}, !!v.around]);
export function alienScene(v: AlienView): AlienScene {
  const key = sceneKey(v), had = made.get(key);
  if (had) return had;
  return quietly(() => {
    LOOK.around = !!v.around;
    const words = { ...v.words }, old = isPeopled(v.id) ? SETTLED[v.id]!(words) : isTooled(v.id) ? USED[v.id.slice(5)]!(words) : isFolk(v.id) ? folkView(v.id, v.cam) : isDark(v.id) ? darkView(v.id) : v.id === 'table' ? tableScene((v.cam ?? 'wide') as TableView, words) : isIsle(v.id) ? isleView(v.id) : isSea(v.id) ? { scene: new Scene(), view: seaView(v.id) } : isOther(v.id) ? otherView(v.id, v.cam) : isCousin(v.id) ? cousinView(v.id, v.cam) : hasAnimals(v.id) ? animalView(v.id, v.cam, words) : isStudio(v.id) ? built(v.id) : isLife(v.id) ? lifeShot(v.id, v.cam) : isWild(v.id) ? view(`${v.id}-${!v.cam || v.cam === 'orbit' ? 'wide' : v.cam}`, words) : v.id in OF_HOLM ? VIEWS[v.cam ?? OF_HOLM[v.id]![0]!]!(words) : WORLDVIEWS[v.id]!(words), radiusM = isFolk(v.id) ? folkRadius(v.id) : isOther(v.id) ? LIFE_RADIUS_M : isDark(v.id) ? DARK_RADIUS_M : isIsle(v.id) ? ISLE_WORLD.radiusM : isSea(v.id) ? seaSeen(seaOf(v.id)).world.radiusM : isCousin(v.id) ? cousinRadius(v.id) : isStudio(v.id) ? stageOf(v.id).R : isLife(v.id) ? LIFE_RADIUS_M : isWild(v.id) ? wild(PLACES[v.id]!.world).radius : world(homeWorld(v.id)).radius;
    const s: AlienScene = { scene: old.scene, view: old.view as unknown as OldView, radiusM };
    if (s.view.orb && s.view.star) rim(s.scene, s.view as unknown as Parameters<typeof rim>[1]);
    if (isStudio(v.id)) shine(s.scene, stageOf(v.id), s.view.eye);
    if (made.size >= MOST) made.delete(made.keys().next().value!);
    made.set(key, s);
    return s;
  });
}
/** The old makers tell their terminal what they did. */
function quietly<T>(f: () => T): T { const say = console.log; console.log = () => {}; try { return f(); } finally { console.log = say; LOOK.around = false; LOOK.last = undefined; } }
/** The bare ground of a place of alien-lands and the level of its water, without its things. A gorge and a sheet of glass have none: they are among their things. */
export function bareOf(id: Told | FolkPlace): { bare?: Bare; level: number | null } {
  if (isFolk(id) ? !folkOf(id).look.place.land : !isCousin(id) && sameWorld(id) === 'lyre' && !hasAnimals(id) || id === 'pane' || id === 'table') return { level: null };
  return quietly(() => {
    LOOK.last = isFolk(id) ? folkOf(id).look.place.water ? 'water' : 'ground' : !isCousin(id) && sameWorld(id) === 'rove' ? 'water' : 'ground';
    const said = (scene: Scene) => ({ bare: scene.bare, level: scene.waters[0]?.z ?? null });
    try { return said((isCousin(id) ? cousinView(id) : isFolk(id) ? folkView(id) : isPeopled(id) ? SETTLED[id]!({}) : isTooled(id) ? USED[id.slice(5)]!({}) : hasAnimals(id) ? animalView(id, undefined, {}) : id in OF_HOLM ? VIEWS[OF_HOLM[id]![0]!]!({}) : WORLDVIEWS[id]!({})).scene); } catch (e) { if (e instanceof Enough) return said(e.scene); throw e; }
  });
}
/** The land of a place of studio-worlds with what its things did to it, and its water. */
export function studioLand(id: StudioId): Pick<Scene, 'land' | 'pools'> { return quietly(() => { LOOK.last = 'ground'; try { built(id); } catch (e) { if (e instanceof Enough) return e.scene; throw e; } throw new Error(`${id} told nothing of its ground`); }); }
/** Ground and liquid of a place of studio-life, as its maker asked for them. */
export function lifeLand(id: LifeId | OtherId): World { if (isOther(id)) return alienScene({ id }).scene as World; return quietly(() => { LOOK.last = 'ground'; try { lifeShot(id); } catch (e) { if (e instanceof Enough) return e.scene as World; throw e; } throw new Error(`${id} told nothing of its ground`); }); }
/** Camera and lights of an old picture. Kept, for a scene takes long to make (tools/alien/views.ts). */
export const oldView = (v: AlienView): OldView => isSea(v.id) ? seaView(v.id) : v.cam === 'orbit' && v.id in ORBITS ? { ...orbitView(v.id, wild(PLACES[v.id]!.world).radius) } : (kept as unknown as Record<string, OldView>)[Object.keys(v.words ?? {}).length ? '' : `${v.id}-${v.cam ?? (isWild(v.id) ? 'wide' : isCousin(v.id) ? 'eye' : isOther(v.id) ? 'stand' : OF_HOLM[v.id]?.[0] ?? '')}`] ?? alienScene(v).view;
