import { birthParameter, type Birth, type Cells } from '../../../../makers/cosmos/discs/planet-forming-disc';

export const PACKETS = { whole: 3e6, first: 8e5 } as const;
export interface Kept { radii: number; from: number; rows: number }
const U = (lat: number) => { const y = Math.abs(lat) / (Math.PI / 2), p = .42 / .58, q = y / .58, a = Math.cbrt(q / 2 + Math.sqrt(q * q / 4 + p * p * p / 27)); return Math.sign(lat) * (a - p / (3 * a)); };
export function keptOf(b: Birth, c: Cells): Kept {
  const [nr, nt] = c.shape, dl = Math.log(b.rmax / b.r0) / nr, far = 5 * birthParameter(b, 'rd');
  if (b.second || birthParameter(b, 'env') + birthParameter(b, 'cloud') > 0 || b.streams.length || birthParameter(b, 'rbreak') > 0 || birthParameter(b, 'warp') !== 0) return { radii: nr, from: 0, rows: nt };
  const flat = (R: number) => Math.atan(6.6 * birthParameter(b, 'h100') / 100 * (R / 100) ** birthParameter(b, 'flare')), u = U(Math.max(flat(far), flat(birthParameter(b, 'rin')))), from = Math.max(0, Math.floor((1 - u) / 2 * nt - .5) - 2);
  return { radii: Math.min(nr, Math.ceil(Math.log(far / b.r0) / dl) + 2), from, rows: nt - 2 * from };
}
