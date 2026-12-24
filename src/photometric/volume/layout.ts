/**
 * Binary layouts shared by the CPU (fill, residency, twin) and the WGSL
 * sampler (vt-traverse.wgsl). BRICKS.md sections 3.2-3.4, 4.5 and 7.1.
 * Every offset here is mirrored in WGSL; tests/unit/vt-node-layout.test.ts
 * checks the struct sizes against the shader via wgsl_reflect.
 */
import { Table } from '../../engine/table';
import { VT_LEVEL_BIAS } from './lattice';

/** VtNode: 20 words, 80 B. */
export const VT_NODE_WORDS = 20;
export const VT_NODE_BYTES = 80;
/** Word offsets inside a node (u32 view; floats are bit-cast). */
export const VtNodeWord = {
  ix: 0, iy: 1, iz: 2,
  /** low 8 bits: level + VT_LEVEL_BIAS; high 24 bits: parent node index (VT_NO_PARENT for a root). */
  levelParent: 3,
  child: 4, dust: 5, star: 6, spare: 7, prims: 8, kappa: 9, emis: 10, curv: 11,
  scaleDust: 12, scaleStar: 13, stats: 14, stars: 15,
  /** Stored sum of the regions (hii-sum.ts): slot + 1 in use, slot + 1 of the next set, first child only it reads, bit 0: a node below holds one. */
  sum: 16, sumNext: 17, sumChild: 18, sumBelow: 19,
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
export const VtPrimKind = { CLOUD: 1, CAVITY: 2, HII: 3, CLUSTER: 4, SUM: 5, FLOW: 6, SHELL: 7, PN: 8 } as const;
/**
 * Float offsets of the VtPrim slots per kind (BRICKS 4.5). rows[c] sits at
 * 4 + 4c (xyz), params at 16, params2 at 20. Lengths are local units.
 * HII: rows and params2 as SUM's rows and params, for this region alone; params x its number (vt_hii_seat finds its rows), y pc per local unit, z attach radius (local), which the march's
 *   tile sorting reads, w height of the disc's midplane there
 * SUM (light of H II regions too small to tell apart where the node is read, prims.ts regionSums): centre of that light;
 *   rows[0] and rows[1].x its line light by group (high-ion, hydrogen + continuum, [N II], [S II] and [O I]) over the second,
 *   rows[1].y its starlight, 1e6 Lsun r; params x, y squared widths of the lines and of the starlight per axis, z attach
 *   radius, w hydrogen light, 1e6 Lsun r
 * CLUSTER (compact association with H II):
 *   rows[0..2] principal axes divided by their Gaussian sigma
 *   params  1/(2 pi sx sy sz), catalogue SED index, -, -
 * FLOW (stored flow, volume/flow.ts): params x = its record in the vt_flows uniform. The
 *   record holds the box's own frame; the prim only says which nodes it touches.
 * SHELL, PN: params x its first row in vt_tables (remnant-march.wgsl, pn-march.wgsl), y pc per local unit, z attach radius (local)
 * Readers go through these names, never raw offsets.
 */
export const VtPrimSlot = {
  cluster: { axes: 4, norm: 16, sed: 17 },
} as const;

/**
 * vt_tables (array<vec4f>): a frame block at row 0, then per-system blocks, the eye's rows, the gas blocks and the regions.
 * Each block is ONE list of names with their rows, in order. A new use gets a name here, never a number of its own: the
 * offsets follow from the list, and tests/unit/vt-node-layout.test.ts holds the shaders' constants to them.
 */
const firstRows = <T extends Record<string, number>>(sizes: T): { readonly [K in keyof T]: number } => {
  let at = 0;
  return Object.fromEntries(Object.entries(sizes).map(([name, n]) => { const first = at; at += n; return [name, first]; })) as { [K in keyof T]: number };
};
const allRows = (sizes: Record<string, number>) => Object.values(sizes).reduce((a, b) => a + b, 0);

/** Frame block, nothing of which belongs to one galaxy. */
export const VT_FRAME_SIZES = {
  /** GAMER bounds. */
  gamer: 1,
  /** x least extinction over tau_V the step rules assume, y 1 where a band of any galaxy holds its 21 cm line. */
  steps: 1,
  /** Least and greatest k_ext of the galaxies, per band xyz: where a ray may end, and how finely it steps. */
  extLeast: 1, extMost: 1,
  /**
   * The H II regions of every galaxy: x first row, y seats in use (region_froxel). With more regions than seats z the first row of
   * the list of their rows (0: number i has seat i, whole), w that of the seats' shares (vt_hii_seat).
   */
  regions: 1,
  /**
   * The camera origin in each of up to four galaxies' own frames, in two parts that add up (2 rows each): single precision alone
   * would set a nebula of 0.3 pc down a pixel off, another one every frame (vt_from_centre). host.ts writeOrigin writes them.
   */
  places: 8,
  /** x: below this many pixels no remnant or wind shell has a map to show (host.ts objects). */
  shells: 1,
} as const;
export const VtFrameRow = firstRows(VT_FRAME_SIZES);
export const VT_FRAME_ROWS = allRows(VT_FRAME_SIZES);
/** One H II region, after the gas blocks. hii-march.wgsl says what each number is; its constants there (HII_MAP and so on) are written from this list. */
export const HiiRows = new Table('HII', {
  front: ['radius', 'used', 'absorbed', 'widest'], map: ['x', 'y', 'size', 'core'], cloud: ['x', 'y', 'z', 'sigma'], light: ['peak', 'tau', 'line', 'stars'],
  giant: ['x', 'y', 'z', 'sigma'], giantGas: ['peak', 'radius', 'through', 'within'], craft: ['block', 'walls', 'light', 'stars'], lines: ['high', 'low', 'edge', 'mean'],
  place: ['x', 'y', 'z', 'reach'], own: ['pc', 'system', 'halo', 'wall'], sum: ['held', 'coming', 'push', 'drift'], rim: ['sulphur', 'nitrogen'],
} as const);
export const VT_HII_ROWS = HiiRows.rows;

export const VT_BAND_ROWS = 5;
export const VT_COLOUR_ROWS = 4;
export const VT_ANCHOR_ROWS = 47;
/** Rows of one remnant or wind shell (remnant-march.wgsl), after the regions, and of one planetary nebula (pn-march.wgsl) after those. */
export const VT_SHELL_ROWS = 6, VT_PN_ROWS = 3;
export const VT_MAX_COMP = 4;
export const VT_COMP_ROWS_SYS = 6;
/** System block, from VtSystem.tables.x. */
export const VT_SYS_SIZES = {
  /** DustFieldParams (dust-field.wgsl, 8 vec4). */
  field: 8,
  /** Shear backtrace angles (16 radial nodes in sqrt R). */
  shear: 4,
  /** x winding, y shear radius scale, z kpc per local unit, w local units per world unit. */
  misc: 1,
  /** Gas geometry: x rMin, y ln(rMax/rMin), z radial rows, w lifted scale height. */
  gas: 1,
  /** x DIG scale height, y loss of calm warm gas per young-star weight (gas-maps.ts CALM_LOSS), z root level, w content max level. */
  misc2: 1,
  /** Halo dust: x in-plane semi-axis of its ellipsoid about the local origin (0 = unbounded), y plane and centre z (local),
   *  z scale height (local; 0 = no profile), w vertical semi-axis (vt_halo_inside, applied analytically; below 0: its edge is cut hard). */
  halo: 1,
  /** Nebular state of the smooth remainder: x log U, y age (yr) of the unresolved H II; z log U, w age (yr) of the DIG. */
  neb: 1,
  /** Gas rows: [2k] rms heights of H2, cold HI, warm HI, w arm phase; [2k+1] log-density variances. */
  gasRows: 128,
  /** Preimage components (VT_MAX_COMP x VT_COMP_ROWS_SYS, fill-tables VtFillComp packing): canon_from_local (4 rows), info
   *  (x gas layer, y flags bit 0 primary, z absolute vt_tables row of the layer's gas block, w component count on component 0),
   *  geom (x canonical length per local length, y amplitude). */
  comps: VT_MAX_COMP * VT_COMP_ROWS_SYS,
  /** What the picture's three bands see of this galaxy, at its own redshift (host.ts writeFrame):
   *  0 k_ext (A_band / A_V) xyz, w dust multiplier (column scale; 0 = dust off)
   *  1 single-scattering albedo xyz, w multiple-scattering factor f_ms
   *  2 HG asymmetry g xyz
   *  3 dust IR: y absorbed power per gram for a unit of light on the dust, z q_PAH, w on
   *  4 x multiple-scatter boost, yzw 21 cm light per unit of dust depth and hydrogen per dust */
  bands: VT_BAND_ROWS,
  /** Band light per 1e6 Lsun r of the line groups of its H II regions (high-ion, hydrogen and continuum, [N II] and [O II]) and of
   *  young stars; w of the first three: [S II] and [O I] (spectra.ts nebularGroupLight). */
  colours: VT_COLOUR_ROWS,
  /** Its H II regions (hii-gpu.ts HiiLight): x share of its leaked photons taken near them, y how far their light goes (local
   *  units), z starlight that dust near them scatters itself. */
  hii: 1,
  /** The camera origin, rewritten when it moves (origin.ts): the noise anchor (physics/dust/anchor.ts, DUST_ANCHOR_ROWS), then the
   *  origin's lattice cell at VT_ANCHOR_LEVEL (biased integers) and its remainder. Last, so that its length moves nothing else. */
  anchor: VT_ANCHOR_ROWS,
} as const;
export const VtSysRow = firstRows(VT_SYS_SIZES);
export const VT_SYSTEM_ROWS = allRows(VT_SYS_SIZES);
/** Gas blocks, one per gas layer: that layer's GasMapParams, then 64 values of hydrogen per dust. They sit anywhere in vt_tables (the
 *  host places them after the eye's rows); components name them by absolute row. */
export const VT_GAS_BLOCK_ROWS = 149;
export const VT_GAS_TABLE = 64;
/** Rows of the eye's starlight table from VtSystem.tables.y (starlight.ts eyeRows). */
export const VT_EYE_ROWS = 3;

/** Profile types of a channel's vertical reconstruction kernel (section 4.2). */
export const VtProfile = { NONE: 0, SECH2: 1, GAUSS: 2, EXP: 3 } as const;
