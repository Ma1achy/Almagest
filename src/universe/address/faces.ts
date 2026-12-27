import type { Result } from '../../core/result';

export interface Faces {}
export type FaceName = keyof Faces;
export type FaceFault =
  | { readonly kind: 'not-in-yet'; readonly face: string; readonly asker: string }
  | { readonly kind: 'off'; readonly face: string; readonly giver: string }
  | { readonly kind: 'circle'; readonly path: readonly string[] }
  | { readonly kind: 'not-loaded'; readonly face: string; readonly why: string };
export type Take = <F extends FaceName>(face: F) => Promise<Result<Faces[F], FaceFault>>;
