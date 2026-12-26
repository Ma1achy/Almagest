/** One even surface without pieces. */
import { matterOf } from '../bare';
import type { Family } from '../../../core/matter-types';

export const plain: Family = {
  id: 'plain',
  numbers: [],
  wgsl: /* wgsl */`
fn mat_plain(r: MaterialRow, p: vec3f, n: vec3f, fp: f32, c: Cause) -> Matter { return matter_of(r, n); }
`,
  twin: (r, _p, n) => matterOf(r, n),
};
