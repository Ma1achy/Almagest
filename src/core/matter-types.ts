/**
 * What a surface is made of. Two tables: a SUBSTANCE is what something is made of (spectra with a source), a MATERIAL says how
 * substances lie at a point (a family and its numbers). Nothing here is a colour: light comes from matter-light.wgsl.
 */
export type V3 = readonly [number, number, number];

/** No substance, and no material below. */
export const NONE = 0xffffffff;
/** The same in the 16 bits a material row has for it. */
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
  /** Wavelengths of the lists below, um, rising. Outside them the last value holds. */
  um: readonly number[];
  /** Share of light sent back in all directions by a thick layer, 0 to 1. Of a metal it is not read. */
  sent: readonly number[];
  metal?: { n: readonly number[]; k: readonly number[] };
  /** Light taken on the way through, for each metre. A substance with neither this nor `scatterPerM` lets none through, however thin. */
  lossPerM?: readonly number[];
  /** Light turned aside on the way through, for each metre. */
  scatterPerM?: number;
  /** Refractive index in the visible. */
  index: number;
  /** Thermal inertia, J m-2 K-1 s-1/2. */
  inertia: number;
  body: SolidBody;
  /** Where the numbers come from; false when nobody has measured them. */
  source: string;
  measured: boolean;
}

export type MaterialName = string;
export type Stuff = MaterialName | MaterialRow;

/** What a material can answer to, 0 (not at all) to 1. */
export interface Answers { heat: number; water: number; wind: number; life: number; touch: number; time: number; radiation: number }

/** One material, 64 bytes packed (row.ts). Lengths in metres. */
export interface MaterialRow {
  /** Number of the family in FAMILIES (families/index.ts). */
  family: number;
  form: number;
  flags: number;
  seed: number;
  /** Rows of up to four substances, NONE for no more, and their shares (sum 1). */
  sub: readonly [number, number, number, number];
  share: readonly [number, number, number, number];
  /** A thin coat, or NONE. */
  film: number;
  filmUm: number;
  /** Spread of slope of the bare surface. */
  rough: number;
  reliefM: number;
  /** The pieces it is laid or grown from; 0: none. */
  piece: { length: number; height: number; depth: number; joint: number };
  answers: Answers;
  /** Thickness of a thing so thin that light comes out behind (leaf, petal, fin, cloth, wing), 1 um to 0.1 m; 0: lets none through. Kept in steps of 4.6 %. */
  thickM: number;
  /** Ten numbers whose meaning the family gives (Family.numbers). */
  own: readonly number[];
}

/** Why a place on a thing differs from the next. Wear comes from here, never from free noise. */
export interface Cause {
  /** 1 at an edge of the thing, 0 away from it. */
  edge: number;
  /** This piece's own number, 0 to 1. */
  own: number;
  /** Cosine between its outward side and straight up. */
  up: number;
  /** Share of its life that has gone. */
  age: number;
}

/** The surface at a point, as a mean over the pixel. Twin of `Matter` in matter.wgsl. */
export interface Matter {
  sub: [number, number, number, number];
  share: [number, number, number, number];
  /** Shading normal, on the item's axes. */
  n: V3;
  /** Spread of slope, relief under a pixel included. */
  rough: number;
  /** 0: the engine's own temperature. */
  kelvin: number;
  /** Grey factor from piece to piece, about 1. */
  shade: number;
  /** Share of the sky its own relief leaves free. */
  open: number;
  /** 0 to 1, from water and weather, never from the material. */
  wet: number;
  film: number;
  filmUm: number;
  /** Way through for light, m; 0: lets none through. The material's own, unless the kind knows better at this point. */
  thickM: number;
  /** Material to show where this one is worn through, or NONE. */
  below: number;
  /** Light of its own: colour temperature, K, and share of a black body's light at that heat. */
  lamp: [kelvin: number, share: number];
}

/** A way of lying: grains, courses, weave. Its shader function is `mat_<id>`, its twin the same law on the processor. */
export interface Family {
  id: string;
  wgsl: string;
  /** `p`: metres, on the item at REST, so that nothing swims. `fp`: metres a pixel covers there; the answer is the mean over it. */
  twin(r: MaterialRow, p: V3, n: V3, fp: number, c: Cause): Matter;
  /** Names of the numbers in `own`, in order. */
  numbers: readonly string[];
}

/** What a place gives a maker of materials. Filled from the shared fields (engine/fields). */
export interface PlaceFacts {
  kelvin: number;
  /** Water that falls, mm a day. */
  rainMm: number;
  gravity: number;
  /** Rows of the substances at hand there, the commonest first. */
  ground: readonly number[];
  imagined: boolean;
}

export const NO_ANSWERS: Answers = { heat: 0, water: 0, wind: 0, life: 0, touch: 0, time: 0, radiation: 0 };
export const NO_CAUSE: Cause = { edge: 0, own: 0.5, up: 1, age: 0 };
/** A material of one substance; the rest as given. */
export const materialRow = (r: Partial<MaterialRow>): MaterialRow => ({ family: 0, form: 0, flags: 0, seed: 0, sub: [0, NONE, NONE, NONE], share: [1, 0, 0, 0], film: NONE, filmUm: 0,
  rough: 0.3, reliefM: 0, piece: { length: 0, height: 0, depth: 0, joint: 0 }, answers: NO_ANSWERS, thickM: 0, own: [], ...r });
