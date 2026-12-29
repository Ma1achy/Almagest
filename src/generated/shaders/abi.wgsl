// source: tools/generate-source-abi.mjs

struct SourceRecord {
  pos: vec3<f32>,
  meta_word: u32,
  scale: vec3<f32>,
  dust_or_neb: f32,
  quat: vec4<f32>,
  log_amp: f32,
  spec01: u32,
  spec23: u32,
  seed_id: u32,
}
struct Point {
  pos: vec3<f32>,
  meta_word: u32,
  reference: vec3<f32>,
  colour: f32,
  log_amp: f32,
  spec01: u32,
  spec23: u32,
  seed_id: u32,
}
struct FieldSource {
  x: f32,
  y: f32,
  z: f32,
  meta_word: u32,
  log_amp: f32,
  spec01: u32,
  spec23: u32,
  seed_id: u32,
  nebular: f32,
}
const RESERVED_STREAM_LIMIT: u32 = 64u;
const STREAM_PHOTO_STELLAR: u32 = 64u;
const STREAM_PHOTO_DUST: u32 = 65u;
const STREAM_PHOTO_KNOTS: u32 = 66u;
const STREAM_PHOTO_VARIATION: u32 = 68u;
const STREAM_PHOTO_NOISE: u32 = 69u;
const STREAM_PHOTO_FGSTARS: u32 = 70u;
const SOURCE_RESIDUAL_FLOATS: u32 = 16u;
const PROJECTED_POINT_WORDS: u32 = 12u;
const TILE_SIZE_PX: u32 = 16u;
const MAX_PRIMS_PER_TILE: u32 = 4096u;
const TILE_CAPACITY_BITS: u32 = 13u;
const TILE_PRIM_INDEX_BITS: u32 = 19u;
const MAX_BRIGHT_SPIKES: u32 = 256u;
const SPIKE_MACRO_TILE_PX: u32 = 64u;
const EXT_VOL_NX: u32 = 96u;
const EXT_VOL_NY: u32 = 96u;
const EXT_VOL_NZ: u32 = 64u;
const MAX_VOL_LIGHTS: u32 = 24u;
const ABI_VERSION: u32 = 2u;
const SOURCE_BYTES: u32 = 64u;
const SOURCE_FLOATS: u32 = 16u;
const POINT_WORDS: u32 = 12u;
const POINT_BYTES: u32 = 48u;
const FIELD_WORDS: u32 = 9u;
const POINT_PRECISE: u32 = 65536u;
const SHIFT_CLASS_ID: u32 = 0u;
const MASK_CLASS_ID: u32 = 255u;
const SHIFT_COMPONENT: u32 = 8u;
const MASK_COMPONENT: u32 = 3840u;
const SHIFT_PROVENANCE: u32 = 12u;
const MASK_PROVENANCE: u32 = 12288u;
const SHIFT_FLAGS: u32 = 14u;
const MASK_FLAGS: u32 = 114688u;
const SHIFT_LEVEL: u32 = 17u;
const MASK_LEVEL: u32 = 917504u;
const SHIFT_ARCHETYPE: u32 = 20u;
const MASK_ARCHETYPE: u32 = 7340032u;
const SHIFT_FAMILY: u32 = 23u;
const MASK_FAMILY: u32 = 58720256u;
const SHIFT_FRAME: u32 = 26u;
const MASK_FRAME: u32 = 4227858432u;
const FAMILY_CONTINUUM: u32 = 0u;
const FAMILY_DL07: u32 = 1u;
const PROVENANCE_PROCEDURAL_SCAFFOLD: u32 = 0u;
const PROVENANCE_LEARNED_RESIDUAL: u32 = 1u;
const PROVENANCE_POPULATION_STAR: u32 = 2u;
const PROVENANCE_LEARNED_STAR: u32 = 3u;
const FLAGS_IS_DUST_EMISSION: u32 = 1u;
const FLAGS_IS_FOREGROUND_STAR: u32 = 2u;
const FLAGS_IS_DUST_EXTINCTION: u32 = 4u;
const ARCHETYPE_DIFFUSE_STELLAR: u32 = 0u;
const ARCHETYPE_FRACTAL_DUST: u32 = 1u;
const ARCHETYPE_HII_NEBULA: u32 = 2u;
const ARCHETYPE_STAR_CLUSTER: u32 = 3u;
const ARCHETYPE_POINT_STAR: u32 = 4u;
const ARCHETYPE_AGN_OUTFLOW: u32 = 5u;
const COMPONENT_BULGE: u32 = 0u;
const COMPONENT_HALO: u32 = 1u;
const COMPONENT_BAR: u32 = 2u;
const COMPONENT_RING: u32 = 3u;
const COMPONENT_DISC: u32 = 4u;
const COMPONENT_STREAM: u32 = 5u;
const COMPONENT_CLUMP: u32 = 6u;
const COMPONENT_DUST_EMISSION: u32 = 7u;
const COMPONENT_SHELL: u32 = 8u;
const COMPONENT_TIDAL: u32 = 9u;
const COMPONENT_FOREGROUND_STAR: u32 = 10u;
fn meta_class_id(m: u32) -> u32 { return (m & MASK_CLASS_ID) >> SHIFT_CLASS_ID; }
fn meta_component(m: u32) -> u32 { return (m & MASK_COMPONENT) >> SHIFT_COMPONENT; }
fn meta_provenance(m: u32) -> u32 { return (m & MASK_PROVENANCE) >> SHIFT_PROVENANCE; }
fn meta_flags(m: u32) -> u32 { return (m & MASK_FLAGS) >> SHIFT_FLAGS; }
fn meta_level(m: u32) -> u32 { return (m & MASK_LEVEL) >> SHIFT_LEVEL; }
fn meta_archetype(m: u32) -> u32 { return (m & MASK_ARCHETYPE) >> SHIFT_ARCHETYPE; }
fn meta_family(m: u32) -> u32 { return (m & MASK_FAMILY) >> SHIFT_FAMILY; }
fn meta_frame(m: u32) -> u32 { return (m & MASK_FRAME) >> SHIFT_FRAME; }
