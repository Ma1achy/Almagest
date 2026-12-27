export type Vector3 = readonly [number, number, number];
export type Quat = readonly [x: number, y: number, z: number, w: number];

export const NONE = 0xffffffff;
export const NONE16 = 0xffff;

export interface SolidHeat {
  heldJKgK: number;
  ledWMK: number;
  expansionPerK?: number;
}
export interface Bed {
  bearingPa: number;
  pieceM: number;
  rattleShare: number;
  softensAtK?: number;
}
export interface Solid {
  densityKgM3: number;
  youngPa: number;
  poisson: number;
  lossFactor: number;
  flowResistivityPaSM2?: number;
  heat: SolidHeat;
  bed: Bed | null;
}
export interface SolidBody extends Solid {
  looseHeap: boolean;
  grainDensityKgM3?: number;
  source: string;
}

export interface Substance {
  id: string;
  um: readonly number[];
  sent: readonly number[];
  metal?: { n: readonly number[]; k: readonly number[] };
  lossPerM?: readonly number[];
  scatterPerM?: number;
  index: number;
  /** Thermal inertia, J m-2 K-1 s-1/2. */
  inertia: number;
  body: SolidBody;
  source: string;
  measured: boolean;
}

export type MaterialName = string;
export type Stuff = MaterialName | MaterialRow;

export interface Answers { heat: number; water: number; wind: number; life: number; touch: number; time: number; radiation: number }

/** One material, 64 bytes packed (row.ts). Lengths in metres. */
export interface MaterialRow {
  family: number;
  form: number;
  flags: number;
  seed: number;
  sub: readonly [number, number, number, number];
  share: readonly [number, number, number, number];
  film: number;
  filmUm: number;
  rough: number;
  reliefM: number;
  piece: { length: number; height: number; depth: number; joint: number };
  answers: Answers;
  thickM: number;
  own: readonly number[];
}

export interface Cause {
  edge: number;
  own: number;
  up: number;
  age: number;
}

/** The surface at a point, as a mean over the pixel. Twin of `Matter` in matter.wgsl. */
export interface Matter {
  sub: [number, number, number, number];
  share: [number, number, number, number];
  n: Vector3;
  rough: number;
  kelvin: number;
  shade: number;
  open: number;
  wet: number;
  film: number;
  filmUm: number;
  thickM: number;
  below: number;
  lamp: [kelvin: number, share: number];
}

export interface Family {
  id: string;
  wgsl: string;
  twin(r: MaterialRow, pM: Vector3, n: Vector3, fpM: number, c: Cause): Matter;
  numbers: readonly string[];
}

export interface PlaceFacts {
  kelvin: number;
  /** Water that falls, mm a day. */
  rainMm: number;
  gravity: number;
  ground: readonly number[];
  imagined: boolean;
}

export const NO_ANSWERS: Answers = { heat: 0, water: 0, wind: 0, life: 0, touch: 0, time: 0, radiation: 0 };
export const NO_CAUSE: Cause = { edge: 0, own: 0.5, up: 1, age: 0 };
export const materialRow = (r: Partial<MaterialRow>): MaterialRow => ({ family: 0, form: 0, flags: 0, seed: 0, sub: [0, NONE, NONE, NONE], share: [1, 0, 0, 0], film: NONE, filmUm: 0,
  rough: 0.3, reliefM: 0, piece: { length: 0, height: 0, depth: 0, joint: 0 }, answers: NO_ANSWERS, thickM: 0, own: [], ...r });
