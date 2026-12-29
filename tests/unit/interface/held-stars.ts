import { cameraEye } from '../../../src/core/camera';
import { RADIATIVE_SPLAT_3D_FLOATS as N, Word, packHalf2x16AsU32 } from '../../../src/makers/galaxy/types';
import type { rig } from './rig';

/** Sixty made-up stars ahead of the eye, as the star field holds them. */
export function heldStars(r: Pick<ReturnType<typeof rig>, 'session' | 'engine'>): Float32Array[] {
  const eye = cameraEye(r.session.camera), back = r.engine.axes()[2], count = 60, b = new Float32Array(N * count), words = new Uint32Array(b.buffer);
  for (let k = 0; k < count; k++) { const o = k * N; b.set([0, 1, 2].map(i => eye[i]! - back[i]! * (.02 + .004 * k) + Math.sin(k * 7 + i) * .003), o); b[o + Word.log_amp] = Math.log(Math.expm1(1e-6 * (1 + k % 5))); words[o + Word.spec01] = packHalf2x16AsU32(9.6, .1); words[o + Word.seed_id] = 1000 + k; }
  return [b];
}
