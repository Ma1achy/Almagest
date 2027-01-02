import { FEED_HEAD, PATH } from './feed';
export const HEAD = ['lr0', 'dlr', 'in_', 'out_', 'edge', 'ri', 'a', 'limb', 'calm', 'ridge', 'even1', 'even2', 'floor_', 'lean', 'wide', 'ease',
  'cells', 'octaves', 'slope', 'large', 'born', 'rough', 'fine', 'warp', 'rise', 'tall', 'hump', 'haze', 'wisps', 'fold', 'rout', 'rim',
  'tear', 'soft', 'shear', 'reach', 'contrast', 'stride', 'most', 'spare3'] as const;
export const RADII = 512, CLOCKS = 28, LAW_R = 24, LAW_T = 160;
const RADIAL_VECTORS = 3;
const radius = HEAD.length / 4, clocks = radius + RADIAL_VECTORS * RADII, law = clocks + CLOCKS;
export const ROW = { head: 0, radius, clocks, law, all: law + LAW_R * LAW_T };

export function hottest(rows: Float32Array): number {
  let peak = -Infinity;
  for (let i = 4 * ROW.radius; i < 4 * ROW.clocks; i += 4 * RADIAL_VECTORS) peak = Math.max(peak, rows[i]!);
  return Math.exp(peak);
}

export const rowsWgsl = `struct HoleDisc { ${HEAD.map(n => `${n}: f32`).join(', ')} }
fn hole_disc_head(row: u32) -> HoleDisc { ${HEAD.map((_, i) => i % 4 ? '' : `let r${i / 4} = rows[row + ${i / 4}u]; `).join('')}return HoleDisc(${HEAD.map((_, i) => `r${i >> 2}.${'xyzw'[i % 4]}`).join(', ')}); }
const HD_RADIUS = ${ROW.radius}u; const HD_CLOCKS = ${ROW.clocks}u; const HD_RADII = ${RADII}.0; const HD_LAW = ${ROW.law}u; const HD_LAW_R = ${LAW_R}u; const HD_LAW_T = ${LAW_T}u;
const HD_FEED_ROW = ${ROW.all}u; const HD_FEED_HEAD = ${FEED_HEAD}u; const HD_PATH = ${PATH}u;
`;
