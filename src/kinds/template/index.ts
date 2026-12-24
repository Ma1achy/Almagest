/** A grey ball. Copy this folder to begin a kind: it shows every part one needs, and nothing else (docs/adding-a-kind.md). */
import { kind, type Made } from '../../engine/kind';
import { materialRow, type MaterialRow } from '../../engine/matter/types';
import { FAMILIES } from '../../engine/matter/families/index';
import { substance } from '../../engine/matter/substances';
import { ballMesh, ballSwell } from '../../engine/surface/ball';
import wgsl from './template.wgsl?raw';

/** The record: what the thing is, in plain numbers. */
export interface Ball { radiusM: number; material: MaterialRow }

/** Triangles along an edge of the ball's 20 faces, by level. */
const FINE = [1, 4, 16] as const;
export const SWELL = FINE.map(ballSwell);
/** Farthest that flat faces lie from the round ball, in radii: outside at the corners, inside in the middle of a face. */
const OFF = [0.146, 0.0091, 0.0006] as const;
const level = (i: 0 | 1 | 2) => ({ error: (b: Ball) => ({ lengthM: OFF[i] * b.radiusM, light: 0.005 }) });

export const template = kind({
  id: 'template',
  under: ['body', 'system', 'galaxy'],
  // A ball shows any material. A kind names only the families that its own materials belong to: each one is shader text to compile.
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
  gpu: { wgsl },
});

export const greyBall = (radiusM: number): Ball => ({ radiusM, material: materialRow({ sub: [substance('grey'), 0xffffffff, 0xffffffff, 0xffffffff], rough: 0.4 }) });
