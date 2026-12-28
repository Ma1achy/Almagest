import type { CameraState } from '../../../core/camera/state';
import type { Common } from '../../../universe/common';
import type { Take } from '../../../universe/address/faces';
import type { BareRequest } from '../frame/choice';
import type { BodyScene } from '../../simulate/worlds/scene';
import type { FlatScene, FlatSpace } from '../debug-picture/scene';
import type { Cell, WorldLevel } from './world';

export type ByKind = Map<string, { count: number; colour: number }>;
export type HostLevel = 'web' | 'galaxies' | 'stars' | 'systems' | 'ground';

export interface WorldAsk {
  readonly request: BareRequest;
  readonly camera: CameraState;
  readonly bodies: BodyScene | null;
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
}
export interface WorldHost {
  readonly how: Common;
  readonly take: Take;
  cause(name: string): number;
  wake(): void;
}
