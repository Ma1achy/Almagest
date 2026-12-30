import { nextTurn } from '../../../../core/workers/turn';
import { succeeded } from '../../../../core/result';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { GasLevels } from '../../../../makers/cosmos/galaxy/physics/nebular/gives';
import type { Answer } from '../../../../universe/address/faces';
import type { GasGrid } from './contract';

// source: OURS, 216 readings of 1.4 ms each, the largest folds that the field's own clouds leave in a shell
const SIDE = 6, WIDER = 1.8, READ_AT_ONCE = 6;
const LEAST_CM3 = 1e-6;

export async function gasAround(field: GasLevels, atPc: Vec3, radiusPc: number): Promise<Answer<GasGrid>> {
  const halfPc = WIDER * radiusPc, cellPc = 2 * halfPc / SIDE, ln = new Float32Array(SIDE ** 3);
  for (let i = 0; i < ln.length; i++) {
    if (i % READ_AT_ONCE === 0) await nextTurn();
    const place = [i % SIDE, Math.floor(i / SIDE) % SIDE, Math.floor(i / SIDE ** 2)].map((k, a) => atPc[a]! - halfPc + (k + .5) * cellPc) as Vec3;
    const gas = field.gas(place, cellPc);
    if (!gas.ok) return gas;
    ln[i] = Math.log(Math.max(LEAST_CM3, gas.value.atomicCm3 + gas.value.molecularCm3 + gas.value.ionisedCm3));
  }
  return succeeded({ side: SIDE, halfPc, ln });
}
