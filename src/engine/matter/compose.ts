/** The shader text of matter with every family in it. `mat_at` is the only way from a row to a surface. */
import matterWgsl from './matter.wgsl?raw';
import lightWgsl from './matter-light.wgsl?raw';
import airlessWgsl from './airless-law.wgsl?raw';
import { ageWgsl, aged } from './age';
import { lawsWgsl } from './laws';
import { FAMILIES } from './families/index';
import { NONE, type Cause, type Family, type Matter, type MaterialRow, type V3 } from '../../core/matter-types';

/** `only`: ids of the families a shader can meet; a row of another is drawn as the first, plain. Their numbers stay. */
export function matterCode(families: readonly Family[] = FAMILIES, only?: ReadonlySet<string>): string {
  const takes = (f: Family, i: number) => !i || !only || only.has(f.id);
  return `${matterWgsl}
${lawsWgsl}
${families.filter(takes).map(f => f.wgsl.trim()).join('\n')}
${ageWgsl}
fn mat_young(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, cause: Cause) -> Matter {
  switch r.family {
${families.map((f, i) => i && takes(f, i) ? `    case ${i}u: { return mat_${f.id}(r, p, n, fp, cause); }` : '').filter(Boolean).join('\n')}
    default: { return mat_${families[0]!.id}(r, p, n, fp, cause); }
  }
}
// p: metres, on the item at rest; fp: metres a pixel covers there.
fn mat_at(row: u32, p: vec3f, n: vec3f, fp: f32, cause: Cause) -> Matter {
  let r = material_row(row);
  return mat_aged(r, mat_young(r, p, n, fp, cause), p, fp, cause);
}
// Up to four materials at one point, each by its weight: 0 or more, any sum. A row of NO_ROW counts for nothing.
fn mat_mixed(rows: vec4u, weights: vec4f, p: vec3f, n: vec3f, fp: f32, cause: Cause) -> Matter {
  var all = 0.0;
  var m: Matter;
  for (var i = 0u; i < 4u; i++) {
    let w = max(weights[i], 0.0);
    if (rows[i] == NO_ROW || w < 1e-3) { continue; }
    let one = mat_at(rows[i], p, n, fp, cause);
    all += w;
    if (all == w) { m = one; } else { m = matter_over(m, one, w / all); }
  }
  if (all == 0.0) { m = mat_at(rows.x, p, n, fp, cause); }
  return m;
}
${airlessWgsl}${lightWgsl}`;
}

export const matterAt = (r: MaterialRow, p: V3, n: V3, fp: number, c: Cause, families: readonly Family[] = FAMILIES): Matter =>
  aged(r, (families[r.family] ?? families[0]!).twin(r, p, n, fp, c), p, fp, c);

export { NONE };
