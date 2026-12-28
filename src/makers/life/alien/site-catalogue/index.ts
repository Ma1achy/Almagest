import { broken, failed, succeeded, type Result } from '../../../../core/result';
import { type Loading } from '../../../../core/loading/held-file';
// source: old/wild-worlds, old/alien-lands (m, z up)
import { LOOK, Scene, type Vector3 } from '../living-ground/kit.ts';
import { VIEWS } from '../island-ecology/views.ts';
import { type Stage, build } from '../scene-composition/stage.ts';
import { STAGES } from '../scene-composition/stages.ts';
import type { World } from '../biochemistry/matter.ts';
import { readPlace, shot } from '../body-plans/place.ts';
import { WORLDVIEWS } from '../island-ecology/worlds.ts';
import { PLACES } from '../planetary-habitats/places.ts';
import { view, type ViewFault } from '../planetary-habitats/views.ts';
import { recordedWild as wild } from '../planetary-habitats/record.ts';
import { WORLDS as NEAR } from '../earth-analogues/worlds.ts';
import { siteHere, siteSoon } from '../living-ground/sites.ts';
import type { Bare } from '../living-ground/place.ts';
import { ORBITS, orbitView } from './globe';
import { rim, shine } from '../sky/hung';
import kept from './views.json';
import { VIEWS as DESIGNED } from './inhabitants.ts';
import { VIEWS as VESPER } from './vesper.ts';
import { stage } from '../beasts/cases.ts';
import { staging } from '../species/animals';
import { VIEWS as SETTLED } from '../town-plans/views.ts';
import '../town-plans/scene/index.ts';
import { aboveView, isAbove } from '../sky/above';
import { ABOVE_ON, HOMES } from './homes';
import type { World as Home } from '../island-ecology/world.ts';
import { height, make, view as shown, type Built } from '../cultures/make.ts';
import { all as folk, people, type Studio as Folk } from '../cultures/people.ts';
import { VIEWS as USED } from '../machines/views.ts';
import { SCENES as AT_WORK } from '../machines/places.ts';
import { COUSINS, type CousinId, isCousin } from './cousins';
import { ISLE_IDS, ISLE_WORLD, type IsleId, isIsle, isleCamera, isleOf, isleSky } from '../../alien-seas/isles';
import { ALL_SEA_IDS, SEA_IDS, type SeaId, isSea, seaCamera, seaOf, seaSeen } from '../../alien-seas/places';
import { seasCore } from '../../alien-seas/core';
import { TABLE, type TableView, tableHere, tableScene, tableSoon } from '../sky/isles';
import { DARK, type DarkId, isDark, rockHere, rockPlaceOf, rockSoon, rockView } from '../rock-world/index';
import { cousinView } from './cousin-view';
import { OTHERS, type OtherId, isOther, otherView } from '../species/others';

export const STUDIO = ['blanch', 'launder', 'rondel', 'hassock', 'lampstone', 'clerel', 'foreday', 'roundel', 'sizzle', 'burgeon', 'dither', 'foil', 'lapbow', 'octomoss', 'burnel', 'rowel', 'sift', 'staylight', 'druse', 'setfog', 'dangle', 'rimesun', 'seam', 'nilmoor', 'thickair', 'slake', 'nettle', 'loudfall', 'wheeltide', 'aerfrost'] as const;
export type StudioId = (typeof STUDIO)[number];
export const isStudio = (id: string): id is StudioId => (STUDIO as readonly string[]).includes(id);
export const stageOf = (id: StudioId): Stage => STAGES[id[0]!.toUpperCase() + id.slice(1)]!;
const built = (id: StudioId): { scene: Scene; view: Record<string, unknown> } => build(id, stageOf(id), { size: [1600, 900], q: 1, air: '', disc: t => t.of });
export const LIFE = ['cord', 'dawnplain', 'drycharge', 'duskhills', 'falsefloor', 'foamcoast', 'glide', 'hotplate', 'longday', 'sawtooth', 'setting', 'settling', 'swing', 'unfrozen', 'upfall'] as const;
export type LifeId = (typeof LIFE)[number];
export const isLife = (id: string): id is LifeId => (LIFE as readonly string[]).includes(id);
type Told = Exclude<AlienId, StudioId | LifeId | FolkPlace | OtherId | DarkId | IsleId | SeaId>;
type OfLands = Exclude<Told, CousinId>;
type Base = 'limn' | 'tethra' | 'dyad' | 'halyard' | 'mere' | 'salina' | 'ebb' | 'nox' | 'aloft' | 'sel' | 'vesper' | 'lyre' | 'rove' | 'pane' | 'keel' | 'umbra' | 'floor' | 'fungus' | 'patch' | 'belt' | 'table' | 'flood';
const BASES: readonly Base[] = ['limn', 'tethra', 'dyad', 'halyard', 'mere', 'salina', 'ebb', 'nox', 'aloft', 'sel', 'vesper', 'lyre', 'rove', 'pane', 'keel', 'umbra', 'floor', 'fungus', 'patch', 'belt', 'table', 'flood'];
const ON = {
  plain: 'sel', garden: 'sel', gorge: 'lyre', shade: 'vesper', edge: 'vesper',
  'at-grove': 'vesper', 'at-grove-front': 'vesper', 'at-veil': 'vesper', 'at-deadfall': 'vesper', 'at-scroll': 'vesper', 'at-dabble': 'vesper', 'at-coatrack': 'vesper', 'at-cortege': 'vesper', 'at-fanhand': 'vesper', 'at-shadeglider': 'vesper', 'at-lanternbell': 'vesper', company: 'vesper',
  grazers: 'sel', leapers: 'lyre', nest: 'lyre', rollers: 'pane', drifters: 'rove', ringer: 'holm', browsers: 'holm', drink: 'holm', giant: 'holm', hider: 'holm', fliers: 'holm', colony: 'holm',
} as const;
// source: cloud/other-peoples
const PEOPLED = { 'latch-door': 'sel', 'latch-nest': 'sel', 'umbrel-door': 'vesper', 'umbrel-air': 'vesper', 'pend-town': 'lyre', 'pend-door': 'lyre', 'pend-cars': 'lyre', 'thrum-city': 'simmer', 'thrum-door': 'simmer', 'toll-town': 'basin', 'toll-door': 'basin', 'weft-door': 'stillsea', 'weft-air': 'stillsea',
  ...ABOVE_ON } as const;
// source: cloud/alien-technology
const WHERE: Readonly<Record<string, string>> = { sel: 'sel', vesper: 'vesper', night: 'vesper', lyre: 'lyre', simmer: 'simmer', sea: 'stillsea', rock: 'basin' };
export type ToolPlace = `tool-${string}`;
export const TOOL_PLACES = Object.keys(AT_WORK as object).map(k => `tool-${k}` as ToolPlace);
const TOOLED = Object.fromEntries(Object.entries(AT_WORK as Record<string, { place: string }>).map(([k, s]) => [`tool-${k}`, WHERE[s.place]!]));
export const isTooled = (id: string): id is ToolPlace => id in TOOLED;
// source: cloud/studio-peoples
export type FolkPlace = `folk-${string}`;
const FOLK = Object.fromEntries((folk() as (Folk & { look?: unknown })[]).filter(p => p.look).map(p => [`folk-${p.id}`, p])) as Record<string, Folk & { look: { stuff: unknown; place: { land?: unknown[]; water?: { z: number }; light: Record<string, number | number[]>; views: Record<string, { reach?: number; skip?: string[] }> } } }>;
export const FOLK_PLACES = Object.keys(FOLK) as FolkPlace[];
export const isFolk = (id: string): id is FolkPlace => id in FOLK;
export const folkOf = (id: FolkPlace) => FOLK[id]!;
function folkView(id: FolkPlace, cam = 'far') {
  const R = people(id.slice(5)) as Folk & { seed: number; look: { stuff: unknown; place: { land?: unknown[]; views: Record<string, { reach?: number; skip?: string[] }> } } }, L = { stuff: R.look.stuff, place: R.look.place, seed: R.seed } as never, w = R.look.place.views[cam]!, v = shown(L, cam, height((R.look.place.land ?? []) as never, R.seed)) as { eye: Vector3; k: Record<string, unknown> };
  return { scene: (make(L, { eye: v.eye, reach: w.reach ?? 900, skip: w.skip }) as Built).scene, view: v.k };
}
export type PeoplePlace = keyof typeof PEOPLED;
export const PEOPLE_PLACES = Object.keys(PEOPLED) as readonly PeoplePlace[];
export const isPeopled = (id: string): id is PeoplePlace => id in PEOPLED;
const world = (n: string): Home => HOMES[n]!;
export type AnimalPlace = keyof typeof ON;
export const ANIMAL_PLACES = Object.keys(ON) as readonly AnimalPlace[];
export type AlienId = Base | AnimalPlace | PeoplePlace | ToolPlace | FolkPlace | StudioId | LifeId | CousinId | OtherId | DarkId | IsleId | SeaId;
export const ALIENS: readonly AlienId[] = [...BASES, ...ANIMAL_PLACES, ...PEOPLE_PLACES, ...TOOL_PLACES, ...FOLK_PLACES, ...STUDIO, ...LIFE, ...COUSINS, ...OTHERS, ...DARK, ...ISLE_IDS, ...SEA_IDS, ...ALL_SEA_IDS];
export const hasAnimals = (id: AlienId): id is AnimalPlace => id in ON;
export const OF_HOLM: Partial<Record<AlienId, readonly string[]>> = { floor: ['floor-day', 'floor-night'], fungus: ['fungus'], patch: ['patch'], belt: ['dawn', 'below', 'stand', 'falls'], table: TABLE };
export const UNLISTED: readonly AlienId[] = ALL_SEA_IDS;
export const alienHere = (id: AlienId, onHere?: () => void): boolean => isDark(id) ? rockHere(onHere) : id === 'table' ? tableHere(onHere) : isIsle(id) || isSea(id) ? seasCore.here(onHere) : id !== 'belt' || siteHere(onHere);
export const alienSoon = async (id: AlienId): Loading => {
  if (id === 'belt') return siteSoon();
  if (isDark(id)) return rockSoon();
  if (id === 'table') return tableSoon();
  if (isIsle(id) || isSea(id)) return seasCore.soon();
  return succeeded(undefined);
};
export const homeWorld = (id: AlienId): string => isPeopled(id) ? PEOPLED[id] : isTooled(id) ? TOOLED[id]! : hasAnimals(id) ? ON[id] : id === 'umbra' || id in OF_HOLM ? 'holm' : id;
export const sameWorld = (id: OfLands): Base | 'simmer' | 'basin' | 'stillsea' => isPeopled(id) ? PEOPLED[id] : isTooled(id) ? TOOLED[id]! as 'basin' : hasAnimals(id) ? ON[id] === 'holm' ? 'umbra' : ON[id] : id;
export interface AlienView { id: AlienId;   cam?: string; words?: Readonly<Record<string, string>>;   around?: boolean }
export interface OldView { eye: [number, number, number]; look: [number, number, number]; fov: number; size: [number, number]; suns: number[]; [word: string]: unknown }
export interface AlienScene { scene: Scene; view: OldView;   radiusM: number }
export const DARK_RADIUS_M = 1.7 * 6.371e6;
const darkView = (id: DarkId): { scene: Scene; view: Record<string, unknown> } => ({ scene: new Scene(), view: { ...rockView(rockPlaceOf(id)), size: [1600, 1000], sun: [200, -40], suns: [] } });
const isleView = (id: IsleId): { scene: Scene; view: Record<string, unknown> } => { const v = isleOf(id), { el, az, gain } = isleSky(v); return { scene: new Scene(), view: { ...isleCamera(v), size: [1920, 1080], sun: [az, el], suns: [], gain } }; };
const seaView = (id: SeaId): OldView => ({ ...seaCamera(seaOf(id)), size: [1920, 1080], sun: [...seaSeen(seaOf(id)).sun], suns: [] });
function animalView(id: AnimalPlace, cam: string | undefined, words: Record<string, string>) {
  const made = DESIGNED[id] ?? VESPER[id]; if (made) return made(words);
  const shot = (cam ?? 'place') as 'place';
  return staging({ stage: `${id} ${shot}`, words: { ...words } }, () => stage(id, shot, words));
}
export const folkRadius = (id: FolkPlace): number => 6.371e6 * Math.max(0.05, Math.min(1.2, folkOf(id).world.g));
// source: ESTIMATE, world radius not in record
export const LIFE_RADIUS_M = 6e6;
export const cousinRadius = (id: CousinId): number => 6.371e6 * Math.sqrt(NEAR[id]!.g);
const lifeShot = (id: LifeId, cam?: string): { scene: World; view: Record<string, unknown> } => { const { w, view } = shot(readPlace(id), { ...cam && { cam } }); return { scene: w, view }; };
const ebb = PLACES.ebb!;
PLACES.flood = { ...ebb, cams: { wide: ebb.cams.flood! }, build: (sc, w, c, o) => ebb.build(sc, w, c, { ...o, flood: '1' }) };
export const FLOOD_M = 13;
export const isWild = (id: AlienId): boolean => id in PLACES;
const made = new Map<string, AlienScene>(), MOST = 2;
export const sceneKey = (v: AlienView): string => JSON.stringify([v.id, v.cam ?? '', v.words ?? {}, !!v.around]);
export function alienScene(v: AlienView): AlienScene {
  const made = requestScene(v);
  return made.ok ? made.value : broken(`Invalid recorded view ${sceneKey(v)}: ${made.error.kind}`);
}
const nums = (v: unknown): v is readonly number[] => Array.isArray(v) && v.every(x => typeof x === 'number');
function isOldView(v: unknown): v is OldView {
  return typeof v === 'object' && v !== null && 'eye' in v && 'look' in v && 'fov' in v && nums(v.eye) && nums(v.look) && typeof v.fov === 'number';
}
function hasRim(v: OldView): v is OldView & { orb: readonly number[]; star: readonly number[]; sun: readonly number[] } {
  return nums(v.orb) && nums(v.star) && nums(v.sun);
}
export function requestScene(v: AlienView): Result<AlienScene, ViewFault> {
  if (!ALIENS.includes(v.id)) return failed({ kind: 'place', name: v.id });
  const key = sceneKey(v), had = made.get(key);
  if (had) return succeeded(had);
  return quietly(() => {
    LOOK.around = !!v.around;
    const words = { ...v.words };
    const wildView = isWild(v.id) ? view(`${v.id}-${!v.cam || v.cam === 'orbit' ? 'wide' : v.cam}`, words) : undefined;
    if (wildView && !wildView.ok) return wildView;
    const old = isAbove(v.id) ? aboveView(v.id, HOMES[homeWorld(v.id)]!.radius) : isPeopled(v.id) ? SETTLED[v.id]!(words) : isTooled(v.id) ? USED[v.id.slice(5)]!(words) : isFolk(v.id) ? folkView(v.id, v.cam) : isDark(v.id) ? darkView(v.id) : v.id === 'table' ? tableScene((v.cam ?? 'wide') as TableView, words) : isIsle(v.id) ? isleView(v.id) : isSea(v.id) ? { scene: new Scene(), view: seaView(v.id) } : isOther(v.id) ? otherView(v.id, v.cam) : isCousin(v.id) ? cousinView(v.id, v.cam) : hasAnimals(v.id) ? animalView(v.id, v.cam, words) : isStudio(v.id) ? built(v.id) : isLife(v.id) ? lifeShot(v.id, v.cam) : wildView ? wildView.value : v.id in OF_HOLM ? VIEWS[v.cam ?? OF_HOLM[v.id]![0]!]!(words) : WORLDVIEWS[v.id]!(words), radiusM = isFolk(v.id) ? folkRadius(v.id) : isOther(v.id) ? LIFE_RADIUS_M : isDark(v.id) ? DARK_RADIUS_M : isIsle(v.id) ? ISLE_WORLD.radiusM : isSea(v.id) ? seaSeen(seaOf(v.id)).world.radiusM : isCousin(v.id) ? cousinRadius(v.id) : isStudio(v.id) ? stageOf(v.id).R : isLife(v.id) ? LIFE_RADIUS_M : isWild(v.id) ? wild(PLACES[v.id]!.world).radius : world(homeWorld(v.id)).radius;
    if (!isOldView(old.view)) broken(`Malformed view for ${sceneKey(v)}`);
    const s: AlienScene = { scene: old.scene, view: old.view, radiusM };
    if (isPeopled(v.id)) s.scene.people = v.id.split('-')[0]!;
    if (hasRim(s.view)) rim(s.scene, s.view);
    if (isStudio(v.id)) shine(s.scene, stageOf(v.id), s.view.eye);
    if (made.size >= MOST) made.delete(made.keys().next().value!);
    made.set(key, s);
    return succeeded(s);
  });
}
function quietly<T>(f: () => T): T { const say = console.log; console.log = () => {}; try { return f(); } finally { console.log = say; LOOK.around = false; LOOK.last = undefined; } }
export function bareOf(id: Told | FolkPlace): { bare?: Bare; level: number | null } {
  if (isAbove(id) || (isFolk(id) ? !folkOf(id).look.place.land : !isCousin(id) && sameWorld(id) === 'lyre' && !hasAnimals(id) || id === 'pane' || id === 'table')) return { level: null };
  return quietly(() => {
    LOOK.last = isFolk(id) ? folkOf(id).look.place.water ? 'water' : 'ground' : !isCousin(id) && sameWorld(id) === 'rove' ? 'water' : 'ground';
    const said = (scene: Scene) => ({ bare: scene.bare, level: scene.waters[0]?.z ?? null });
    return said((isCousin(id) ? cousinView(id) : isFolk(id) ? folkView(id) : isPeopled(id) ? SETTLED[id]!({}) : isTooled(id) ? USED[id.slice(5)]!({}) : hasAnimals(id) ? animalView(id, undefined, {}) : id in OF_HOLM ? VIEWS[OF_HOLM[id]![0]!]!({}) : WORLDVIEWS[id]!({})).scene);
  });
}
export function studioLand(id: StudioId): Pick<Scene, 'land' | 'pools'> { return quietly(() => { LOOK.last = 'ground'; return built(id).scene; }); }
export function lifeLand(id: LifeId | OtherId): World { if (isOther(id)) return alienScene({ id }).scene as World; return quietly(() => { LOOK.last = 'ground'; return lifeShot(id).scene; }); }
export const keptAs = (v: AlienView): string => `${v.id}-${v.cam ?? (isWild(v.id) ? 'wide' : isCousin(v.id) ? 'eye' : isOther(v.id) ? 'stand' : OF_HOLM[v.id]?.[0] ?? '')}${Object.entries(v.words ?? {}).map(([k, x]) => ` ${k}=${x}`).join('')}`;
const KEPT: Readonly<Record<string, unknown>> = kept;
const keptView = (key: string): OldView | undefined => { const v = KEPT[key]; return isOldView(v) ? v : undefined; };
export const oldView = (v: AlienView): OldView => isSea(v.id) ? seaView(v.id) : v.cam === 'orbit' && v.id in ORBITS ? { ...orbitView(v.id, wild(PLACES[v.id]!.world).radius) } : keptView(keptAs(v)) ?? alienScene(v).view;
