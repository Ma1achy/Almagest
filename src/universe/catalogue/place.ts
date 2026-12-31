import type { Place, Vec3 } from '../interface';

export const PC = 1e6;
export const placeOf = (x: Vec3): Place => ({ cell: x.map(Math.round) as Vec3, offset: x.map(v => (v - Math.round(v)) * PC) as Vec3 });
export const mpcOf = (p: Place): Vec3 => p.cell.map((c, i) => c + p.offset[i]! / PC) as Vec3;
