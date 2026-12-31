// source: tools/build/alien/seas-places.ts (metres, z up from mean sea)
import { broken } from '../../../core/result';
import { REEF_PLACES, type ReefPlace, reefPlaceSeen } from '../reef/places';
import facts from './places.json';

type Metres = number;
type Seconds = number;
type MetresPerS = number;
type MetresPerS2 = number;
type Kelvin = number;
type WattsPerM2 = number;
type Pascals = number;
type Degrees = number;
type Radians = number;
type PerMetre = number;
type PerM3 = number;
type MillimetresPerHour = number;

export type SeaV3 = [number, number, number];

export interface SeaWorld {
  name: string;
  seed: number;
  radiusM: Metres;
  gravity: MetresPerS2;
  star: Kelvin;
  flux: WattsPerM2;
  dayS: Seconds;
  locked: boolean;
  pressure: Pascals;
  warmth: Kelvin;
  deep: Metres;
  ice: Metres;
  oxygen: boolean;
}

export interface SeaLamp {
  at: SeaV3;
  to: SeaV3;
  power: number;
  hot: Radians;
  edge: Radians;
  warm: number;
}

export interface SeaSeen {
  world: SeaWorld;
  form: string;
  depth: Metres;
  under: Metres;
  eye: SeaV3;
  az: Degrees;
  pitch: Degrees;
  fov: Degrees;
  sun: [azimuthDeg: Degrees, elevationDeg: Degrees];
  gain: number;
  sunless: boolean;
  lid: Metres;
  pass: number;
  wind: MetresPerS;
  sea: { chl: number; cdom: number; silt: number; chalk: number };
  dyes: SeaV3[];
  milk: PerMetre;
  murk: number;
  strata: SeaV3[];
  specks: PerM3;
  lamps: SeaLamp[];
  rain?: MillimetresPerHour;
  moons: { to: SeaV3; half: Radians; far: Metres; albedo: number }[];
  ev: number;
  wb: number;
}

const vec3 = (values: readonly number[], label: string): SeaV3 => {
  if (values.length !== 3) broken(`expected 3 numbers for ${label}`);
  return [values[0]!, values[1]!, values[2]!];
};

const vec2 = (values: readonly number[], label: string): [number, number] => {
  if (values.length !== 2) broken(`expected 2 numbers for ${label}`);
  return [values[0]!, values[1]!];
};

type RawSeen = typeof facts[keyof typeof facts];

const readSeen = (id: string, raw: RawSeen): SeaSeen => ({
  ...raw,
  eye: vec3(raw.eye, `${id}.eye`),
  sun: vec2(raw.sun, `${id}.sun`),
  dyes: raw.dyes.map((d, i) => vec3(d, `${id}.dyes[${i}]`)),
  strata: raw.strata.map((s, i) => vec3(s, `${id}.strata[${i}]`)),
  lamps: raw.lamps.map((l, i) => ({
    ...l,
    at: vec3(l.at, `${id}.lamps[${i}].at`),
    to: vec3(l.to, `${id}.lamps[${i}].to`),
  })),
  moons: raw.moons.map((m, i) => ({
    ...m,
    to: vec3(m.to, `${id}.moons[${i}].to`),
  })),
});

const FACTS: Readonly<Record<string, SeaSeen>> = Object.fromEntries(
  Object.entries(facts).map(([id, raw]) => [id, readSeen(id, raw)]),
);

export const SEA_PLACES = [
  'shallows', 'stalks', 'rafts', 'twilight', 'cave', 'brine', 'vents', 'giant', 'dark', 'ice', 'soda', 'purple',
  'gaze', 'hoops', 'window', 'climb', 'climb-dusk', 'climb-midnight', 'skin', 'skin-red', 'line',
  'study-bodies', 'study-sheet', 'study-walk', 'study-grow',
] as const;
export type SeaPlace = typeof SEA_PLACES[number];
// source: cloud/ocean-world porter/zones.rs
export const ALL_SEA_PLACES = [
  'eaves', 'keel', 'keel-night', 'alone', 'calm', 'dawn', 'rise', 'break', 'fall',
  'quarry', 'drowned', 'roof', 'icefront', 'bench', 'rains', 'dusk', 'still',
] as const;
export type AllSeaPlace = typeof ALL_SEA_PLACES[number];
export type SeaView = SeaPlace | `all-sea-${AllSeaPlace}` | ReefPlace;
const REEFS: ReadonlySet<string> = new Set(REEF_PLACES);
export const isReef = (view: SeaView): view is ReefPlace => REEFS.has(view);
export const isAllSea = (v: SeaView): v is `all-sea-${AllSeaPlace}` => v.startsWith('all-sea-');
export type SeaId = `sea-${SeaPlace | ReefPlace}` | `all-sea-${AllSeaPlace}`;
export const SEA_IDS = [...SEA_PLACES, ...REEF_PLACES].map((v): SeaId => `sea-${v}`);
export const ALL_SEA_IDS = ALL_SEA_PLACES.map((v): SeaId => `all-sea-${v}`);
const IDS: ReadonlySet<string> = new Set([...SEA_IDS, ...ALL_SEA_IDS]);
export const isSea = (id: string): id is SeaId => IDS.has(id);
export const seaOf = (id: SeaId): SeaView => (id.startsWith('sea-') ? id.slice(4) : id) as SeaView;
const reefs = new Map<ReefPlace, SeaSeen>();
export function seaSeen(view: SeaView): SeaSeen {
  if (!isReef(view)) return FACTS[view]!;
  let seen = reefs.get(view);
  if (!seen) reefs.set(view, seen = reefPlaceSeen(view));
  return seen;
}

export function seaCamera(v: SeaView): { eye: SeaV3; look: SeaV3; fov: number } {
  const { eye: [x, y, z], under, az, pitch, fov } = seaSeen(v);
  const azRad = az * Math.PI / 180;
  const pitchRad = pitch * Math.PI / 180;
  const heightM = z - under;
  return {
    eye: [x, y, heightM],
    look: [
      x + 10 * Math.cos(azRad) * Math.cos(pitchRad),
      y + 10 * Math.sin(azRad) * Math.cos(pitchRad),
      heightM + 10 * Math.sin(pitchRad),
    ],
    fov,
  };
}

export function lampStands(v: SeaView, lamp: SeaLamp): { at: SeaV3; to: SeaV3 } {
  const { az, pitch } = seaSeen(v);
  const azRad = az * Math.PI / 180;
  const pitchRad = pitch * Math.PI / 180;
  const forward: SeaV3 = [Math.cos(azRad) * Math.cos(pitchRad), Math.sin(azRad) * Math.cos(pitchRad), Math.sin(pitchRad)];
  const right: SeaV3 = [Math.sin(azRad), -Math.cos(azRad), 0];
  const up: SeaV3 = [-Math.cos(azRad) * Math.sin(pitchRad), -Math.sin(azRad) * Math.sin(pitchRad), Math.cos(pitchRad)];
  const toWorld = (q: SeaV3): SeaV3 => [
    right[0] * q[0] + up[0] * q[1] + forward[0] * q[2],
    right[1] * q[0] + up[1] * q[1] + forward[1] * q[2],
    right[2] * q[0] + up[2] * q[1] + forward[2] * q[2],
  ];
  const { eye } = seaCamera(v);
  const at = toWorld(lamp.at);
  const to = toWorld(lamp.to);
  const norm = Math.hypot(to[0], to[1], to[2]);
  return {
    at: [eye[0] + at[0], eye[1] + at[1], eye[2] + at[2]],
    to: [to[0] / norm, to[1] / norm, to[2] / norm],
  };
}
