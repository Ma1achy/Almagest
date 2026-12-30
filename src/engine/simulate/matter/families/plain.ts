import { matterOf } from '../../../../core/physics/matter/base.twin';
import type { Family } from '../../../../core/physics/matter/types';

export const plain: Family = {
  id: 'plain',
  numbers: ['scratch spacing m', 'scratch width m', 'scratch slope'],
  wgsl: /* wgsl */`
fn mat_plain(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, c: Cause) -> Matter {
  var m = matter_of(r, n);
  if (r.layers > 0u && r.own[0] > 0.0 && c.age > 0.0) {
    let marks = scratchCuts(flat_of(p, n), fp, r.seed, r.own[0], r.own[1], r.own[2], c.age);
    m.n = bend(n, marks.xyz);
    m.rough = lose(m.rough, marks.w);
    if (!heightOnly && scratchBright > 0.0) {
      surfaceOptics.glint = max(surfaceOptics.glint, 0.65 * scratchBright);
      surfaceOptics.glintRough = 0.04;
      surfaceOptics.glintN = m.n;
    }
  }
  return m;
}
`,
  twin: (r, _p, n) => matterOf(r, n),
};
