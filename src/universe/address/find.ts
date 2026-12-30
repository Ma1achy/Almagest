import type { Vec3 } from '../../core/physics/frames/coordinates';
import type { Answer, AnswerFault, Face, FaceName, Faces, PlaceAsked, Take, UniverseAsked } from './faces';
import type { Body, StarSystem } from '../systems/record';
import type { PlaceParts } from './place-key';

export interface FindMatch {
  readonly moment?: PlaceAsked['moment'];
  readonly address: string;
  readonly atPc: Vec3;
  readonly radiusM: number;
  readonly why: string;
  readonly name?: string;
  readonly size?: 'ground' | 'space';
  readonly stage?: string;
  readonly cover?: number;
}

export interface MissingFact {
  readonly address: string;
  readonly stage: string;
  readonly fault: AnswerFault;
}

export interface BodyCandidate extends PlaceAsked {
  readonly body: Body;
  readonly system: StarSystem;
  readonly atPc: Vec3;
}

export interface FindStar {
  readonly address: string;
  readonly atPc: Vec3;
}

type Reading<F> = F extends Face<infer Value> ? Value : never;

export interface FindRequest extends PlaceAsked, UniverseAsked {
  readonly parts: PlaceParts;
  readonly centrePc: Vec3;
  readonly radiusPc: number;
  readonly budget: number;
  readonly trait: string;
  readonly take: Take;
  at<F extends FaceName>(name: F, place: PlaceAsked): Promise<Answer<Reading<Faces[F]>>>;
  stars(): Promise<Answer<readonly FindStar[]>>;
  systems(inspect: (candidate: BodyCandidate) => Answer<readonly FindMatch[]> | Promise<Answer<readonly FindMatch[]>>): Promise<Answer<FindReading>>;
}

export interface FindReading {
  readonly matches: readonly FindMatch[];
  readonly examined: number;
  readonly truncated: boolean;
  readonly unavailable?: readonly MissingFact[];
}

export interface FinderCard {
  readonly names: readonly string[];
  readonly byTrait?: true;
  readonly radiusPc?: number;
  read(ask: FindRequest): Promise<Answer<FindReading>>;
}


export function bodyMatch({ body, address, atPc }: BodyCandidate, why: string): FindMatch {
  return { address, atPc, radiusM: body.radius, name: body.name || body.id, why };
}
