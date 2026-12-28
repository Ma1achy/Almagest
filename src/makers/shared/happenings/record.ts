import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { Moment } from '../../../universe/time/clock';

export interface Happening {
  readonly id: string;
  readonly kind: string;
  readonly label: string;
  readonly start: Moment;
  readonly peak: Moment;
  readonly end: Moment;
  readonly strength: number;
  readonly unit: string;
  readonly onGround?: Vector3;
  readonly reachM?: number;
  readonly why: string;
  readonly parent?: string;
}
export interface Area { readonly middle: Vector3; readonly radiusM: number }
export interface Span { readonly from: Moment; readonly to: Moment; readonly area?: Area; readonly least?: number }
export interface TooMany { readonly kind: string; readonly about: number; readonly what: string }
export interface Told { readonly happenings: readonly Happening[]; readonly tooMany: readonly TooMany[] }
export interface HappeningLaw { readonly kind: string; readonly everyS: number; between(span: Span): Told }

export const MOST_TOLD = 4096;
export const overlaps = ({ start, end }: Pick<Happening, 'start' | 'end'>, { from, to }: Span): boolean => start < to && (end > from || start >= from);
export const inArea = (radiusM: number, place: Vector3, { middle, radiusM: reachM }: Area): boolean => {
  const x = place[0] - middle[0], y = place[1] - middle[1], z = place[2] - middle[2];
  return Math.sqrt(x * x + y * y + z * z) * radiusM <= reachM;
};
