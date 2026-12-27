import { cameraEye } from '../../../src/core/camera';
import { RADIATIVE_SPLAT_3D_FLOATS as N, Word, packHalf2x16AsU32 } from '../../../src/makers/galaxy/types';
import type { rig } from './rig';

/** Sixty made-up stars ahead of the eye, as the star field holds them. */
export function heldStars(r: Pick<ReturnType<typeof rig>, 'session' | 'engine'>): Float32Array[] {
  const eye = cameraEye(r.session.camera), back = r.engine.axes()[2], count = 60, b = new Float32Array(N * count), words = new Uint32Array(b.buffer);
  for (let k = 0; k < count; k++) { const o = k * N; b.set([0, 1, 2].map(i => eye[i]! - back[i]! * (.02 + .004 * k) + Math.sin(k * 7 + i) * .003), o); b[o + Word.log_amp] = Math.log(Math.expm1(1e-6 * (1 + k % 5))); words[o + Word.spec01] = packHalf2x16AsU32(9.6, .1); words[o + Word.seed_id] = 1000 + k; }
  return [b];
}
/** Made-up stars all round the system one is in, out to some 15 light years. */
export function starsRound(r: Pick<ReturnType<typeof rig>, 'session' | 'engine'>, count = 160): Float32Array[] {
  const own = r.session.starSystem.star?.at ?? r.session.camera.flyPos ?? [0, 0, 0], k = 15 * 9.4607304725808e15 / r.engine.unitM, b = new Float32Array(N * count), words = new Uint32Array(b.buffer); let s = 7; const u = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) { const o = i * N, far = k * (.02 + u()) ** (1 / 3), z = 2 * u() - 1, a = 2 * Math.PI * u(), q = Math.sqrt(1 - z * z); b.set([own[0]! + far * q * Math.cos(a), own[1]! + far * q * Math.sin(a), own[2]! + far * z], o); b[o + Word.log_amp] = Math.log(Math.expm1(1e-6 * (1 + i % 9))); words[o + Word.spec01] = packHalf2x16AsU32(9.6, .1); words[o + Word.seed_id] = 5000 + i; }
  return [b];
}
