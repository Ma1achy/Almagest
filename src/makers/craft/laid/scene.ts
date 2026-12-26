/**
 * A laid scene: what a maker of whole places hands over, as numbers only, so that any maker can: one in TypeScript, or one in Rust by its words. Meshes, their materials, and copies of the
 * meshes put somewhere. Metres, z up, on axes the maker chose.
 */
export type V3 = readonly [number, number, number];
/** Rows of a 3 x 4 matrix. */
export type Rows = readonly number[];

/** Corners: place 3; normal 3; uv and openness to the sky, 3; factor on the material's colours, 3. Triangles: three corners each, and which material. */
export interface LaidMesh { /** Words of its own that its law reads, a multiple of six; and its corners' colours are a code (law 75): not mixed, not tinted, not gathered with others. */ data?: ArrayLike<number>; corners: number; triangles: number; p: ArrayLike<number>; n: ArrayLike<number>; t: ArrayLike<number>; c: ArrayLike<number>; f: ArrayLike<number>; m: ArrayLike<number>; /** Share of the sky that a corner sees, for kinds that are `skied` (kind.ts). */ s?: ArrayLike<number> }
/**
 * By the fields of living-ground/kit.ts, whose tracer's laws dress.wgsl has. Colours: shares at 610, 550 and 465 nm.
 * kind: 0 leaf, 2 ground and stone, 4 plain, 5 rock asked in space (refl and tran are its two kinds of bed, nv the bed thickness, m, bump the relief, moss green, lichen crusts, spot stains),
 * 10 to 14 substances of other life, by the words of src/makers/alien/stuff.ts and stuff.wgsl: dull, clear, metal under a film, cloud (never drawn as a surface), film;
 * 20 to 22 built things, panes and lamps, by the words of built.wgsl;
 * 6 clear crystal (tran: loss per metre, spot: cloudy share), 7 melt glass (tran: its dust, nv: width of its plates, m, moss: how dusty), 8 soft tissue (nv: its size, m, vein 1 for stems, spot: how scaly).
 */
export interface LaidMaterial { kind: number; refl: V3; /** Light let through. */ tran?: V3; rough?: number; f0?: number; /** 1 feather veins, 2 parallel, 3 fan, 4 petal. */ vein?: number; nv?: number; tex?: number; bump?: number; moss?: number; spot?: number; lichen?: number;
  /** Light given off, per steradian and square metre, where full sun on a card is 19.6. */ emit?: V3; held?: boolean; /** Of kinds 71, skins of the alien seas (sea.wgsl), 72, ground of floating islands (isle.wgsl), 74, rock of the alien seas (seabed.wgsl), and 75, skins of small animals (src/makers/fauna/small/small.wgsl): its numbers after the kind, nineteen at most. */ raw?: readonly number[];
  /** Its own temperature, K, and how much warmer it is where it faces a way (that way times K); or, with the temperature under 0, the height its warmth grows from, m, and K for each metre over it, on the scene's axes. Absent: as warm as the place. */ warm?: readonly [number, number, number, number] }
export interface LaidCopy { mesh: number; m: Rows; tint: V3 }
export interface LaidScene { meshes: readonly LaidMesh[]; materials: readonly LaidMaterial[]; copies: Iterable<LaidCopy> }

/** Whoever makes scenes: `ask` is a plain record; the same one gives the same scene, whole or for one box. Called in workers, more than once: keep what is dear. */
export interface LaidMaker<A = any> { scene(ask: A): LaidScene; /** Other bodies cut on demand (`Source.cut`): a mesh for level 0 to LEVELS - 1. */ cut?(cut: unknown, level: number): LaidMesh; /** Most triangles of a cut: one with more is made coarser until it has no more. */ most?: number; /** Raised when it makes other things: made meshes are kept between visits by it. */ version: string }
