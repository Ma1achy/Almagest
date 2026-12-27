/** The imagined worlds by name, for a list that shows them only when they are asked for (as SYSTEMS of kinds/planet/living/scenes.ts). None is met otherwise. */
import type { CameraState } from '../../core/camera/state';
import type { BodyScene } from '../../engine/worlds/scene';
import { readPlace } from './studio-life/place.ts';
import { ANIMAL_PLACES, FOLK_PLACES, PEOPLE_PLACES, TOOL_PLACES, folkOf, type PeoplePlace, type AlienId, type AlienView, LIFE, OF_HOLM, STUDIO, alienSoon } from './places';
import studio from './places/studio.json';
import { ORBITS } from './places/globe';
import { COUSINS } from './places/cousins';
import { OTHERS } from './life/others';
import { ISLES } from '../alien-seas/isles';
import { ALL_SEA_PLACES, SEA_PLACES } from '../alien-seas/places';
import { DARK } from './rock-world';
import { alienCamera, alienWorld } from './places/worlds';

export interface AlienSystem { id: string; name: string; /** The place as a picture was made of it. */ view: AlienView; /** Until its land can be asked. */ soon(): Promise<void>; make(): BodyScene; /** By which other sense its picture is made. */ sensed?: BodyScene['sensed']; camera(scene: BodyScene, kpcPerUnit?: number): Partial<CameraState> }
const big = (s: string) => s[0]!.toUpperCase() + s.slice(1).replaceAll('-', ' ');
const one = (id: AlienId, name: string, cam?: string): AlienSystem => { const view: AlienView = { id, ...cam && { cam } }; return { id: `alien-${id}${cam ? `-${cam}` : ''}`, name, view, soon: () => alienSoon(id), make: () => alienWorld(view), camera: (scene, k) => alienCamera(scene, view, k) }; };
/** A place of a people again: at another age, or by another sense. */
function told(id: PeoplePlace, as: string, name: string, { words, sensed }: { words?: AlienView['words']; sensed?: BodyScene['sensed'] }): AlienSystem {
  const view: AlienView = { id, ...words && { words } }, make = () => ({ ...alienWorld(view), ...sensed && { sensed } });
  return { id: `alien-${id}-${as}`, name, view, soon: () => alienSoon(id), make, ...sensed && { sensed }, camera: (scene, k) => alienCamera(scene, view, k) };
}
const PEOPLES: Record<PeoplePlace, string> = { 'latch-door': 'Doors in a clay bank', 'latch-nest': 'Nest in a river bank', 'umbrel-door': 'Terrace in the dusk', 'umbrel-air': 'City on the hill of dusk', 'pend-town': 'Hanging town', 'pend-door': 'House on cords', 'pend-cars': 'Two cars in the gorge', 'thrum-city': 'Floating city', 'thrum-door': 'Under the floating city', 'toll-town': 'Town by the vents', 'toll-door': 'Wall in the dark', 'weft-door': 'House in the stream', 'weft-air': 'City under the sea', 'latch-orbit': 'River bank from 12 km', 'umbrel-orbit': 'Terraces from 16 km', 'pend-orbit': 'Gorge from 40 km', 'thrum-orbit': 'Warm air from 420 km', 'weft-orbit': 'Bloom in the sea from 1,100 km' };
const TOOLS: Record<string, string> = { yard: 'Yard of a clay bank', terrace: 'Water engine on a terrace', 'sea-yard': 'Wall laid in the sea', court: 'Sung floor', hoop: 'Lamp on the frozen side', 'ice-road': 'Hauler on the ice', 'wind-yard': 'Turning garden in the wind', 'cord-foot': 'Foot of a cord', 'sky-lane': 'Ring wings', keeping: 'What the floating city keeps', gate: 'Gate in the sea', reef: 'Memory reef', shaft: 'Drill in the dark', station: 'Station in the dark', asking: 'Asked clay', 'ice-lane': 'Sledge at the edge of the light', kitchen: 'Kitchen lit by pipes' };
const HOLM: Record<string, string> = { 'floor-day': 'Great forest by day', 'floor-night': 'Great forest by night', fungus: 'Fungus wood', patch: 'Log at night', dawn: 'Floating land at dawn', below: 'Under floating land', stand: 'On floating land', falls: 'Fall from floating land', wide: 'The Sundered Table', bridge: 'Bridge between floating rocks', ledge: 'Ledge of a floating rock', close: 'Plants on a bridge', evening: 'The Sundered Table in the evening', life: 'Hanging gardens' };
const ISLE_NAMES: Record<string, string> = { air: 'Sea island from the air', shore: 'Shore of a sea island', below: 'Under a sea island', group: 'Sea islands', storm: 'Sea island in a storm', cave: 'Cave in a sea island', night: 'Under a sea island by night', 'close-quill': 'Quill of a sea island', 'close-root': 'Roots of a pumice raft', sinking: 'Sinking island', raft: 'Pumice raft', bog: 'Reed bog afloat', old: 'Old living island', leaning: 'Leaning island', 'old-below': 'Under the old living island', line: 'Waterline of a sea island', side: 'Sea island from the side, under water', split: 'Half under water', cross: 'Fringe of a sea island', swell: 'Sea island in a swell' };
const SEA_NAMES: Record<typeof SEA_PLACES[number], string> = { shallows: 'Shallows of an alien sea', stalks: 'Forest of stalks', rafts: 'Under floating mats', twilight: 'Slope in the twilight', cave: 'Hanging garden in a sea cave', brine: 'Lake on the sea floor', vents: 'Hot springs of the deep', giant: 'The sifter', dark: 'Meadow of living lamps', ice: 'Life under the ice', soda: 'Towers of a soda sea', purple: 'Purple sea', gaze: 'Sea under a red star', hoops: 'Hoops of rock', window: 'The sky from under the sea', climb: 'The layer that climbs at dusk', 'climb-dusk': 'The climbing layer, at dusk', 'climb-midnight': 'The climbing layer, at midnight', skin: 'Sails on an alien sea', 'skin-red': 'Sails under a red star', line: 'Alien shallows at the waterline', 'study-bodies': 'Twelve swimmers', 'study-sheet': 'Founding swimmers of one sea', 'study-walk': 'Walkers of the sea floor', 'study-grow': 'Reef builders' };
export const ALIEN_SYSTEMS: readonly AlienSystem[] = [
  ...(['tethra', 'limn', 'mere', 'dyad', 'halyard', 'salina', 'nox', 'ebb', 'sel', 'vesper', 'keel', 'umbra', 'rove', 'lyre', 'pane', 'aloft'] as const).map(id => one(id, big(id), id === 'halyard' ? 'close' : undefined)),
  ...Object.entries(OF_HOLM).flatMap(([id, cams]) => cams!.map(cam => one(id as AlienId, (id === 'table' && cam === 'below' ? 'Under the Sundered Table' : HOLM[cam]!), cam))),
  ...STUDIO.map(id => one(id, studio[id].name)), ...LIFE.map(id => one(id, readPlace(id).name.split(':')[0]!)), ...Object.keys(ORBITS).map(id => one(id as AlienId, `${big(id)} from orbit`, 'orbit')), one('flood', 'Ebb at flood'), ...ANIMAL_PLACES.map(id => one(id, big(id))), ...ISLES.map(v => one(`isle-${v}`, ISLE_NAMES[v] ?? big(v))), ...SEA_PLACES.map(v => one(`sea-${v}`, SEA_NAMES[v])), ...DARK.map((id, k) => one(id, `Dark world ${k + 1}`)),
  ...([[COUSINS, 'eye'], [OTHERS, 'stand']] as const).flatMap(([ids, at]) => ids.flatMap(id => [one(id, big(id), at), one(id, `${big(id)}, a wide view`, 'wide'), one(id, `${big(id)}, close by`, 'close')])),
  ...PEOPLE_PLACES.map(id => one(id, PEOPLES[id])),
  told('umbrel-air', 'young', 'The hill of dusk when it was young', { words: { year: '700' } }), told('umbrel-air', 'ruin', 'The hill of dusk, left for 900 years', { words: { left: '900' } }),
  told('latch-nest', 'heat', 'Nest in a river bank, by warmth', { sensed: { sense: 'heat', senseCold: -22, senseWarm: 30 } }), told('umbrel-air', 'heat', 'City on the hill of dusk, by warmth', { sensed: { sense: 'heat', senseCold: -12, senseWarm: 30 } }),
  told('thrum-city', 'heat', 'Floating city, by warmth', { sensed: { sense: 'heat', senseCold: 20, senseWarm: 75 } }), told('toll-door', 'echo', 'Wall in the dark, by echoes', { sensed: { sense: 'sound' } }), told('toll-town', 'echo', 'Town by the vents, by echoes', { sensed: { sense: 'sound' } }),
  ...TOOL_PLACES.map(id => one(id, TOOLS[id.slice(5)] ?? big(id.slice(5)))), ...FOLK_PLACES.map(id => one(id, folkOf(id).name)),
];
/** What opens by its name alone: views of 4546B, the world that is all sea. */
export const UNLISTED_SYSTEMS: readonly AlienSystem[] = ALL_SEA_PLACES.map(v => one(`all-sea-${v}`, `4546B, ${v.replaceAll('-', ' ')}`));
