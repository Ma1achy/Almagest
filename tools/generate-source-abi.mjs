import { writeFileSync } from 'node:fs';

// source: Galaxy-JEPA v2 catalogue and fixture wire layout
const constants = {
  "RESERVED_STREAM_LIMIT": 64,
  "STREAM_PHOTO_STELLAR": 64,
  "STREAM_PHOTO_DUST": 65,
  "STREAM_PHOTO_KNOTS": 66,
  "STREAM_PHOTO_VARIATION": 68,
  "STREAM_PHOTO_NOISE": 69,
  "STREAM_PHOTO_FGSTARS": 70,
  "SOURCE_RESIDUAL_FLOATS": 16,
  "PROJECTED_POINT_WORDS": 12,
  "TILE_SIZE_PX": 16,
  "MAX_PRIMS_PER_TILE": 4096,
  "TILE_CAPACITY_BITS": 13,
  "TILE_PRIM_INDEX_BITS": 19,
  "MAX_BRIGHT_SPIKES": 256,
  "SPIKE_MACRO_TILE_PX": 64,
  "EXT_VOL_NX": 96,
  "EXT_VOL_NY": 96,
  "EXT_VOL_NZ": 64,
  "MAX_VOL_LIGHTS": 24,
  "ABI_VERSION": 2,
  "SOURCE_BYTES": 64,
  "SOURCE_FLOATS": 16
};
const groups = {
  "SourceEmitterFamily": {
    "CONTINUUM": 0,
    "DL07": 1
  },
  "SourceProvenance": {
    "PROCEDURAL_SCAFFOLD": 0,
    "LEARNED_RESIDUAL": 1,
    "POPULATION_STAR": 2,
    "LEARNED_STAR": 3
  },
  "SourceFlags": {
    "IS_DUST_EMISSION": 1,
    "IS_FOREGROUND_STAR": 2,
    "IS_DUST_EXTINCTION": 4
  },
  "SourceArchetype": {
    "DIFFUSE_STELLAR": 0,
    "FRACTAL_DUST": 1,
    "HII_NEBULA": 2,
    "STAR_CLUSTER": 3,
    "POINT_STAR": 4,
    "AGN_OUTFLOW": 5
  },
  "SourceComponent": {
    "BULGE": 0,
    "HALO": 1,
    "BAR": 2,
    "RING": 3,
    "DISC": 4,
    "STREAM": 5,
    "CLUMP": 6,
    "DUST_EMISSION": 7,
    "SHELL": 8,
    "TIDAL": 9,
    "FOREGROUND_STAR": 10
  }
};
const fields = {
  "class_id": [
    0,
    255
  ],
  "component": [
    8,
    3840
  ],
  "provenance": [
    12,
    12288
  ],
  "flags": [
    14,
    114688
  ],
  "level": [
    17,
    917504
  ],
  "archetype": [
    20,
    7340032
  ],
  "family": [
    23,
    58720256
  ],
  "frame": [
    26,
    4227858432
  ]
};

const header = '// source: tools/generate-source-abi.mjs';
const ts = [header, '', 'export const ABI_DIGEST = "dd397ec47f3f9a9debc33864fb6078707e1b9d03cec7b444a1d03fdb4ecf75f7";'];
const wgsl = [header, ''];
function layout(name, entries, words) {
  let offset = 0;
  const positions = {};
  wgsl.push(`struct ${name} {`);
  for (const [key, type] of Object.entries(entries)) {
    positions[key === 'meta_word' ? 'meta' : key] = offset;
    wgsl.push(`  ${key}: ${type},`);
    offset += Number(type.match(/vec(\d)/)?.[1] ?? 1);
  }
  wgsl.push('}');
  ts.push(`export const ${words} = ${JSON.stringify(positions)} as const;`);
  return offset;
}
const start = { pos: 'vec3<f32>', meta_word: 'u32' };
const light = { log_amp: 'f32', spec01: 'u32', spec23: 'u32', seed_id: 'u32' };
layout('SourceRecord', { ...start, scale: 'vec3<f32>', dust_or_neb: 'f32', quat: 'vec4<f32>', ...light }, 'Word');
constants.POINT_WORDS = layout('Point', { ...start, reference: 'vec3<f32>', colour: 'f32', ...light }, 'PointWord');
constants.POINT_BYTES = 4 * constants.POINT_WORDS;
constants.FIELD_WORDS = layout('FieldSource', { x: 'f32', y: 'f32', z: 'f32', meta_word: 'u32', ...light, nebular: 'f32' }, 'FieldWord');
constants.POINT_PRECISE = 1 << 16;
for (const [name, [shift, mask]] of Object.entries(fields)) {
  constants['SHIFT_' + name.toUpperCase()] = shift;
  constants['MASK_' + name.toUpperCase()] = mask;
}
for (const [name, value] of Object.entries(constants)) {
  ts.push(`export const ${name} = ${value};`);
  wgsl.push(`const ${name}: u32 = ${value}u;`);
}
for (const [group, values] of Object.entries(groups)) {
  ts.push(`export const ${group} = ${JSON.stringify(values)} as const;`);
  const prefix = group.replace(/^Source(Emitter)?/, '').toUpperCase();
  for (const [key, value] of Object.entries(values)) wgsl.push(`const ${prefix}_${key}: u32 = ${value}u;`);
}
for (const key of Object.keys(fields)) {
  const k = key.toUpperCase(), name = key.replace(/(?:^|_)(\w)/g, (_, c) => c.toUpperCase());
  ts.push(`export function meta${name}(m: number): number { return (m & MASK_${k}) >>> SHIFT_${k}; }
export function with${name}(m: number, v: number): number {
  if (!Number.isInteger(v) || v < 0 || v > (MASK_${k} >>> SHIFT_${k})) throw new RangeError('${key}');
  return ((m & ~MASK_${k}) | (v << SHIFT_${k})) >>> 0;
}`);
  wgsl.push(`fn meta_${key}(m: u32) -> u32 { return (m & MASK_${k}) >> SHIFT_${k}; }`);
}
ts.push(`export function withLevelAndProvenance(m: number, level: number, provenance: number): number {
  return withProvenance(withLevel(m, level), provenance);
}`);
for (const [path, lines] of [['abi.ts', ts], ['shaders/abi.wgsl', wgsl]]) {
  writeFileSync(new URL('../src/generated/' + path, import.meta.url), lines.join('\n') + '\n');
}
