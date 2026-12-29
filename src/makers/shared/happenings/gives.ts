import type { Answer } from '../../../universe/address/faces';
import type { PlaceKey } from '../../../universe/address/place-key';
import type { Moment } from '../../../universe/time/clock';
import type { Wanted } from './calendar';
import type { Happening, Span, Told } from './record';

export interface MissingLaw {
  readonly kind: string;
  readonly what: string;
}

export interface Happenings {
  readonly address: PlaceKey;
  readonly moment: Moment;
  readonly kinds: readonly string[];
  readonly missing: readonly MissingLaw[];
  between(span: Span, kind?: string): Answer<Told>;
  next(after: Moment, wanted?: Wanted): Answer<Happening>;
  last(before: Moment, wanted?: Wanted): Answer<Happening>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly happenings: Face<Happenings> }
}
