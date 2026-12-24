/** The shader text of matter with every family in it. `mat_at` is the only way from a row to a surface. */
import matterWgsl from './matter.wgsl?raw';
import lightWgsl from './matter-light.wgsl?raw';
import { FAMILIES } from './families/index';
import { NONE, type Cause, type Family, type Matter, type MaterialRow, type V3 } from './types';

export function matterCode(families: readonly Family[] = FAMILIES): string {
  return `${matterWgsl}
${families.map(f => f.wgsl.trim()).join('\n')}
// p: metres, on the item at rest; fp: metres a pixel covers there.
fn mat_at(row: u32, p: vec3f, n: vec3f, fp: f32, cause: Cause) -> Matter {
  let r = material_row(row);
  switch r.family {
${families.map((f, i) => i ? `    case ${i}u: { return mat_${f.id}(r, p, n, fp, cause); }` : '').filter(Boolean).join('\n')}
    default: { return mat_${families[0]!.id}(r, p, n, fp, cause); }
  }
}
${lightWgsl}`;
}

export const matterAt = (r: MaterialRow, p: V3, n: V3, fp: number, c: Cause, families: readonly Family[] = FAMILIES): Matter =>
  (families[r.family] ?? families[0]!).twin(r, p, n, fp, c);

export { NONE };
