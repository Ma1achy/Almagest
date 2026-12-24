/** The shader text of matter with every family in it. `mat_at` is the only way from a row to a surface. */
import matterWgsl from './matter.wgsl?raw';
import lightWgsl from './matter-light.wgsl?raw';
import { ageWgsl, aged } from './age';
import { lawsWgsl } from './laws';
import { FAMILIES } from './families/index';
import { NONE, type Cause, type Family, type Matter, type MaterialRow, type V3 } from './types';

export function matterCode(families: readonly Family[] = FAMILIES): string {
  return `${matterWgsl}
${lawsWgsl}
${families.map(f => f.wgsl.trim()).join('\n')}
${ageWgsl}
fn mat_young(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, cause: Cause) -> Matter {
  switch r.family {
${families.map((f, i) => i ? `    case ${i}u: { return mat_${f.id}(r, p, n, fp, cause); }` : '').filter(Boolean).join('\n')}
    default: { return mat_${families[0]!.id}(r, p, n, fp, cause); }
  }
}
// p: metres, on the item at rest; fp: metres a pixel covers there.
fn mat_at(row: u32, p: vec3f, n: vec3f, fp: f32, cause: Cause) -> Matter {
  let r = material_row(row);
  return mat_aged(r, mat_young(r, p, n, fp, cause), p, fp, cause);
}
${lightWgsl}`;
}

export const matterAt = (r: MaterialRow, p: V3, n: V3, fp: number, c: Cause, families: readonly Family[] = FAMILIES): Matter =>
  aged(r, (families[r.family] ?? families[0]!).twin(r, p, n, fp, c), p, fp, c);

export { NONE };
