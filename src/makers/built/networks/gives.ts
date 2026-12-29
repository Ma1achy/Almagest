import type { Net, NetKindId, SolvedNet } from './types';
import type { Answer } from '../../../universe/address/faces';
import type { WorldInfrastructure } from './grow/world';

export interface Networks {
  nets(kind?: NetKindId): Answer<readonly Net[]>;
  flow(net: string): Answer<SolvedNet>;
  infrastructure?(part: 'ground' | 'orbit'): Answer<WorldInfrastructure>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly networks: Face<Networks> }
}
