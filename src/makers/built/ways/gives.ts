import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { FoundWay } from './routes/search';
import type { Answer } from '../../../universe/address/faces';

export interface WayBetween { readonly from: Vec3; readonly to: Vec3; readonly mover: string }
export interface Ways { between(asked: WayBetween): Promise<Answer<FoundWay>> }

declare module '../../../universe/address/faces' {
  interface Faces { readonly ways: Face<Ways> }
}
