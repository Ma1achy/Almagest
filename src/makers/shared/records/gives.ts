import type { DesignRecord, Place, RecordKind } from './form';
import type { Answer } from '../../../universe/address/faces';

export interface Records {
  design(id: string): Answer<DesignRecord>;
  family(name: string): readonly DesignRecord[];
  draw(kind: RecordKind, place: Place, seed: number): Answer<DesignRecord>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly records: Face<Records> }
}
