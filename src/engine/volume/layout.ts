/**
 * Binary layouts shared by the CPU (fill, residency, twin) and the WGSL
 * sampler (vt-traverse.wgsl). BRICKS.md sections 3.2-3.4, 4.5 and 7.1.
 * Every offset here is mirrored in WGSL; tests/unit/vt-node-layout.test.ts
 * checks the struct sizes against the shader via wgsl_reflect.
 */
import { Table } from '../table';
import { DUST_ANCHOR_ROWS } from '../../makers/galaxy/physics/dust/anchor';
import { GAS_TABLE, GasParams } from '../../makers/galaxy/physics/dust/gas-rows';
import { VT_LEVEL_BIAS } from '../../universe/lattice';

/** VtNode: 20 words, 80 B. */
export const VT_NODE_WORDS = 20;
export const VT_NODE_BYTES = 80;
/** Word offsets inside a node (u32 view; floats are bit-cast). */
export const VtNodeWord = {
  ix: 0, iy: 1, iz: 2,
  /** low 8 bits: level + VT_LEVEL_BIAS; high 24 bits: parent node index (VT_NO_PARENT for a root). */
  levelParent: 3,
  child: 4, dust: 5, star: 6, /** Its brick of carried gas + 1 (carried-gpu.ts), 0: none. */ carried: 7, prims: 8, kappa: 9, emis: 10, curv: 11,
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
  /** Of its carried gas (VtKey; carried-gpu.ts carriedKey, all 0 without). */
  key: 52,
} as const;

/** VtSystem.key as words; `reach` is a float's bits. */
export const VtKey = { born: 0, gas: 1, reach: 2, level: 3 } as const;

/** VtPrim. */
export const VtPrimRows = new Table('VT_PRIM', { centre: ['x', 'y', 'z', 'kind:u32'], frame: 3, params: 1, params2: 1 } as const);
export const VT_PRIM_FLOATS = 4 * VtPrimRows.rows;
export const VT_PRIM_BYTES = 4 * VT_PRIM_FLOATS;
export const VtPrimKind = { CLOUD: 1, CAVITY: 2, HII: 3, CLUSTER: 4, SUM: 5, FLOW: 6, SHELL: 7, PN: 8, /** A studied nebula (study/). */ STUDY: 9, GROUP: 10 } as const;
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
 * FLOW (stored flow, engine/volume/flow.ts): params x = its record in the vt_flows uniform. The
 *   record holds the box's own frame; the prim only says which nodes it touches.
 * SHELL, PN: params x its first row in vt_tables (kinds/remnant/march.wgsl, pn-march.wgsl), y pc per local unit, z attach radius (local)
 * GROUP (prim-groups.ts): centre of the bounding ball (local); params x intrinsic radius (local), y footprint widening,
 *   z records inside the group, w bitmask of their kinds
 * Readers go through these names, never raw offsets.
 */
export const VtPrimSlot = {
  cluster: { axes: VtPrimRows.float('frame'), norm: VtPrimRows.float('params'), sed: VtPrimRows.float('params') + 1 },
} as const;

/**
 * vt_tables (array<vec4f>): a frame block at row 0, then a block of every galaxy, the eye's rows, the gas blocks and the regions.
 * Each table is ONE list of names, in order (engine/table.ts). A new use gets a name here, never a number of its own: the offsets of the
 * writers and the shaders' constants (node tools/rows/write.mjs) follow from the list.
 */
/** Frame block, nothing of which belongs to one galaxy. */
export const VtFrameRows = new Table('VT_FRAME', {
  /** Bounds of the noise with all bands, one, two and three. */
  gamer: ['all', 'one', 'two', 'three'],
  /** Least extinction over tau_V the step rules assume; 1 where a band of any galaxy holds its 21 cm line. */
  steps: ['least', 'hydrogen'],
  /** Least and greatest k_ext of the galaxies in each band: where a ray may end, and how finely it steps. */
  extLeast: ['r', 'g', 'b'], extMost: ['r', 'g', 'b'],
  /**
   * The H II regions of every galaxy: first row, seats in use (region_froxel). With more regions than seats `list` is the first row of
   * the list of their rows (0: number i has seat i, whole), `shares` that of the seats' shares (vt_hii_seat).
   */
  regions: ['first', 'seats', 'list', 'shares'],
  /**
   * The camera origin in each of up to four galaxies' own frames, in two parts that add up (2 rows each): single precision alone
   * would set a nebula of 0.3 pc down a pixel off, another one every frame (vt_from_centre). host.ts writeOrigin writes them.
   */
  places: 8,
  /** Below this many pixels no remnant or wind shell has a map to show (host.ts objects). */
  shells: ['least'],
} as const);
export const VtFrameRow = VtFrameRows.at;
export const VT_FRAME_ROWS = VtFrameRows.rows;
/** One H II region, after the gas blocks. hii-march.wgsl says what each number is; its constants there (HII_MAP and so on) are written from this list. */
export const HiiRows = new Table('HII', {
  front: ['radius', 'used', 'absorbed', 'widest'], map: ['x', 'y', 'size', 'core'], cloud: ['x', 'y', 'z', 'sigma'], light: ['peak', 'tau', 'line', 'stars'],
  giant: ['x', 'y', 'z', 'sigma'], giantGas: ['peak', 'radius', 'through', 'within'], craft: ['block', 'walls', 'light', 'stars'], lines: ['high', 'low', 'edge', 'mean'],
  place: ['x', 'y', 'z', 'reach'], own: ['pc', 'system', 'halo', 'wall'], sum: ['held', 'coming', 'push', 'drift'], rim: ['sulphur', 'nitrogen'],
} as const);
export const VT_HII_ROWS = HiiRows.rows;

/** One remnant or wind shell, after the regions (kinds/remnant/march.wgsl says what its numbers are). */
export const ShellRows = new Table('SHELL', {
  radii: ['mean', 'least', 'most', 'behind'], maps: ['shapeX', 'shapeY', 'lightX', 'lightY'], size: ['light', 'slope', 'shape', 'strands'],
  light: ['hydrogen', 'o3', 'n2', 's2'], field: ['x', 'y', 'z', 'along'], phase: ['x', 'y', 'z', 'smooth'],
} as const);
export const VT_SHELL_ROWS = ShellRows.rows;
/** One planetary nebula, after the shells (pn-march.wgsl). */
export const PnRows = new Table('PN', { light: ['high', 'hydrogen', 'low', 'star'], map: ['x', 'y', 'n', 'm'], size: ['grid', 'rms', 'outer', 'globules'] } as const);
export const VT_PN_ROWS = PnRows.rows;
/** What the picture's three bands see of one galaxy, at its own redshift (host.ts writeFrame). */
export const VtBandRows = new Table('VT_BAND', {
  /** A_band / A_V, and the dust's multiplier (column scale; 0 = dust off). */
  ext: ['r', 'g', 'b', 'dust'],
  /** Single-scattering albedo, multiple-scattering factor. */
  albedo: ['r', 'g', 'b', 'more'],
  /** Asymmetry g of scattering. */
  phase: ['r', 'g', 'b'],
  /** Dust in the infrared: power taken in per gram for a unit of light on the dust, q_PAH, on. */
  warm: ['none', 'power', 'pah', 'on'],
  /** Boost of multiple scattering; 21 cm light per unit of dust depth and hydrogen per dust. */
  line: ['boost', 'r', 'g', 'b'],
} as const);
export const VT_BAND_ROWS = VtBandRows.rows;
export const VT_COLOUR_ROWS = 4;
/** One preimage of a galaxy's disc: the map to it, then the gas layer it draws from (fill-tables.ts vtFillComp; in f_data too). */
export const VT_MAX_COMP = 4;
export const VtPartRows = new Table('VT_PART', {
  /** canon_from_local, a column a row. */
  from: 4,
  /** Gas layer, flags (bit 0: primary), row of the layer's gas block in vt_tables, how many parts there are (on part 0). */
  info: ['layer:u32', 'flags:u32', 'block:u32', 'count:u32'],
  /** Canonical length per local length, amplitude. */
  geom: ['length', 'amplitude'],
} as const);
/** One galaxy's block, from VtSystem.tables.x. */
export const VtSysRows = new Table('VT_SYS', {
  /** DustFieldParams (dust-field.wgsl): 8 rows, written as one run. */
  fieldScale: 1, fieldShape: 1, fieldPhase: 1, fieldAmp: 4, fieldGamer: 1,
  /** Shear backtrace angles (16 radial nodes in sqrt R). */
  shear: 4,
  misc: ['winding', 'shearRadius', 'kpcPerUnit', 'localPerWorld'],
  /** Gas geometry: as GasParams.geom, and the lifted gas's scale height. */
  geom: ['rMin', 'lnSpan', 'nR', 'lifted'],
  /** Scale height of the diffuse ionised gas, loss of calm warm gas per young-star weight (gas-maps.ts CALM_LOSS), levels of the root and of the finest content. */
  dig: ['height', 'calmLoss', 'rootLevel', 'maxLevel'],
  /** Halo dust: in-plane semi-axis of its ellipsoid about the local origin (0 = unbounded), plane and centre z (local),
   *  scale height (local; 0 = no profile), vertical semi-axis (vt_halo_inside, applied analytically; below 0: its edge is cut hard). */
  halo: ['radius', 'plane', 'height', 'extent'],
  /** Nebular state of the smooth remainder: log U and age (yr) of the unresolved H II, then of the DIG. */
  neb: ['hiiU', 'hiiAge', 'digU', 'digAge'],
  /** As GasParams.profile, of the primary disc. */
  heights: 2 * GAS_TABLE,
  comp: VT_MAX_COMP * VtPartRows.rows,
  bands: VtBandRows.rows,
  /** Band light per 1e6 Lsun r of the line groups of its H II regions (high-ion, hydrogen and continuum, [N II] and [O II]) and of
   *  young stars; w of the first three: [S II] and [O I] (spectra.ts nebularGroupLight). */
  colour: VT_COLOUR_ROWS,
  /** Its H II regions (hii-gpu.ts HiiLight): share of its leaked photons taken near them, how far their light goes (local
   *  units), starlight that dust near them scatters itself. */
  hii: ['near', 'reach', 'light'],
  /** The camera origin, rewritten when it moves (origin.ts): the noise anchor (makers/galaxy/physics/dust/anchor.ts), then the origin's lattice cell at
   *  VT_ANCHOR_LEVEL (biased integers) and its remainder. Last, so that its length moves nothing else. */
  anchor: DUST_ANCHOR_ROWS, cell: ['x:u32', 'y:u32', 'z:u32'], cellRest: ['x', 'y', 'z'],
  /** The regions' giant clouds seen from afar: their gas over the dense clouds' in the map, and how much of them is there and no body. In the tables that the
   *  scene is built with `back` is the whole; with the origin it is what is back now (origin.ts). */
  afar: ['back', 'gone'],
} as const);
export const VtSysRow = VtSysRows.at;
export const VT_SYSTEM_ROWS = VtSysRows.rows;
/** Rows that move with the camera: from `anchor` to the end. */
export const VT_ANCHOR_ROWS = VT_SYSTEM_ROWS - VtSysRow.anchor;
/** Gas blocks, one per gas layer: that layer's parameters, then 64 values of hydrogen per dust. They sit anywhere in vt_tables (the
 *  host places them after the eye's rows); components name them by absolute row. */
export const VtGasBlock = new Table('GAS_BLOCK', { params: GasParams.rows, hydrogen: GAS_TABLE / 4 } as const);
export const VT_GAS_BLOCK_ROWS = VtGasBlock.rows;
export const VT_GAS_TABLE = GAS_TABLE;
/** The eye's starlight table, from VtSystem.tables.y (starlight.ts eyeRows; starlight-view.wgsl), in the galaxy's frame. */
export const VtEyeRows = new Table('VT_EYE', {
  /** The axis of the table, packing of the azimuth, farthest distance from the axis. */
  axis: ['x', 'y', 'packing', 'far'],
  /** Unit vector of azimuth zero, packing of the distance, the galaxy's gas mass. */
  toward: ['x', 'y', 'packing', 'gasMass'],
  eye: ['x', 'y', 'z'],
} as const);
export const VT_EYE_ROWS = VtEyeRows.rows;

/** Profile types of a channel's vertical reconstruction kernel (section 4.2). */
export const VtProfile = { NONE: 0, SECH2: 1, GAUSS: 2, EXP: 3 } as const;
