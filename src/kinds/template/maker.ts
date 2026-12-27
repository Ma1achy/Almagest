import { materialRow } from '../../core/matter/types';
import { substance } from '../../engine/matter/surface/substances';
import type { Ball } from './record';

export const greyBall = (radiusM: number): Ball => ({ radiusM, material: materialRow({ sub: [substance('grey'), 0xffffffff, 0xffffffff, 0xffffffff], rough: 0.4 }) });
