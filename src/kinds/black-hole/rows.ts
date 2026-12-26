import { FEED_HEAD, PATH } from './feed';
/** Head of the record in the shader's rows, four a row, in the order the core writes them (kinds/black-hole/core/src/ffi.rs, disc_rows). `disc.wgsl` reads them by these names. */
export const HEAD = ['lr0', 'dlr', 'in_', 'out_', 'edge', 'ri', 'a', 'limb', 'calm', 'ridge', 'even1', 'even2', 'floor_', 'lean', 'wide', 'ease',
  'cells', 'octaves', 'slope', 'large', 'born', 'rough', 'fine', 'warp', 'rise', 'tall', 'hump', 'haze', 'wisps', 'fold', 'rout', 'rim',
  'tear', 'soft', 'shear', 'reach', 'contrast', 'stride', 'most', 'spare3'] as const;
export const RADII = 512, CLOCKS = 28, LAW_R = 24, LAW_T = 160;
/** Rows of four: head, three a radius, what changes with time, then the law of the skin. 87 kB. */
export const ROW = { head: 0, radius: HEAD.length / 4, clocks: HEAD.length / 4 + 3 * RADII, law: HEAD.length / 4 + 3 * RADII + CLOCKS, all: HEAD.length / 4 + 3 * RADII + CLOCKS + LAW_R * LAW_T };
/** Reader for the shader, made from the names above. */
export const rowsWgsl = `struct HoleDisc { ${HEAD.map(n => `${n}: f32`).join(', ')} }
fn hole_disc_head(row: u32) -> HoleDisc { ${HEAD.map((_, i) => i % 4 ? '' : `let r${i / 4} = rows[row + ${i / 4}u]; `).join('')}return HoleDisc(${HEAD.map((_, i) => `r${i >> 2}.${'xyzw'[i % 4]}`).join(', ')}); }
const HD_RADIUS = ${ROW.radius}u; const HD_CLOCKS = ${ROW.clocks}u; const HD_RADII = ${RADII}.0; const HD_LAW = ${ROW.law}u; const HD_LAW_R = ${LAW_R}u; const HD_LAW_T = ${LAW_T}u;
const HD_FEED_ROW = ${ROW.all}u; const HD_FEED_HEAD = ${FEED_HEAD}u; const HD_PATH = ${PATH}u;
`;
