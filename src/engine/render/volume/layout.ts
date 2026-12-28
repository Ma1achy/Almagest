import { Table } from '../../../core/memory/table';
import { DUST_ANCHOR_ROWS } from '../../../makers/cosmos/galaxy/physics/dust/anchor';
import { GAS_TABLE, GasParams } from '../../../makers/cosmos/galaxy/physics/dust/gas/rows';
import { VT_LEVEL_BIAS } from '../../../universe/web/lattice';

export const VT_NODE_WORDS = 20;
export const VT_NODE_BYTES = 80;
export const VtNodeWord = {
  ix: 0, iy: 1, iz: 2,
  levelParent: 3,
  child: 4, dust: 5, star: 6, // source: carried-gpu.ts, one-based brick index
  carried: 7, prims: 8, kappa: 9, emis: 10, curv: 11,
  scaleDust: 12, scaleStar: 13, stats: 14, stars: 15,
  sum: 16, sumNext: 17, sumChild: 18, sumBelow: 19,
} as const;

export const VT_NO_PARENT = 0xffffff;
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

export const VT_SYSTEM_FLOATS = 56;
export const VT_SYSTEM_BYTES = 224;
export const VtSystemFloat = {
  localFromView: 0, viewFromLocal: 16,
  aabbLo: 32, aabbHi: 36,
  root: 40,
  rootLo: 44,
  tables: 48,
  key: 52,
} as const;

export const VtKey = { born: 0, gas: 1, reach: 2, level: 3 } as const;

export const VtPrimRows = new Table('VT_PRIM', { centre: ['x', 'y', 'z', 'kind:u32'], frame: 3, params: 1, params2: 1 } as const);
export const VT_PRIM_FLOATS = 4 * VtPrimRows.rows;
export const VT_PRIM_BYTES = 4 * VT_PRIM_FLOATS;
export const VtPrimKind = { CLOUD: 1, CAVITY: 2, HII: 3, CLUSTER: 4, SUM: 5, FLOW: 6, SHELL: 7, PN: 8, STUDY: 9 } as const;
// source: BRICKS 4.5, regionSums in prims.ts, flow.ts and the remnant march and pn-march shaders
export const VtPrimSlot = {
  cluster: { axes: VtPrimRows.float('frame'), norm: VtPrimRows.float('params'), sed: VtPrimRows.float('params') + 1 },
} as const;

export const VtFrameRows = new Table('VT_FRAME', {
  gamer: ['all', 'one', 'two', 'three'],
  steps: ['least', 'hydrogen'],
  extLeast: ['r', 'g', 'b'], extMost: ['r', 'g', 'b'],
  regions: ['first', 'seats', 'list', 'shares'],
  places: 8,
  shells: ['least'],
} as const);
export const VtFrameRow = VtFrameRows.at;
export const VT_FRAME_ROWS = VtFrameRows.rows;
export const HiiRows = new Table('HII', {
  front: ['radius', 'used', 'absorbed', 'widest'], map: ['x', 'y', 'size', 'core'], cloud: ['x', 'y', 'z', 'sigma'], light: ['peak', 'tau', 'line', 'stars'],
  giant: ['x', 'y', 'z', 'sigma'], giantGas: ['peak', 'radius', 'through', 'within'], craft: ['block', 'walls', 'light', 'stars'], lines: ['high', 'low', 'edge', 'mean'],
  place: ['x', 'y', 'z', 'reach'], own: ['pc', 'system', 'halo', 'wall'], sum: ['held', 'coming', 'push', 'drift'], rim: ['sulphur', 'nitrogen'],
} as const);
export const VT_HII_ROWS = HiiRows.rows;

export const ShellRows = new Table('SHELL', {
  radii: ['mean', 'least', 'most', 'behind'], maps: ['shapeX', 'shapeY', 'lightX', 'lightY'], size: ['light', 'slope', 'shape', 'strands'],
  light: ['hydrogen', 'o3', 'n2', 's2'], field: ['x', 'y', 'z', 'along'], phase: ['x', 'y', 'z', 'smooth'],
} as const);
export const VT_SHELL_ROWS = ShellRows.rows;
export const PnRows = new Table('PN', { light: ['high', 'hydrogen', 'low', 'star'], map: ['x', 'y', 'n', 'm'], size: ['grid', 'rms', 'outer', 'globules'] } as const);
export const VT_PN_ROWS = PnRows.rows;
export const VtBandRows = new Table('VT_BAND', {
  ext: ['r', 'g', 'b', 'dust'],
  albedo: ['r', 'g', 'b', 'more'],
  phase: ['r', 'g', 'b'],
  warm: ['none', 'power', 'pah', 'on'],
  line: ['boost', 'r', 'g', 'b'],
} as const);
export const VT_BAND_ROWS = VtBandRows.rows;
export const VT_COLOUR_ROWS = 4;
export const VT_MAX_COMP = 4;
export const VtPartRows = new Table('VT_PART', {
  from: 4,
  info: ['layer:u32', 'flags:u32', 'block:u32', 'count:u32'],
  geom: ['length', 'amplitude'],
} as const);
export const VtSysRows = new Table('VT_SYS', {
  fieldScale: 1, fieldShape: 1, fieldPhase: 1, fieldAmp: 4, fieldGamer: 1,
  shear: 4,
  misc: ['winding', 'shearRadius', 'kpcPerUnit', 'localPerWorld'],
  geom: ['rMin', 'lnSpan', 'nR', 'lifted'],
  dig: ['height', 'calmLoss', 'rootLevel', 'maxLevel'],
  halo: ['radius', 'plane', 'height', 'extent'],
  neb: ['hiiU', 'hiiAge', 'digU', 'digAge'],
  heights: 2 * GAS_TABLE,
  comp: VT_MAX_COMP * VtPartRows.rows,
  bands: VtBandRows.rows,
  // source: spectra.ts nebularGroupLight, band light per 1e6 solar r-band luminosities
  colour: VT_COLOUR_ROWS,
  hii: ['near', 'reach', 'light'],
  anchor: DUST_ANCHOR_ROWS, cell: ['x:u32', 'y:u32', 'z:u32'], cellRest: ['x', 'y', 'z'],
  afar: ['back', 'gone'],
} as const);
export const VtSysRow = VtSysRows.at;
export const VT_SYSTEM_ROWS = VtSysRows.rows;
export const VT_ANCHOR_ROWS = VT_SYSTEM_ROWS - VtSysRow.anchor;
export const VtGasBlock = new Table('GAS_BLOCK', { params: GasParams.rows, hydrogen: GAS_TABLE / 4 } as const);
export const VT_GAS_BLOCK_ROWS = VtGasBlock.rows;
export const VT_GAS_TABLE = GAS_TABLE;
export const VtEyeRows = new Table('VT_EYE', {
  axis: ['x', 'y', 'packing', 'far'],
  toward: ['x', 'y', 'packing', 'gasMass'],
  eye: ['x', 'y', 'z'],
} as const);
export const VT_EYE_ROWS = VtEyeRows.rows;

export const VtProfile = { NONE: 0, SECH2: 1, GAUSS: 2, EXP: 3 } as const;
