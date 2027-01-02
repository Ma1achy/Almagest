import type { BeltMember, BeltSummary, RingPiece, RingPiecesSummary } from './population';
import type { CometActivity, CometState } from './comet';
import type { Answer } from '../../../universe/address/faces';
import type { Vector3 } from '../../../core/math/vec';
import type { Near, Search } from './search/near';
import type { Moving } from './moving';

export interface SmallBodies {
  readonly belts: readonly BeltSummary[];
  readonly rings: readonly (RingPiecesSummary & { readonly body: string })[];
  readonly comets: readonly string[];
  member(belt: string, index: number): Answer<BeltMember & Moving>;
  piece(body: string, index: number): Answer<RingPiece & Moving>;
  nearBelt(belt: string, eyeM: Vector3, most?: number | Search): Answer<Near<BeltMember>>;
  nearRing(body: string, eyeM: Vector3, most?: number | Search): Answer<Near<RingPiece>>;
  comet(id: string): Answer<CometState>;
  cometAt(id: string): Answer<Moving>;
  activity(id: string): Answer<CometActivity>;
}

declare module '../../../universe/address/faces' {
  interface Faces { readonly 'small-bodies': Face<SmallBodies> }
}
