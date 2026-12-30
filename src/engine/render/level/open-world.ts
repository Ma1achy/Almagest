import type { CameraState } from '../camera/flight/state';
import type { Take } from '../../../universe/address/faces';
import type { WebRequest } from '../../../universe/web/gives';
import type { BareRequest } from '../frame/choice';
import type { BodyScene } from '../../simulate/worlds/scene';
import type { FlatScene, FlatSpace } from '../debug-picture/scene';
import type { SystemView } from './system';
import type { Cell, WorldLevel } from './world';

export type ByKind = Map<string, { count: number; colour: number }>;
export type HostLevel = 'web' | 'galaxies' | 'stars' | 'systems' | 'ground' | 'orbits' | 'changes' | 'sea' | { readonly level: string } | `${string}/${string}`;

export interface WorldAsk {
  readonly request: BareRequest;
  readonly camera: CameraState;
  readonly bodies: BodyScene | null;
  readonly systems?: ReadonlyMap<string, SystemView>;
  readonly shot?: { readonly things: boolean; readonly byKind: ByKind };
}
export interface OpenWorld {
  readonly roots: readonly string[];
  readonly spaces?: readonly FlatSpace[];
  readonly late?: readonly string[];
  readonly faults?: readonly string[];
  readonly count?: number;
  readonly held?: unknown;
  begin?(request: BareRequest): void;
  news?(request: BareRequest): boolean;
  levels(ask: WorldAsk): Readonly<Record<string, WorldLevel<Cell>>>;
  about?(key: string): object | undefined;
  drawView?(out: FlatScene, view: string, request: BareRequest): void;
  // What this world adds to the lit picture itself, after the levels have said what is in view.
  drawPicture?(out: FlatScene): void;
}
export interface WorldHost extends WebRequest {
  readonly take: Take;
  cause(name: string): number;
  wake(): void;
}
