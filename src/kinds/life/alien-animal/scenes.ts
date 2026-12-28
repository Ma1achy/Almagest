import { placedAnimal } from '../../../engine/simulate/life/fauna/placement';
import type { KindScene } from '../../../engine/run/things/scene';
import { onSite } from '../../../engine/run/things/scene';
import { PICTURES } from '../../../makers/life/fauna/aloft/pictures.ts';
import { CLIPS } from '../../../makers/life/fauna/aloft/picture';
import { airClip, airScene } from '../../../engine/simulate/life/fauna/aloft-scenes';
import { CASTS } from '../../../makers/life/fauna/cast/casts';
import { GROUPS } from '../../../makers/life/fauna/cast/groups';
import { castScene, groupScene, sheetScene, spotScene } from '../../../engine/simulate/life/fauna/cast-scenes';
import { SPOTS } from '../../../makers/life/fauna/cast/spots';
import { animalsOf } from '../../../makers/life/alien/species/animals';
import { ANIMAL_PLACES, alienScene, type AnimalPlace } from '../../../makers/life/alien/site-catalogue';
import { COUSINS, type CousinId } from '../../../makers/life/alien/site-catalogue/cousins';
import { DESIGNS } from '../../../makers/life/fauna/plans/bodies';
import type { Vector3 } from '../../../makers/life/fauna/plans/kit';
import type { Being } from '../../../makers/life/fauna/plans/words';
import { STUDIES } from '../../../makers/life/fauna/counts';
import { after, sizeTurn, type Animal, type Part } from '../../../engine/simulate/life/fauna/kind';

const HERE = onSite(0, [0, 0, 0], 0).place, rad = Math.PI / 180, SHAPE = 10 / 16;
const high = (wide: number, shape = SHAPE) => 2 / rad * Math.atan(Math.tan(wide * rad / 2) * shape);
const bearing = (az: number) => (((90 - az) % 360) + 360) % 360;
function study(design: string, pose: string, name: string, more: Partial<Being> = {}): KindScene<Animal, Part> {
  const ten = design in TEN_WORLD;
  const wall = design === 'fanhand';
  const az = wall ? 24 : -48;
  const el = ten ? 6 : 8;
  const a = az * rad;
  const e = el * rad;
  const b = STUDIES[design] ?? [[-1, -1, 0], [1, 1, 2]];
  const lo: Vector3 = [b[0]![0]!, b[0]![1]!, b[0]![2]!];
  const hi: Vector3 = [b[1]![0]!, b[1]![1]!, b[1]![2]!];
  const big = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  const low = Math.max(0, lo[2]);
  const mid: Vector3 = [(lo[0] + hi[0]) / 2, ten ? (lo[1] + hi[1]) / 2 : 0, (low + hi[2]) / 2 - 0.02 * big];
  const wide = ten
    ? 1.14 * Math.max(Math.abs(Math.sin(a)) * (hi[0] - lo[0]) + Math.abs(Math.cos(a)) * (hi[1] - lo[1]), 1.6 * (hi[2] - low))
    : 1.12 * Math.max(Math.hypot(hi[0] - lo[0], 0.4 * (hi[1] - lo[1])), 1.6 * (hi[2] - low));
  const D = wide / 2 / Math.tan(11 * rad);
  return {
    name,
    get items() { return placedAnimal(1, HERE, { design, pose, ...more }); },
    eye: [mid[0] + D * Math.cos(a) * Math.cos(e), mid[1] + D * Math.sin(a) * Math.cos(e), Math.max(0.05, mid[2] + D * Math.sin(e))],
    to: mid,
    fovDeg: high(22),
    sun: { heightDeg: ten ? 26 : 24, azimuthDeg: bearing(az + (ten ? 62 : 75)) },
  };
}
const TEN_WORLD = Object.fromEntries(Object.entries(DESIGNS).filter(([, d]) => d.soil).map(([n]) => [n, 1]));
function placed(id: AnimalPlace | CousinId, cam?: 'body' | 'face' | 'wide' | 'eye' | 'close'): KindScene<Animal, Part> {
  const at = { id, ...cam && { cam } }, view = () => alienScene(at).view; let made: KindScene<Animal, Part>['items'] | undefined;
  return {
    name: cam ? `${id} ${cam}` : `in ${id}`, get items() { return made ??= animalsOf(alienScene(at).scene).flatMap(({ being, m }, n) => { const { size, turn } = sizeTurn(m); return placedAnimal(n, { frame: HERE.frame, offset: [m[3]!, m[7]!, m[11]!], turn: after(HERE.turn, turn) }, being, { size }); }); },
    get eye() { return view().eye; }, get to() { return view().look; }, get fovDeg() { const { fov, size } = view(); return high(fov, size[1] / size[0]); }, get sun() { const [az, el] = view().sun as [number, number]; return { heightDeg: el, azimuthDeg: bearing(az) }; }, ...(id in LIKE || cam) && { like: [(LIKE as Record<string, string>)[id] ?? `earth-cousins-images/${id}-${cam}`] },
  };
}
const LIKE: Partial<Record<AnimalPlace, string>> = Object.fromEntries(['grazers', 'ringer', 'browsers', 'leapers', 'drink', 'nest', 'rollers', 'giant', 'hider', 'fliers', 'drifters', 'colony'].map(n => [n, `alien-beasts-images/${n}-place`]));
const drawn = Object.entries(DESIGNS).filter(([, d]) => d.coat);
const heavy = (s: KindScene<Animal, Part>): KindScene<Animal, Part> => Object.defineProperty(s, 'heavy', { value: true, enumerable: true });
export const scenes: readonly KindScene<Animal, Part>[] = [
  study('threestep', 'alert', 'threestep'), ...[
  ...drawn.flatMap(([n, d]) => Object.keys(d.poses).map(p => study(n, p, `${n} ${p}`))),
  ...drawn.map(([n]) => study(n, 'clip', `${n} moving`)),
  ...Object.keys(DESIGNS).filter(n => n.startsWith('first ')).map(n => study(n, 'stand', n)),
  ...ANIMAL_PLACES.map(id => placed(id)), ...COUSINS.flatMap(id => (['wide', 'eye', 'close'] as const).map(cam => placed(id, cam))),
  ...(['grazers', 'ringer', 'browsers', 'leapers', 'rollers', 'giant', 'hider', 'fliers', 'drifters', 'colony'] as const).map(id => placed(id, 'body')), ...(['grazers', 'browsers', 'rollers', 'hider'] as const).map(id => placed(id, 'face')),
  ].map(heavy),
  ...Object.keys(CASTS).filter(c => CASTS[c]!.imagined).map(c => castScene(c, `dinosaurs-images/finished/${c}`)), ...Object.keys(SPOTS).map(spotScene), ...['lyre', 'sel', 'vesper'].flatMap(w => [sheetScene(w), sheetScene(w, true)]), ...Object.keys(GROUPS).map(groupScene), ...Object.keys(PICTURES).map(airScene), ...Object.keys(CLIPS).map(airClip),
];
