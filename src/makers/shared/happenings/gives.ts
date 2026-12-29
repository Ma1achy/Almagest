import type { Span, Told } from './record';
import type { Answer } from '../../../universe/address/faces';

export interface Happenings { between(span: Span, kind?: string): Answer<Told> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly happenings: Face<Happenings> }
}
