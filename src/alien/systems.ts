/** The imagined worlds by name, for a list that shows them only when they are asked for (as SYSTEMS of photometric/body/living/scenes.ts). None is met otherwise. */
import type { CameraState } from '../core/camera';
import type { BodyScene } from '../photometric/body/scene';
import { readPlace } from './old/studio-life/place.ts';
import { ANIMAL_PLACES, type AlienId, type AlienView, LIFE, OF_HOLM, STUDIO, alienSoon } from './places';
import studio from './studio.json';
import { alienCamera, alienWorld } from './worlds';

export interface AlienSystem { id: string; name: string; /** The place as a picture was made of it. */ view: AlienView; /** Until its land can be asked. */ soon(): Promise<void>; make(): BodyScene; camera(scene: BodyScene, kpcPerUnit?: number): Partial<CameraState> }
const big = (s: string) => s[0]!.toUpperCase() + s.slice(1).replaceAll('-', ' ');
const one = (id: AlienId, name: string, cam?: string): AlienSystem => { const view: AlienView = { id, ...cam && { cam } }; return { id: `alien-${id}${cam ? `-${cam}` : ''}`, name, view, soon: () => alienSoon(id), make: () => alienWorld(view), camera: (scene, k) => alienCamera(scene, view, k) }; };
const HOLM: Record<string, string> = { 'floor-day': 'Great forest by day', 'floor-night': 'Great forest by night', fungus: 'Fungus wood', patch: 'Log at night', dawn: 'Floating land at dawn', below: 'Under floating land', stand: 'On floating land', falls: 'Fall from floating land' };
export const ALIEN_SYSTEMS: readonly AlienSystem[] = [
  ...(['tethra', 'limn', 'mere', 'dyad', 'halyard', 'salina', 'nox', 'ebb', 'sel', 'vesper', 'keel', 'umbra', 'rove', 'lyre', 'pane', 'aloft'] as const).map(id => one(id, big(id), id === 'halyard' ? 'close' : undefined)),
  ...Object.entries(OF_HOLM).flatMap(([id, cams]) => cams.map(cam => one(id as AlienId, HOLM[cam]!, cam))),
  ...STUDIO.map(id => one(id, studio[id].name)), ...LIFE.map(id => one(id, readPlace(id).name.split(':')[0]!)), ...ANIMAL_PLACES.map(id => one(id, big(id))),
];
