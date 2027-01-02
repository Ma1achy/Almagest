import * as det from '../core/math/det';
import { type CellFault } from './rows';
import { type SavedTileFault } from './catalogue/restore';
import { type Result } from '../core/result';
// CPU workers only. Lengths: comoving Mpc. Times: conformal time in Mpc (light goes
// 1 per 1; today is COSMOLOGY.etaNow). Masses: solar. Every answer is made of plain
// typed arrays and is transferred, never copied. This follows section 15 of
// docs/universe-architecture.md; additions are marked (+).
import type { Name } from './census/chance';
import type { Galaxy } from './census/galaxy';

export type { Name };
export type Vec3 = [number, number, number];
/** A place in the universe frame: whole cells of 1 comoving Mpc and the rest in parsecs, -5e5 to 5e5.
 *  A `FramePosition` of core/physics/frames/coordinates.ts whose frame is the universe can be passed as it is. */
export interface Place { cell: Vec3; offset: Vec3 }

/** Lattice spacing is 512 / 2^level Mpc. A tile is TILE cells wide; its `cell` counts tiles. */
export interface LatticeCell { level: number; cell: Vec3 }
export const TILE = 64;
export type PickFault = { kind: 'no match'; wish: Wish; message: string };
export interface Address extends LatticeCell { path: number[] }

export interface Cosmology {
  eta(a: number): number; a(eta: number): number;
  /** Gyr since the start. */ age(a: number): number;
    growth(a: number): number;
  etaNow: number;
    chiMax: number;
}

export interface Clock { etaNow: number; s: number; origin: Place }

/** Light cut. `bandWeights`: one weight for each of the eight rest bands (starlight.ts), summing to 1.
 *  `flux`: weighted light (r-band Suns) / (4 pi d_L^2) in Lsun / Mpc^2, before band shift. (+) `magnitude`: AB, observed
 *  r band with band shift; used instead of `flux` when given. */
export interface Cut { bandWeights?: Float32Array; flux?: number; magnitude?: number }

export interface Cone extends Clock {
  apex: Place; axis: Vec3; eyeRadiusMpc?: number;
    cosHalf: number;
    chi: [number, number];
  cut: Cut;
    heldOnly?: boolean;
    share?: [number, number];
}

export interface HaloTile {
  key: LatticeCell; count: number;
    name: Uint32Array;
  /** Final place (growth 1): cell and Mpc from its middle, 3 each. */ cell: Int32Array; offset: Float32Array;
  /** Displacements, Mpc: place(a) = place(1) + psi1 (D - 1) + psi2 (D2 - D2(1)). */ psi1: Float32Array; psi2: Float32Array;
  born: Float32Array; ends: Float32Array; parent: Int32Array;
    growthPath: Float32Array;
    slot: Uint8Array; lattice: Int32Array;
  /** Where its haloes really lie, all times: low corner, high corner. Whole Mpc. */ box: Float64Array;
    bound: Float32Array;
}

export const KNOTS: Float64Array = (() => {
  const n = 40, top = det.log(31);
  return Float64Array.from({ length: n }, (_, i) => i ? det.expm1(top * i / (n - 1)) : 0);
})();

/** Bytes of one far galaxy on the GPU: 16 words of 32 bits, little endian.
 *   0-2  i32     cell, 1 Mpc
 *   3    u16 x2  offset x, y in cell / 65536, from the cell's low edge at -0.5 Mpc
 *   4    u16     offset z;  u16 flags: bit 0 satellite, 1 merging, 2 no gas, 4-7 kind, 8-15 fade in at the cut
 *   5    u32     low word of the name (chance in shaders)
 *   6    i16 x2  spin axis in universe axes, octahedral
 *   7    u16     turn about that axis / 65536;  u16 seen redshift: (log2(1 + z)) * 5000
 *   8    u16 x2  log light: spheroid, disc older than 1 Gyr
 *   9    u16 x2  log light: disc 0.1 to 1 Gyr, disc younger than 0.1 Gyr
 *  10    u8  x4  log10 age (yr) of those two old parts: (x - 6) * 60;  their metals: (log Z + 2) * 80
 *  11    u16 x2  log half-light radius (pc): spheroid, disc
 *  12    u8  x4  disc height over length, spheroid axis, arm strength, bar length over disc length / 2, all / 255
 *  13    u8  x4  dust depth (V) of the open disc * 20, of the birth clouds * 20, dust temperature K, arms
 *  14    u16 x2  log dust power (Lsun), log radio power at 1.4 GHz (W/Hz)
 *  15    u16 x2  log X-ray power 2-10 keV, log nucleus (both 1e30 erg/s)
 *  "log" is round(1000 (log10 x + 5)), 0 for nothing. Light: r-band Suns before dust. */
export const ENTRY_BYTES = 64;
export const LOG_STEP = 1000, LOG_ZERO = 5;

export interface FarEntries {
  count: number;
    missing: number;
    gpu: ArrayBuffer;
    name: Uint32Array;
    light: Float32Array;
    rank: Float32Array;
    eta: Float64Array;
    address: Int32Array;
  /** Place at that time: Mpc from the middle of its cell; the cell is word 0-2 of `gpu`. */ offset: Float64Array;
  /** Comoving km/s, 3 each. */ velocity: Float32Array;
}

export interface Haloes {
  level: number; count: number;
    name: Uint32Array;
    address: Int32Array;
  /** Place at that time: whole cell, and Mpc from its middle; 3 each. */ cell: Int32Array; offset: Float64Array;
  /** log10 Suns at that time, and the radius in which it holds 200 times the mean, comoving Mpc. */ logMass: Float32Array; radius: Float32Array;
}

export type RecordFault =
  | { kind: 'halo' | 'hidden'; address: Address; message: string }
  | { kind: 'member' | 'merged'; address: Address; slot: number; message: string }
  | (CellFault & { address: Address })
  | { kind: 'light-cone'; address: Address; origin: Place; etaMpc: number; message: string }
  | { kind: 'record'; address: Address; why: string; message: string }
  | { readonly kind: 'no-reader'; readonly address: Address; readonly message: string };

export interface GalaxyRecord {
  galaxy: Galaxy; address: Address; place: Place; velocity: Vec3; axis: Vec3; turn: number; eta: number;
  /** Power beyond the eight bands: Lsun and K; W/Hz; erg/s; erg/s. */
  dustPower: number; dustTemperature: number; radio: number; xray: number; nucleus: number;
}
export interface Pair { other: Address; ratio: number; etaMerge: number; /** Relative place (Mpc) from now to the merging, 32 x 3. */ orbit: Float32Array }

export interface Wish {
  kinds?: Galaxy['kind'][]; logStars?: [number, number]; logHalo?: [number, number];
    logHost?: [number, number];
  satellite?: boolean; bar?: boolean; merging?: boolean;
  sfrSolarPerYear?: readonly [number, number];
  ageGyr?: readonly [number, number];
  bulgeShare?: readonly [number, number];
  inclinationDeg?: readonly [number, number];
  arms?: readonly number[];
  nearestMpc?: number;
  omit?: Address;
  tags?: readonly string[];
  density?: [number, number];
  shape?: 'void' | 'wall' | 'filament' | 'node';
  /** Distance (Mpc) to the nearest halo above `logMass`: "near a cluster" is { logMass: 14.5, within: [2, 10] }. */
  near?: { logMass: number; within: [number, number] };
  /** Galaxies above 10^10 Suns within 1 Mpc, itself left out. */ company?: [number, number];
    eta?: number;
  /** How far to look, Mpc. */ reach?: number;
}

export interface Edit { id: string; at: Address; set?: Partial<Galaxy>; hide?: boolean }

export interface Catalogue {
  readonly cosmology: Cosmology;
  tile(key: LatticeCell): Promise<Result<HaloTile, CellFault>>;
  find(cone: Cone, max?: number): AsyncIterable<FarEntries>;
  stream(cone: Cone): Iterable<FarEntries>;
  haloes(at: Place, radiusMpc: number, clock: Clock, leastMsun: number, share?: [number, number]): Iterable<Haloes>;
  within(at: Place, radiusMpc: number, clock: Clock, leastHalo?: number): Promise<FarEntries>;
  ahead(path: Cone[], max?: number): AsyncIterable<FarEntries & { leg: number }>;
  record(at: Address, eta: number, follow?: boolean, origin?: Place): Promise<Result<GalaxyRecord, RecordFault>>;
  pair(at: Address, eta?: number): Promise<Pair | null>;
  /** Light per comoving Mpc^3 of galaxies too faint for the cut, KNOTS x 8 bands: for each knot, as if at `distance` luminosity
   *  distance (that knot's own from today when left out). Multiply by `density`. */
  mean(cut: Cut, distance?: number): Promise<Float32Array>;
  density(key: LatticeCell, eta: number): Promise<Float32Array>;
  locate(name: Name, hint?: LatticeCell): Promise<Address | null>;
  pick(wish: Wish, near?: Place): Promise<Result<Address, PickFault>>;
    edits(list: Edit[]): void;
  save(): ArrayBuffer; load(saved: ArrayBuffer): Result<void, SavedTileFault>;
    cost(): { bytes: number; tiles: number; seconds: number };
}
