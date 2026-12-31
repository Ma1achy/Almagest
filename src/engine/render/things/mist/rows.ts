import type { Vector3 } from '../../../../core/math/vec';
import { scale, sub } from '../../../../core/math/vec';
import type { Mist } from '../../../../makers/shared/records/air/mist';

export type StandingMist = Extract<Mist, { is: 'even' | 'low' }>;
export interface PlacedMist { readonly axes: readonly [Readonly<Vector3>, Readonly<Vector3>, Readonly<Vector3>]; readonly size: number; readonly bodies: readonly StandingMist[] }

export const MIST_FLOATS = 24;
export const standing = (mists: readonly Mist[]): readonly StandingMist[] => mists.filter((m): m is StandingMist => m.is === 'even' || m.is === 'low');

export interface MistItem { readonly at: Readonly<Vector3>; readonly mist: PlacedMist }
export function mistRows(items: readonly MistItem[], eye: Readonly<Vector3>, metres: number): Float32Array<ArrayBuffer> {
  const rows = items.flatMap(({ at, mist: { axes: [x, y, z], size, bodies } }) => bodies.map(m => {
    const own = m.at.map(v => v * size), fromEyeM = scale(sub([...at], [...eye]), metres);
    const middle = fromEyeM.map((v, i) => v + own[0]! * x[i]! + own[1]! * y[i]! + own[2]! * z[i]!);
    const [across, along, high] = m.half.map(v => v * size);
    return [...middle, m.loss, ...x, across!, ...y, along!, ...z, high!, m.is === 'even' ? m.g : 0, m.is === 'low' ? m.falls * size : 0, Number(m.is === 'low'), 0, m.under?.open ?? 1, (m.under?.highM ?? 0) * size, 0, 0];
  }));
  return Float32Array.from(rows.flat());
}

