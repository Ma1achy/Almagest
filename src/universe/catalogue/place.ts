import type { Place, Vec3 } from '../interface';

export const PC_PER_MPC = 1e6;
export const placeOf = (x: Vec3): Place => ({ cell: x.map(Math.round) as Vec3, offset: x.map(v => (v - Math.round(v)) * PC_PER_MPC) as Vec3 });
export const mpcOf = (p: Place): Vec3 => p.cell.map((c, i) => c + p.offset[i]! / PC_PER_MPC) as Vec3;
