import { withPart } from '../volume/marks';
import hostSrc from '../../shaders/photometric/study/host.wgsl?raw';
import joinSrc from '../../shaders/photometric/study/join.wgsl?raw';
import { studySource } from './index';
import type { StudyKind } from './types';

export const STUDY_HOST_WGSL = `${hostSrc}\n${joinSrc}`;
/** The march with a studied nebula of this kind in it. A scene without one compiles the plain text. */
export const withStudy = (march: string, host: string, kind: StudyKind): string => withPart(march, { id: 'a studied nebula', module: `${host}\n${studySource(kind)}`, at: {
  prims_begin: 'st_on = false;',
  prim_glow: 'if (kind == VT_PRIM_STUDY) { st_glow(s, q, vt_from_centre(sys, ray.o, q), dl, ray, lw); continue; }',
  prim_near: `if (kind == VT_PRIM_STUDY) {
  let away = ol - q.centre;
  let near = away + clamp(-dot(away, dl) / max(dot(dl, dl), 1e-30), t0, t1) * dl;
  if (dot(near, near) <= q.params.z * q.params.z) { return true; }
  continue;
}`,
  neb_light: 'if (st_on) { j += st_light(t1); }',
} });
