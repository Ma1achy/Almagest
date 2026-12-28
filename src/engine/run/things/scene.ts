import type { Item } from '../../../makers/shared/records/things';

export interface KindScene<R = any, P = object> {
  name: string;
  items: readonly Item<R, P>[];
  eye: readonly [number, number, number]; to: readonly [number, number, number];
  fovDeg: number;
  pan?: { rightDeg: number; upM: number; upDeg: number };
  like?: readonly string[];
  sun: { heightDeg: number; azimuthDeg: number };
  heavy?: true;
}
export const SITE = 'site';
export const onSite = <R, P = never>(n: number, at: readonly [number, number, number], data: R, pieces?: readonly P[]): Item<R, P> =>
  ({ n, place: { frame: SITE, offset: [...at], turn: [0, 0, 0, 1] }, data, ...pieces && { pieces } });
