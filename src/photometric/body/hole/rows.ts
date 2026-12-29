/** Head of the record in the shader's rows, four a row, in the order the core writes them (core/src/ffi.rs, disc_rows). `disc.wgsl` reads them by these names. */
export const HEAD = ['lr0', 'dlr', 'in_', 'out_', 'edge', 'ri', 'a', 'limb', 'calm', 'ridge', 'even1', 'even2', 'floor_', 'lean', 'wide', 'ease',
  'cells', 'octaves', 'slope', 'large', 'born', 'rough', 'fine', 'warp', 'rise', 'tall', 'hump', 'haze', 'wisps', 'fold', 'rout', 'rim',
  'tear', 'soft', 'shear', 'reach', 'contrast', 'spare1', 'spare2', 'spare3'] as const;
export const RADII = 512, CLOCKS = 28;
/** Rows of four: head, three a radius, then what changes with time. 25 kB. */
export const ROW = { head: 0, radius: HEAD.length / 4, clocks: HEAD.length / 4 + 3 * RADII, all: HEAD.length / 4 + 3 * RADII + CLOCKS };
/** Reader for the shader, made from the names above. */
export const rowsWgsl = `struct HoleDisc { ${HEAD.map(n => `${n}: f32`).join(', ')} }
fn hole_disc_head(row: u32) -> HoleDisc { ${HEAD.map((_, i) => i % 4 ? '' : `let r${i / 4} = rows[row + ${i / 4}u]; `).join('')}return HoleDisc(${HEAD.map((_, i) => `r${i >> 2}.${'xyzw'[i % 4]}`).join(', ')}); }
const HD_RADIUS = ${ROW.radius}u; const HD_CLOCKS = ${ROW.clocks}u; const HD_RADII = ${RADII}.0;
`;
