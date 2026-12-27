// What the renderer may ask of the universe, and what it gets back.
//
// CPU workers only. Lengths: comoving Mpc. Times: conformal time in Mpc (light goes
// 1 per 1; today is COSMOLOGY.etaNow). Masses: solar. Every answer is made of plain
// typed arrays and is transferred, never copied. This follows section 15 of
// docs/universe-architecture.md; additions are marked (+).
//
//   const sky = openCatalogue({ seed: 1 });             // here, or behind worker.ts
//   for await (const e of sky.find(cone, 100000)) device.queue.writeBuffer(b, at, e.gpu);
//
// The same galaxy has the same bits whichever question found it.
import type { Name } from './census/chance';
import type { Galaxy } from './census/galaxy';

export type { Name };
export type Vec3 = [number, number, number];
/** A place in the universe frame: whole cells of 1 comoving Mpc and the rest in parsecs, -5e5 to 5e5.
 *  A `FramePosition` of core/camera/frames.ts whose frame is the universe can be passed as it is. */
export interface Place { cell: Vec3; offset: Vec3 }

/** Lattice spacing is 512 / 2^level Mpc. A tile is TILE cells wide; its `cell` counts tiles. */
export interface LatticeCell { level: number; cell: Vec3 }
export const TILE = 64;
/** `level` and `cell` (in lattice cells here, not tiles) of the halo, then `path`: [slot of the halo in
 *  its cell, satellite, satellite of that ..., later stars and bodies]. This finds a galaxy again; a name cannot be turned back. */
export interface Address extends LatticeCell { path: number[] }

/** THE table of time and distance. */
export interface Cosmology {
  eta(a: number): number; a(eta: number): number;
  /** Gyr since the start. */ age(a: number): number;
  /** Linear growth, 1 today. */ growth(a: number): number;
  etaNow: number;
  /** Distance to first light (a = 1/1091). */ chiMax: number;
}

/** The clock as numbers: a place X is seen at  eta(X) = etaNow - s |X - origin|.
 *  s = 0: one global now. s = 1, origin = camera: light delay, clock running.
 *  s = 1, origin = home: light delay, clock stopped, so flying out is going back. */
export interface Clock { etaNow: number; s: number; origin: Place }

/** Light cut. `bandWeights`: one weight for each of the eight rest bands (starlight.ts), summing to 1.
 *  `flux`: weighted light (r-band Suns) / (4 pi d_L^2) in Lsun / Mpc^2, before band shift. (+) `magnitude`: AB, observed
 *  r band with band shift; used instead of `flux` when given. */
export interface Cut { bandWeights?: Float32Array; flux?: number; magnitude?: number }

export interface Cone extends Clock {
  apex: Place; axis: Vec3; eyeRadiusMpc?: number;
  /** Cosine of the half angle; -1 is the whole sphere. A galaxy counts while any of its light (6 half-light radii) is inside. */ cosHalf: number;
  /** Nearest and farthest comoving distance from the apex. */ chi: [number, number];
  cut: Cut;
  /** (+) Answer at once from the tiles held; make none. The answer says whether any were missing. */ heldOnly?: boolean;
  /** (+) Only part [i, n] of the tree, so that n workers can search together (pool.ts). The parts together are the whole. */ share?: [number, number];
}

/** Haloes whose Lagrangian cell lies in one tile, as they are for all time. Pure function of (seed, level, cell). */
export interface HaloTile {
  key: LatticeCell; count: number;
  /** hi, lo. */ name: Uint32Array;
  /** Final place (growth 1): cell and Mpc from its middle, 3 each. */ cell: Int32Array; offset: Float32Array;
  /** Displacements, Mpc: place(a) = place(1) + psi1 (D - 1) + psi2 (D2 - D2(1)). */ psi1: Float32Array; psi2: Float32Array;
  /** Growth at birth; growth when a larger patch swallows it (9 = not by now); that patch, or -1. */
  born: Float32Array; ends: Float32Array; parent: Int32Array;
  /** log10 halo mass at the KNOTS, count x KNOTS.length. */ growthPath: Float32Array;
  /** Slot of each halo in its lattice cell, and that cell: the address. */ slot: Uint8Array; lattice: Int32Array;
  /** Where its haloes really lie, all times: low corner, high corner. Whole Mpc. */ box: Float64Array;
  /** Largest light (weighted by no band: r-band Suns) of any member, by knot. */ bound: Float32Array;
}

/** Fixed redshifts at which light is worked out; between them it is a straight line in log light against eta. */
export const KNOTS: Float64Array = (() => {
  const n = 40, top = Math.log(31);
  // (rows equal in ln(1 + z), so a knot is about 9 % in scale)
  return Float64Array.from({ length: n }, (_, i) => i ? Math.expm1(top * i / (n - 1)) : 0);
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

/** One batch, brightest first. */
export interface FarEntries {
  count: number;
  /** Tiles that would have been needed and were not held (only with `heldOnly`). */ missing: number;
  /** count x ENTRY_BYTES: copy to a storage buffer. */ gpu: ArrayBuffer;
  /** hi, lo. */ name: Uint32Array;
  /** Light in the eight rest bands after dust, count x 8: exactly `Galaxy.seen` at the time seen. */ light: Float32Array;
  /** What the cut is compared with: magnitude, or flux when the cut is a flux. */ rank: Float32Array;
  /** Time each is seen at. */ eta: Float64Array;
  /** Address: level, cell x, y, z, slot, satellite (-1: none), satellite of that (-1). 7 a row. */ address: Int32Array;
  /** Place at that time: Mpc from the middle of its cell; the cell is word 0-2 of `gpu`. */ offset: Float64Array;
  /** Comoving km/s, 3 each. */ velocity: Float32Array;
}

/** (+) Haloes of one tile: what a group or a cluster is on a map. No galaxy is made for it. */
export interface Haloes {
  level: number; count: number;
  /** hi, lo. */ name: Uint32Array;
  /** Of its central galaxy: level, cell x, y, z, slot. 5 a row. */ address: Int32Array;
  /** Place at that time: whole cell, and Mpc from its middle; 3 each. */ cell: Int32Array; offset: Float64Array;
  /** log10 Suns at that time, and the radius in which it holds 200 times the mean, comoving Mpc. */ logMass: Float32Array; radius: Float32Array;
}

export interface GalaxyRecord {
  galaxy: Galaxy; address: Address; place: Place; velocity: Vec3; axis: Vec3; turn: number; eta: number;
  /** Power beyond the eight bands: Lsun and K; W/Hz; erg/s; erg/s. */
  dustPower: number; dustTemperature: number; radio: number; xray: number; nucleus: number;
}
export interface Pair { other: Address; ratio: number; etaMerge: number; /** Relative place (Mpc) from now to the merging, 32 x 3. */ orbit: Float32Array }

/** Search by properties. Ranges are [least, most]. */
export interface Wish {
  kinds?: Galaxy['kind'][]; logStars?: [number, number]; logHalo?: [number, number];
  /** Mass of the halo it lives in. */ logHost?: [number, number];
  satellite?: boolean; bar?: boolean; merging?: boolean;
  /** Matter around it over the mean, smoothed over 4 Mpc: void under 0.3, wall about 2, node over 6. */ density?: [number, number];
  /** How the matter there was squeezed (over 4 Mpc): on no axis, one, two or all three. */ shape?: 'void' | 'wall' | 'filament' | 'node';
  /** Distance (Mpc) to the nearest halo above `logMass`: "near a cluster" is { logMass: 14.5, within: [2, 10] }. */
  near?: { logMass: number; within: [number, number] };
  /** Galaxies above 10^10 Suns within 1 Mpc, itself left out. */ company?: [number, number];
  /** Seen at this time; now when left out. */ eta?: number;
  /** How far to look, Mpc. */ reach?: number;
}

/** A change laid over the universe: other values for one galaxy, or its removal. */
export interface Edit { id: string; at: Address; set?: Partial<Galaxy>; hide?: boolean }

export interface Catalogue {
  readonly cosmology: Cosmology;
  tile(key: LatticeCell): Promise<HaloTile>;
  /** Everything over the cut in a view cone on the light cone, brightest first, in batches. */
  find(cone: Cone, max?: number): AsyncIterable<FarEntries>;
  /** (+) The same as `find` as it is found: tile by tile, in no order of light. Together the parts are the whole. */
  stream(cone: Cone): Iterable<FarEntries>;
  /** (+) Haloes over `least` Suns within `radius` Mpc of a place, heavy levels first, tile by tile. */
  haloes(at: Place, radius: number, clock: Clock, least: number, share?: [number, number]): Iterable<Haloes>;
  /** (+) Everything within `radius` Mpc of a place as the clock shows it, halo mass at least `leastHalo` (10^10). */
  within(at: Place, radius: number, clock: Clock, leastHalo?: number): Promise<FarEntries>;
  /** (+) Galaxies that rise over the cut along a flight: for each leg only what the legs before did not have. */
  ahead(path: Cone[], max?: number): AsyncIterable<FarEntries & { leg: number }>;
  record(at: Address, eta: number, follow?: boolean, origin?: Place): Promise<GalaxyRecord>;
  pair(at: Address, eta?: number): Promise<Pair | null>;
  /** Light per comoving Mpc^3 of galaxies too faint for the cut, KNOTS x 8 bands: for each knot, as if at `distance` luminosity
   *  distance (that knot's own from today when left out). Multiply by `density`. */
  mean(cut: Cut, distance?: number): Promise<Float32Array>;
  /** Matter over the mean on the 64^3 points of a tile at a time. */
  density(key: LatticeCell, eta: number): Promise<Float32Array>;
  locate(name: Name, hint?: LatticeCell): Promise<Address | null>;
  pick(wish: Wish, near?: Place): Promise<Address>;
  /** All edits, replacing those before; seen by every question. */ edits(list: Edit[]): void;
  /** (+) The tiles held, to save beside a planned flight, and to give back. */
  save(): ArrayBuffer; load(saved: ArrayBuffer): void;
  /** (+) Bytes held, and seconds spent making tiles. */ cost(): { bytes: number; tiles: number; seconds: number };
}
