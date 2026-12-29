import type { BeltMember, BeltSummary } from './population';
import type { CometState } from './comet';
import type { Answer } from '../../../universe/address/faces';

export interface SmallBodies { readonly belts: readonly BeltSummary[]; member(belt: string, index: number): Answer<BeltMember>; comet(id: string): Answer<CometState> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly 'small-bodies': Face<SmallBodies> }
}
