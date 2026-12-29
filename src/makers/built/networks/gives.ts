import type { Net, NetKindId, SolvedNet } from './types';
import type { Answer } from '../../../universe/address/faces';

export interface Networks { nets(kind?: NetKindId): Answer<readonly Net[]>; flow(net: string): Answer<SolvedNet> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly networks: Face<Networks> }
}
