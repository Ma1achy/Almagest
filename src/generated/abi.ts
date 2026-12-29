// source: tools/generate-source-abi.mjs

export const ABI_DIGEST = "dd397ec47f3f9a9debc33864fb6078707e1b9d03cec7b444a1d03fdb4ecf75f7";
export const Word = {"pos":0,"meta":3,"scale":4,"dust_or_neb":7,"quat":8,"log_amp":12,"spec01":13,"spec23":14,"seed_id":15} as const;
export const PointWord = {"pos":0,"meta":3,"reference":4,"colour":7,"log_amp":8,"spec01":9,"spec23":10,"seed_id":11} as const;
export const FieldWord = {"x":0,"y":1,"z":2,"meta":3,"log_amp":4,"spec01":5,"spec23":6,"seed_id":7,"nebular":8} as const;
export const RESERVED_STREAM_LIMIT = 64;
export const STREAM_PHOTO_STELLAR = 64;
export const STREAM_PHOTO_DUST = 65;
export const STREAM_PHOTO_KNOTS = 66;
export const STREAM_PHOTO_VARIATION = 68;
export const STREAM_PHOTO_NOISE = 69;
export const STREAM_PHOTO_FGSTARS = 70;
export const SOURCE_RESIDUAL_FLOATS = 16;
export const PROJECTED_POINT_WORDS = 12;
export const TILE_SIZE_PX = 16;
export const MAX_PRIMS_PER_TILE = 4096;
export const TILE_CAPACITY_BITS = 13;
export const TILE_PRIM_INDEX_BITS = 19;
export const MAX_BRIGHT_SPIKES = 256;
export const SPIKE_MACRO_TILE_PX = 64;
export const EXT_VOL_NX = 96;
export const EXT_VOL_NY = 96;
export const EXT_VOL_NZ = 64;
export const MAX_VOL_LIGHTS = 24;
export const ABI_VERSION = 2;
export const SOURCE_BYTES = 64;
export const SOURCE_FLOATS = 16;
export const POINT_WORDS = 12;
export const POINT_BYTES = 48;
export const FIELD_WORDS = 9;
export const POINT_PRECISE = 65536;
export const SHIFT_CLASS_ID = 0;
export const MASK_CLASS_ID = 255;
export const SHIFT_COMPONENT = 8;
export const MASK_COMPONENT = 3840;
export const SHIFT_PROVENANCE = 12;
export const MASK_PROVENANCE = 12288;
export const SHIFT_FLAGS = 14;
export const MASK_FLAGS = 114688;
export const SHIFT_LEVEL = 17;
export const MASK_LEVEL = 917504;
export const SHIFT_ARCHETYPE = 20;
export const MASK_ARCHETYPE = 7340032;
export const SHIFT_FAMILY = 23;
export const MASK_FAMILY = 58720256;
export const SHIFT_FRAME = 26;
export const MASK_FRAME = 4227858432;
export const SourceEmitterFamily = {"CONTINUUM":0,"DL07":1} as const;
export const SourceProvenance = {"PROCEDURAL_SCAFFOLD":0,"LEARNED_RESIDUAL":1,"POPULATION_STAR":2,"LEARNED_STAR":3} as const;
export const SourceFlags = {"IS_DUST_EMISSION":1,"IS_FOREGROUND_STAR":2,"IS_DUST_EXTINCTION":4} as const;
export const SourceArchetype = {"DIFFUSE_STELLAR":0,"FRACTAL_DUST":1,"HII_NEBULA":2,"STAR_CLUSTER":3,"POINT_STAR":4,"AGN_OUTFLOW":5} as const;
export const SourceComponent = {"BULGE":0,"HALO":1,"BAR":2,"RING":3,"DISC":4,"STREAM":5,"CLUMP":6,"DUST_EMISSION":7,"SHELL":8,"TIDAL":9,"FOREGROUND_STAR":10} as const;
export function metaClassId(m: number): number { return (m & MASK_CLASS_ID) >>> SHIFT_CLASS_ID; }
export function withClassId(m: number, v: number): number {
  if (!Number.isInteger(v) || v < 0 || v > (MASK_CLASS_ID >>> SHIFT_CLASS_ID)) throw new RangeError('class_id');
  return ((m & ~MASK_CLASS_ID) | (v << SHIFT_CLASS_ID)) >>> 0;
}
export function metaComponent(m: number): number { return (m & MASK_COMPONENT) >>> SHIFT_COMPONENT; }
export function withComponent(m: number, v: number): number {
  if (!Number.isInteger(v) || v < 0 || v > (MASK_COMPONENT >>> SHIFT_COMPONENT)) throw new RangeError('component');
  return ((m & ~MASK_COMPONENT) | (v << SHIFT_COMPONENT)) >>> 0;
}
export function metaProvenance(m: number): number { return (m & MASK_PROVENANCE) >>> SHIFT_PROVENANCE; }
export function withProvenance(m: number, v: number): number {
  if (!Number.isInteger(v) || v < 0 || v > (MASK_PROVENANCE >>> SHIFT_PROVENANCE)) throw new RangeError('provenance');
  return ((m & ~MASK_PROVENANCE) | (v << SHIFT_PROVENANCE)) >>> 0;
}
export function metaFlags(m: number): number { return (m & MASK_FLAGS) >>> SHIFT_FLAGS; }
export function withFlags(m: number, v: number): number {
  if (!Number.isInteger(v) || v < 0 || v > (MASK_FLAGS >>> SHIFT_FLAGS)) throw new RangeError('flags');
  return ((m & ~MASK_FLAGS) | (v << SHIFT_FLAGS)) >>> 0;
}
export function metaLevel(m: number): number { return (m & MASK_LEVEL) >>> SHIFT_LEVEL; }
export function withLevel(m: number, v: number): number {
  if (!Number.isInteger(v) || v < 0 || v > (MASK_LEVEL >>> SHIFT_LEVEL)) throw new RangeError('level');
  return ((m & ~MASK_LEVEL) | (v << SHIFT_LEVEL)) >>> 0;
}
export function metaArchetype(m: number): number { return (m & MASK_ARCHETYPE) >>> SHIFT_ARCHETYPE; }
export function withArchetype(m: number, v: number): number {
  if (!Number.isInteger(v) || v < 0 || v > (MASK_ARCHETYPE >>> SHIFT_ARCHETYPE)) throw new RangeError('archetype');
  return ((m & ~MASK_ARCHETYPE) | (v << SHIFT_ARCHETYPE)) >>> 0;
}
export function metaFamily(m: number): number { return (m & MASK_FAMILY) >>> SHIFT_FAMILY; }
export function withFamily(m: number, v: number): number {
  if (!Number.isInteger(v) || v < 0 || v > (MASK_FAMILY >>> SHIFT_FAMILY)) throw new RangeError('family');
  return ((m & ~MASK_FAMILY) | (v << SHIFT_FAMILY)) >>> 0;
}
export function metaFrame(m: number): number { return (m & MASK_FRAME) >>> SHIFT_FRAME; }
export function withFrame(m: number, v: number): number {
  if (!Number.isInteger(v) || v < 0 || v > (MASK_FRAME >>> SHIFT_FRAME)) throw new RangeError('frame');
  return ((m & ~MASK_FRAME) | (v << SHIFT_FRAME)) >>> 0;
}
export function withLevelAndProvenance(m: number, level: number, provenance: number): number {
  return withProvenance(withLevel(m, level), provenance);
}
