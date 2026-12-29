import type { DesignRecord } from './form';
import type { Answer } from '../../../universe/address/faces';

export interface Records { design(id: string): Answer<DesignRecord>; family(name: string): readonly DesignRecord[] }

declare module '../../../universe/address/faces' {
  interface Faces { readonly records: Face<Records> }
}
