/** Scenes of a kind: what the free tests run and the scene tool draws. They stand on a `site`: a level place, x east, y north, z up, metres. Never part of the page. */
import type { Item } from './kind';

export interface KindScene<R = any, P = any> {
  name: string;
  items: readonly Item<R, P>[];
  /** Eye and what it looks at, m on the site. */
  eye: readonly [number, number, number]; to: readonly [number, number, number];
  fovDeg: number;
  /** What the eye of an old clip did, each second. */
  pan?: { rightDeg: number; upM: number; upDeg: number };
  /** The earlier pictures or films whose view this repeats, by their names in the list of references: the kind is done when the engine's picture holds beside them. */
  like?: readonly string[];
  sun: { heightDeg: number; azimuthDeg: number };
  /** Too much for the free tests: only drawn. */
  heavy?: true;
}
export const SITE = 'site';
/** An item standing on the site. */
export const onSite = <R, P = never>(n: number, at: readonly [number, number, number], data: R, pieces?: readonly P[]): Item<R, P> =>
  ({ n, place: { frame: SITE, offset: [...at], turn: [0, 0, 0, 1] }, data, ...pieces && { pieces } });
