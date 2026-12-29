import { MYR_PER_KPC_PER_KMS } from '../../../../../core/physics/dynamics/units';
import { PC_PER_KPC } from '../../../../../core/physics/frames/coordinates';
import { mix, nebulaClass, PN_MAX_PC, PN_MIN_PC } from './shape';

// source: estimate for a freely expanding planetary nebula shell, 20 km/s (Weinberger 1989, A&AS 78, 301).
const SPEED_PC_MYR = 20 * PC_PER_KPC / MYR_PER_KPC_PER_KMS;
const SPAN_PC = PN_MAX_PC - PN_MIN_PC;
// source: population.ts maximum number of simultaneously visible shells.
export const PN_SLOTS = 200000;

export function shellAt(slot: number, timeMyr: number) {
  const first = mix(slot), start = nebulaClass(first);
  const distancePc = start.radiusPc - PN_MIN_PC + timeMyr * SPEED_PC_MYR;
  const generation = Math.floor(distancePc / SPAN_PC);
  const id = generation === 0 ? first : mix(slot + generation * PN_SLOTS);
  const radiusPc = timeMyr === 0 ? start.radiusPc : PN_MIN_PC + (distancePc - generation * SPAN_PC);
  return { id, radiusPc, kind: generation === 0 ? start.kind : nebulaClass(id).kind };
}
