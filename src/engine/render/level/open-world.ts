import type { Jobs } from '../../run/jobs/queue';
import type { MarkView } from '../../../core/plugs/views';
import type { CameraState } from '../camera/flight/state';
import type { PlaceAsked, Take } from '../../../universe/address/faces';
import type { WebRequest } from '../../../universe/web/gives';
import type { BareRequest } from '../frame/choice';
import type { BodyScene } from '../../simulate/worlds/scene';
import type { FlatScene, FlatSpace } from '../debug-picture/scene';
import type { SystemView } from './system';
import type { Cell, FrameReading, WorldLevel } from './world';

export type ByKind = Map<string, { count: number; colour: number }>;
export type HostLevel = 'web' | 'galaxies' | 'stars' | 'systems' | 'ground' | 'orbits' | 'changes' | 'sea' | { readonly level: string } | `${string}/${string}`;

export interface WorldAsk {
  readonly request: BareRequest;
  readonly camera: CameraState;
  readonly bodies: BodyScene | null;
  readonly systems?: ReadonlyMap<string, SystemView>;
  readonly shot?: { readonly things: boolean; readonly byKind: ByKind };
}
export interface RoomMove { readonly atMs: number; readonly things: number; readonly placed: number; readonly dropped: number; readonly errorPx: number; readonly bytes: number }
export interface RoomOfThings {
  readonly moves: readonly RoomMove[];
  readonly things: number;
  readonly placed: number;
  readonly asked?: number;
  readonly triangles: number;
  readonly forms: number;
  readonly errorPx: number;
  readonly bytes: number;
  readonly dropped: number;
  readonly roomBytes: number;
}
export interface OpenWorld {
  readonly roots: readonly string[];
  readonly spaces?: readonly FlatSpace[];
  readonly late?: readonly string[];
  readonly faults?: readonly string[];
  readonly count?: number;
  readonly leftOut?: number;
  readonly room?: RoomOfThings;
  readonly held?: unknown;
  prime?(place: PlaceAsked): void;
  begin?(request: BareRequest): void;
  news?(request: BareRequest): boolean;
  levels(ask: WorldAsk): Readonly<Record<string, WorldLevel<Cell>>>;
  about?(key: string): object | undefined;
  drawView?(out: FlatScene, view: string, request: BareRequest, reading?: FrameReading, marks?: MarkView): void;
  drawPicture?(out: FlatScene): void;
}
export interface WorldHost extends WebRequest {
  readonly take: Take;
  jobs?(): Pick<Jobs, 'request'> | undefined;
  cause(name: string): number;
  wake(): void;
}
