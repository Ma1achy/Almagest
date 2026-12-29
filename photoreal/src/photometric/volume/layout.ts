/**
 * Binary layouts shared by the CPU (fill, residency, twin) and the WGSL
 * sampler (vt-traverse.wgsl). BRICKS.md sections 3.2-3.4, 4.5 and 7.1.
 * Every offset here is mirrored in WGSL; tests/unit/vt-node-layout.test.ts
 * checks the struct sizes against the shader via wgsl_reflect.
 */
import { VT_LEVEL_BIAS } from './lattice';

/** VtNode: 16 words, 64 B. */
export const VT_NODE_WORDS = 16;
export const VT_NODE_BYTES = 64;
/** Word offsets inside a node (u32 view; floats are bit-cast). */
export const VtNodeWord = {
  ix: 0, iy: 1, iz: 2,
  /** low 8 bits: level + VT_LEVEL_BIAS; high 24 bits: parent node index (VT_NO_PARENT for a root). */
  levelParent: 3,
  child: 4, dust: 5, star: 6, spare: 7, prims: 8, kappa: 9, emis: 10, curv: 11,
  scaleDust: 12, scaleStar: 13, stats: 14, stars: 15,
} as const;

export const VT_NO_PARENT = 0xffffff;
/** Slot word (dust/star/light): bits 0..19 slot, 20..21 flat sub-slot, 22 flat, 23 resident, 24 empty, 25 refine. */
export const VT_NO_SLOT = 0xfffff;
export const VT_SLOT_MASK = 0xfffff;
export const VT_SUB_SHIFT = 20;
export const VT_FLAT = 1 << 22;
export const VT_RESIDENT = 1 << 23;
export const VT_EMPTY = 1 << 24;
export const VT_REFINE = 1 << 25;

export function packSlotWord(slot: number, opts: { sub?: number; flat?: boolean; resident?: boolean; empty?: boolean; refine?: boolean } = {}): number {
  return ((slot & VT_SLOT_MASK) | ((opts.sub ?? 0) & 3) << VT_SUB_SHIFT | (opts.flat ? VT_FLAT : 0) |
    (opts.resident ? VT_RESIDENT : 0) | (opts.empty ? VT_EMPTY : 0) | (opts.refine ? VT_REFINE : 0)) >>> 0;
}

export function packLevelParent(level: number, parent: number): number {
  return (((parent & 0xffffff) << 8) | ((level + VT_LEVEL_BIAS) & 0xff)) >>> 0;
}
export function nodeLevel(word: number): number { return (word & 0xff) - VT_LEVEL_BIAS; }
export function nodeParent(word: number): number { return word >>> 8; }

/** VtSystem: 2 mat4x3f (64 B each) + 6 vec4 = 224 B, 56 floats. */
export const VT_SYSTEM_FLOATS = 56;
export const VT_SYSTEM_BYTES = 224;
export const VtSystemFloat = {
  /** mat4x3f, column-major, each column padded to 4 floats. */
  localFromView: 0, viewFromLocal: 16,
  aabbLo: 32, aabbHi: 36,
  /** u32: first root node, root grid dims xyz. */
  root: 40,
  /** i32: root grid corner lattice index xyz, root level. */
  rootLo: 44,
  /** u32: table offset (vec4 rows), light-group offset, prim offset, flags. */
  tables: 48,
  /** u32: SystemId, overrideVersion, tQ, epoch. */
  key: 52,
} as const;

/** VtPrim: 96 B, 24 floats. */
export const VT_PRIM_FLOATS = 24;
export const VT_PRIM_BYTES = 96;
export const VtPrimKind = { CLOUD: 1, CAVITY: 2, HII: 3, CLUSTER: 4 } as const;
/**
 * Float offsets of the VtPrim slots per kind (BRICKS 4.5). rows[c] sits at
 * 4 + 4c (xyz), params at 16, params2 at 20. Lengths are local units.
 * HII shell (nebular agent's hiiShell; the octree packs it):
 *   rows[0] r_in, r_out, -        rows[1] log U, age (yr), total 12+log O/H
 *   rows[2] n_e (cm^-3), T_e (K), gas 12+log O/H of the ionised gas
 *   params  j_rec in the shell (system j unit), Q (1e49 s^-1), -, -
 * CLUSTER (compact association with H II):
 *   rows[0..2] principal axes divided by their Gaussian sigma
 *   params  1/(2 pi sx sy sz), catalogue SED index, -, -
 * Readers go through these names, never raw offsets.
 */
export const VtPrimSlot = {
  hii: { rIn: 4, rOut: 5, logU: 8, ageYr: 9, ohTotal: 10, ne: 12, te: 13, ohGas: 14, jRec: 16, q49: 17 },
  cluster: { axes: 4, norm: 16, sed: 17 },
} as const;

/**
 * vt_tables (array<vec4f>): a frame block at row 0, then per-system blocks.
 * Frame block (VT_FRAME_ROWS rows), nothing of which belongs to one galaxy:
 *   0 GAMER bounds
 *   1 x least extinction over tau_V the step rules assume, y 1 where a band of any galaxy holds its 21 cm line
 *   2 least and 3 greatest k_ext of the galaxies, per band xyz: where a ray may end, and how finely it steps
 */
export const VT_FRAME_ROWS = 4;
/**
 * System block (VT_SYSTEM_ROWS rows from VtSystem.tables.x):
 *   0..7   DustFieldParams (dust-field.wgsl, 8 vec4)
 *   8..11  shear backtrace angles (16 radial nodes in sqrt R)
 *   12     x winding, y shear radius scale, z kpc per local unit, w local units per world unit
 *   13     gas geometry: x rMin, y ln(rMax/rMin), z radial rows, w lifted scale height
 *   14     x DIG scale height, y loss of calm warm gas per young-star weight (gas-maps.ts CALM_LOSS), z root level, w content max level
 *   15     halo dust: x in-plane semi-axis of its ellipsoid about the local origin (0 = unbounded), y plane and centre z (local),
 *          z scale height (local; 0 = no profile), w vertical semi-axis (vt_halo_inside, applied analytically)
 *   16     nebular state of the smooth remainder (per system, not per frame):
 *          x log U, y age (yr) of the unresolved H II; z log U, w age (yr) of the DIG
 *   17..144 gas rows: [2k] rms heights of H2, cold HI, warm HI, w arm phase; [2k+1] log-density variances
 *   145..168 preimage components (VT_MAX_COMP x VT_COMP_ROWS_SYS, fill-tables VtFillComp packing):
 *          canon_from_local (4 rows), info (x gas layer, y flags bit 0 primary, z absolute vt_tables row
 *          of the layer's gas block, w component count on component 0), geom (x canonical length per
 *          local length, y amplitude)
 *   169..173 what the picture's three bands see of this galaxy, at its own redshift (VT_BAND_ROWS, host.ts writeFrame):
 *          0 k_ext (A_band / A_V) xyz, w dust multiplier (column scale; 0 = dust off)
 *          1 single-scattering albedo xyz, w multiple-scattering factor f_ms
 *          2 HG asymmetry g xyz
 *          3 dust IR: y absorbed power per gram for a unit of light on the dust, z q_PAH, w on
 *          4 x multiple-scatter boost, yzw 21 cm light per unit of dust depth and hydrogen per dust
 *   174..238 the camera origin, rewritten when it moves (origin.ts): the noise anchor
 *          (physics/dust/anchor.ts, DUST_ANCHOR_ROWS), then the origin's lattice cell at
 *          VT_ANCHOR_LEVEL (biased integers) and its remainder
 * Gas blocks (VT_GAS_BLOCK_ROWS each, one per gas layer: that layer's GasMapParams, then 64 values of hydrogen per dust) sit anywhere in
 * vt_tables (the host places them after the eye's rows); components name them by absolute row.
 */
export const VT_SYSTEM_ROWS = 239;
export const VT_BAND_ROWS = 5;
export const VT_ANCHOR_ROWS = 65;
export const VT_MAX_COMP = 4;
export const VT_COMP_ROWS_SYS = 6;
export const VT_GAS_BLOCK_ROWS = 149;
export const VtSysRow = { field: 0, shear: 8, misc: 12, gas: 13, misc2: 14, halo: 15, neb: 16, gasRows: 17, comps: 145, bands: 169, anchor: 174 } as const;
export const VT_GAS_TABLE = 64;
/** Rows of the eye's starlight table from VtSystem.tables.y (starlight.ts eyeRows). */
export const VT_EYE_ROWS = 3;

/** Profile types of a channel's vertical reconstruction kernel (section 4.2). */
export const VtProfile = { NONE: 0, SECH2: 1, GAUSS: 2, EXP: 3 } as const;
