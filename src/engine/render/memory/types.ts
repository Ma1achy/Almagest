import type { Milliseconds } from '../../../core/units';

export type ResourceKind = 'mesh' | 'instance' | 'brick' | 'page' | 'texture';

export const RESOURCE_KINDS: readonly ResourceKind[] = ['mesh', 'instance', 'brick', 'page', 'texture'];

export interface StoreBudget {
  readonly totalBytes: number;
  readonly coarseReserveShare: number;
  readonly maxUploadBytesPerFrame: number;
  readonly evictionHalfLifeFrames: number;
  readonly stalePinFrames: number;
  readonly leakWindowFrames: number;
  readonly meshVertexBytes: number;
  readonly meshIndexBytes: number;
  readonly instanceBytes: number;
  readonly brickSlots: number;
  readonly brickSlotBytes: number;
  readonly pageSlots: number;
  readonly pageSlotBytes: number;
  readonly textureSlots: number;
  readonly textureSlotBytes: number;
}

export type StoreFault =
  | {
    readonly kind: 'budget-exceeded';
    readonly resourceKind: ResourceKind;
    readonly key: string;
    readonly requestedBytes: number;
    readonly availableBytes: number;
    readonly totalBytes: number;
  }
  | { readonly kind: 'invalid-request'; readonly says: string }
  | { readonly kind: 'device-limit'; readonly bytes: number; readonly limitBytes: number }
  | { readonly kind: 'device-fault'; readonly label: string; readonly cause: unknown }
  | { readonly kind: 'not-found'; readonly resourceKind: ResourceKind; readonly key: string };

export interface AllocationSpec {
  readonly kind: ResourceKind;
  readonly key: string;
  readonly owner: string;
  readonly bytes: number;
  readonly units?: number;
  readonly secondaryBytes?: number;
  readonly secondaryUnits?: number;
  readonly parentKey?: string;
  readonly parentKind?: ResourceKind;
  readonly pinned?: boolean;
  readonly coarse?: boolean;
  readonly remakeMs?: Milliseconds;
  readonly frame: number;
}

export interface AllocationHandle {
  readonly id: number;
  readonly kind: ResourceKind;
  readonly key: string;
  readonly owner: string;
  readonly bytes: number;
  readonly offset: number;
  readonly units: number;
  readonly secondaryOffset: number;
  readonly secondaryUnits: number;
  readonly refCount: number;
  readonly pinned: boolean;
  readonly coarse: boolean;
  readonly ready: boolean;
  readonly parentKey?: string;
  readonly parentKind?: ResourceKind;
  readonly createdFrame: number;
  readonly lastUsedFrame: number;
  readonly pinnedSinceFrame: number | null;
  readonly generation: number;
}

export interface KindAccounting {
  readonly kind: ResourceKind;
  readonly bytes: number;
  readonly capacityBytes: number;
  readonly entries: number;
  readonly pinnedEntries: number;
  readonly pinnedBytes: number;
  readonly usedUnits: number;
  readonly capacityUnits: number;
  readonly evictions: number;
  readonly dedupHits: number;
}

export interface OwnerHolding {
  readonly owner: string;
  readonly bytes: number;
  readonly entries: number;
  readonly pinnedBytes: number;
  readonly pinnedEntries: number;
  readonly byKind: Readonly<Record<ResourceKind, number>>;
  readonly oldestUnusedFrames: number;
  readonly growthFrames: number;
}

export type LeakReason = 'stale-pin' | 'unreleased-growth' | 'orphan-ref';

export interface LeakCandidate {
  readonly reason: LeakReason;
  readonly owner: string;
  readonly kind?: ResourceKind;
  readonly key?: string;
  readonly bytes: number;
  readonly ageFrames: number;
}

export interface MemorySnapshot {
  readonly frame: number;
  readonly totalBytes: number;
  readonly budgetBytes: number;
  readonly peakBytes: number;
  readonly utilisationShare: number;
  readonly coarseBytes: number;
  readonly pinnedBytes: number;
  readonly entries: number;
  readonly evictions: number;
  readonly reclaimedBytes: number;
  readonly dedupHits: number;
  readonly uploadedBytesThisFrame: number;
  readonly pendingUploadBytes: number;
  readonly pendingUploadItems: number;
  readonly byKind: readonly KindAccounting[];
  readonly owners: readonly OwnerHolding[];
  readonly stuck: readonly LeakCandidate[];
}
