/**
 * Where the alien seas are seen from, and what each old picture says of its world, water and light, without their maker, for the page. places.json is what the maker says of itself (makers/alien-seas/core/src/floor.rs `facts`),
 * written by tools/alien-seas/places.ts. Metres; z up from the mean sea. Imagined: nobody meets one who does not ask for it by name.
 */
import facts from './places.json';

export type SeaV3 = [number, number, number];
export interface SeaWorld { name: string; seed: number; radiusM: number; gravity: number; /** K. */ star: number; /** W m-2. */ flux: number; dayS: number; locked: boolean; /** Pa. */ pressure: number; /** K. */ warmth: number; /** Mean depth of the sea and ice over it, m. */ deep: number; ice: number; oxygen: boolean }
/** A lamp that is carried with the eye: from it to the right, up and ahead, m, and where it points, the same way; light on a card a metre ahead over that of the star; half angles of its bright middle and of its edge, 0 where it shines all round; how white. */
export interface SeaLamp { at: SeaV3; to: SeaV3; power: number; hot: number; edge: number; warm: number }
export interface SeaSeen {
  world: SeaWorld; form: string;
  /** Depth of the floor on the maker's own axes, whose zero lies `under` metres down, so that millimetres survive. */ depth: number; under: number;
  /** On those axes; bearing, pitch and width of the view, degrees. */ eye: SeaV3; az: number; pitch: number; fov: number;
  /** Bearing and height of the star, degrees. */ sun: [number, number]; gain: number; sunless: boolean;
  /** Thickness of the ice, m, and share of the daylight that passes it. */ lid: number; pass: number; /** m/s. */ wind: number;
  sea: { chl: number; cdom: number; silt: number; chalk: number }; /** What else its water takes: middle and half width, nm, and strength, 1/m. */ dyes: SeaV3[]; /** White scatter, 1/m. */ milk: number;
  /** How uneven the water is; sheets of cloudier water: height, half thickness, m, and how much more. */ murk: number; strata: SeaV3[]; /** Drifting pieces a cubic metre. */ specks: number;
  lamps: SeaLamp[]; /** Way to each, half its width, rad, m to it, share it sends back. */ /** mm an hour. */ rain?: number; moons: { to: SeaV3; half: number; far: number; albedo: number }[]; ev: number; wb: number;
}
const FACTS = facts as unknown as Readonly<Record<string, SeaSeen>>;
/** The makers' own names. The last four are sheets of studies. */
export const SEA_PLACES = ['shallows', 'stalks', 'rafts', 'twilight', 'cave', 'brine', 'vents', 'giant', 'dark', 'ice', 'soda', 'purple', 'gaze', 'hoops', 'window', 'climb', 'climb-dusk', 'climb-midnight', 'skin', 'skin-red', 'line', 'study-bodies', 'study-sheet', 'study-walk', 'study-grow'] as const;
export type SeaPlace = typeof SEA_PLACES[number];
/** Views of the world that is all sea, 4546B (cloud/ocean-world, makers/alien-seas/core/planet-ocean/src/porter/zones.rs). They open by their names and stand in no list until the owner says so. */
export const ALL_SEA_PLACES = ['eaves', 'keel', 'keel-night', 'alone', 'calm', 'dawn', 'rise', 'break', 'fall', 'quarry', 'drowned', 'roof', 'icefront', 'bench', 'rains', 'dusk', 'still'] as const;
export type AllSeaPlace = typeof ALL_SEA_PLACES[number];
/** A view of either, as a place of a world holds it. */
export type SeaView = SeaPlace | `all-sea-${AllSeaPlace}`;
export const isAllSea = (v: SeaView): v is `all-sea-${AllSeaPlace}` => v.startsWith('all-sea-');
/** The same as places of the engine (makers/alien/places/index.ts). */
export type SeaId = `sea-${SeaPlace}` | `all-sea-${AllSeaPlace}`;
export const SEA_IDS = SEA_PLACES.map((v): SeaId => `sea-${v}`), ALL_SEA_IDS = ALL_SEA_PLACES.map((v): SeaId => `all-sea-${v}`);
const IDS: ReadonlySet<string> = new Set([...SEA_IDS, ...ALL_SEA_IDS]);
export const isSea = (id: string): id is SeaId => IDS.has(id);
export const seaOf = (id: SeaId): SeaView => (id.startsWith('sea-') ? id.slice(4) : id) as SeaView;
export const seaSeen = (v: SeaView): SeaSeen => FACTS[v]!;
/** The camera of the old picture; the width of the view is that of a picture 16 by 9. */
export function seaCamera(v: SeaView): { eye: SeaV3; look: SeaV3; fov: number } {
  const { eye: [x, y, z], under, az, pitch, fov } = seaSeen(v), a = az * Math.PI / 180, p = pitch * Math.PI / 180, h = z - under;
  return { eye: [x, y, h], look: [x + 10 * Math.cos(a) * Math.cos(p), y + 10 * Math.sin(a) * Math.cos(p), h + 10 * Math.sin(p)], fov };
}
/** Where a lamp of the picture hangs and which way it points, on the axes of the place, z from the mean sea (makers/alien-seas/core/planet-ocean/src/dive/trace.rs `lamp_at`). */
export function lampStands(v: SeaView, l: SeaLamp): { at: SeaV3; to: SeaV3 } {
  const { az, pitch } = seaSeen(v), a = az * Math.PI / 180, p = pitch * Math.PI / 180, f = [Math.cos(a) * Math.cos(p), Math.sin(a) * Math.cos(p), Math.sin(p)], r = [Math.sin(a), -Math.cos(a), 0], u = [-Math.cos(a) * Math.sin(p), -Math.sin(a) * Math.sin(p), Math.cos(p)];
  const out = (q: SeaV3): SeaV3 => [0, 1, 2].map(i => r[i]! * q[0] + u[i]! * q[1] + f[i]! * q[2]) as SeaV3, { eye } = seaCamera(v), at = out(l.at), to = out(l.to), n = Math.hypot(...to);
  return { at: [eye[0] + at[0], eye[1] + at[1], eye[2] + at[2]], to: [to[0] / n, to[1] / n, to[2] / n] };
}
