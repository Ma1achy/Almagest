import type { HostState } from '../../../engine/render/frame/hosts';
import type { PixelLight } from '../../../engine/render/picture/pixel-light.gpu';
import type { Refusal } from '../../../engine/run/jobs/refusals';

export interface Tile { readonly face: number; readonly level: number; readonly i: number; readonly j: number }
export interface Work { readonly maker: string; readonly state: string; readonly waitedMs: number; readonly askedPx: number }
export interface Setback { readonly what: string; readonly why: string; readonly tries: number; readonly againMs: number }

export interface Followed {
  readonly address: string;
  readonly level: string;
  readonly place?: string;
  readonly body?: string;
  readonly depthM?: number;
  readonly chosen?: { readonly distanceM: number; readonly radiusPx: number; readonly errorPx: number };
  readonly made: 'ready' | 'missing' | 'not known';
  readonly rows?: number;
  readonly late: readonly string[];
  readonly silent?: string;
  readonly work: readonly Work[];
  readonly setbacks: readonly Setback[];
}

export interface HeldReply { readonly parts: readonly { readonly work: readonly Work[]; readonly setbacks: readonly Setback[] }[]; readonly unopened?: string }

export interface FollowReply {
  readonly parts: readonly Followed[];
  readonly without: readonly string[];
  readonly over: number;
  readonly leftOut: number;
  readonly late: number;
  readonly lateSays?: string;
  readonly unopened?: { readonly address: string; readonly says: string };
}

export interface PageState {
  readonly lit: boolean;
  readonly hosts: Readonly<Record<string, HostState>>;
  readonly refusals: readonly Refusal[];
  readonly faults: readonly string[];
  readonly light?: PixelLight;
  readonly met?: { readonly thing?: string; readonly share: number };
  readonly crossing?: readonly Crossing[];
  readonly settled: boolean;
  readonly screenRgb8?: readonly number[];
}

export interface Crossing { readonly key: string; readonly program: string; readonly frame?: string; readonly distanceM: number; readonly radiusM: number; readonly levels: readonly number[]; readonly resident?: boolean }

export const STEPS = ['asked', 'chosen', 'made', 'uploaded', 'drawn', 'met by the light', 'lit', 'resolved', 'shown'] as const;
export type StepName = typeof STEPS[number];
export interface Step { readonly step: StepName; readonly is: 'holds' | 'fails' | 'waits' | 'not known'; readonly says: string; readonly next?: string }
