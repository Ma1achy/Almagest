/**
 * A laid scene: what a maker of whole places hands over, as numbers only, so that any maker can: one in TypeScript, or one in Rust by its words. Meshes, their materials, and copies of the
 * meshes put somewhere. Metres, z up, on axes the maker chose.
 */
export type Vector3 = readonly [number, number, number];
export type Rows = readonly number[];

export interface LaidMesh {   data?: ArrayLike<number>; corners: number; triangles: number; p: ArrayLike<number>; n: ArrayLike<number>; t: ArrayLike<number>; c: ArrayLike<number>; f: ArrayLike<number>; m: ArrayLike<number>;   s?: ArrayLike<number> }
/**
 * By the fields of living-ground/kit.ts, whose tracer's laws dress.wgsl has. Colours: shares at 610, 550 and 465 nm.
 * kind: 0 leaf, 2 ground and stone, 4 plain, 5 rock asked in space (refl and tran are its two kinds of bed, nv the bed thickness, m, bump the relief, moss green, lichen crusts, spot stains),
 * 10 to 14 substances of other life, by the words of src/makers/alien/stuff.ts and stuff.wgsl: dull, clear, metal under a film, cloud (never drawn as a surface), film;
 * 20 to 22 built things, panes and lamps, by the words of built.wgsl;
 * 6 clear crystal (tran: loss per metre, spot: cloudy share), 7 melt glass (tran: its dust, nv: width of its plates, m, moss: how dusty), 8 soft tissue (nv: its size, m, vein 1 for stems, spot: how scaly).
 */
export interface LaidMaterial { kind: number; refl: Vector3;   tran?: Vector3; rough?: number; f0?: number;   vein?: number; nv?: number; tex?: number; bump?: number; moss?: number; spot?: number; lichen?: number;
  /** Light given off, per steradian and square metre, where full sun on a card is 19.6. */ emit?: Vector3; held?: boolean;   raw?: readonly number[];
  /** Its own temperature, K, and how much warmer it is where it faces a way (that way times K); or, with the temperature under 0, the height its warmth grows from, m, and K for each metre over it, on the scene's axes. Absent: as warm as the place. */ warm?: readonly [number, number, number, number] }
export interface LaidCopy { mesh: number; m: Rows; tint: Vector3 }
export interface LaidScene { meshes: readonly LaidMesh[]; materials: readonly LaidMaterial[]; copies: Iterable<LaidCopy> }

export interface LaidMaker<A = any> { scene(ask: A): LaidScene;   cut?(cut: unknown, level: number): LaidMesh;   most?: number;   version: string }
