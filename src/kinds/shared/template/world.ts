import { worldKind } from '../../../engine/run/things/kind';
import type { Made } from '../../../makers/shared/records/things';
import type { Ball } from './record';
export type { Ball } from './record';
export { greyBall } from './maker';
import { FAMILIES } from '../../../engine/simulate/matter/families/index';
import { ballMesh, ballSwell } from '../../../engine/simulate/surface/ball';

const FINE = [1, 4, 16] as const;
export const SWELL = FINE.map(ballSwell);
const OFF = [0.146, 0.0091, 0.0006] as const;
const level = (i: 0 | 1 | 2) => ({ error: (b: Ball) => ({ lengthM: OFF[i] * b.radiusM, light: 0.005 }) });

export const template = worldKind({
  id: 'template',
  under: ['body', 'system', 'galaxy'],
  matter: FAMILIES.map(f => f.id),
  reachM: item => item.data.radiusM * SWELL[0]!,
  point: b => ({ halfM: [b.radiusM, b.radiusM, b.radiusM], material: b.material }),
  levels: [
    { ...level(0), corners: 60, bytes: () => 0 },
    { ...level(1), corners: 60 * FINE[1] ** 2, bytes: () => 0 },
    { ...level(2), needs: { job: 'fine' }, bytes: () => 2562 * 12 + 60 * FINE[2] ** 2 * 4 },
  ],
  row: { fixed: { radius: 'f32', mat: 'material' } },
  fixed: (b: Ball) => ({ radius: b.radiusM, mat: b.material }),
  jobs: { fine: { estimateMs: 20, run: (): Made => { const { points, index } = ballMesh(FINE[2]); return { index, words: new Uint32Array(new Float32Array(points.flat()).buffer) }; } } },
});
