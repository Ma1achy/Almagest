import { materialRow } from '../../../core/physics/matter/types';
import { substance } from '../../../core/physics/matter/substances/index';
import type { Ball } from './record';

export const greyBall = (radiusM: number): Ball => ({ radiusM, material: materialRow({ sub: [substance('grey'), 0xffffffff, 0xffffffff, 0xffffffff], rough: 0.4 }) });
