import { failed, succeeded, type Result } from '../../../core/result';
import type { Metres, Pixels, Seconds } from '../../../core/units';
import type { Vector3 } from '../../../core/math/vec';
import { GROW_S } from '../../run/level/growth';
import type { MemoryLedger } from '../memory/ledger';
import type { AllocationHandle, StoreFault } from '../memory/types';
import {
  INSTANCE_WORDS,
  MAX_INSTANCES_PER_SLICE,
  NO_PARENT_CELL,
  type CrowdArchetypeSpec,
  type CrowdCellSpec,
  type CrowdInstanceSpec,
  type CrowdSceneInput,
  type CrowdSwitches,
  type CrowdViewport,
} from './types';

export interface StreamCellInput {
  readonly key: string;
  readonly owner: string;
  readonly frameIndex: number;
  readonly center: Vector3;
  readonly radiusM: Metres;
  readonly parentKey?: string;
  readonly expectedChildren?: readonly string[];
  readonly keepPoint?: boolean;
  readonly growS?: Seconds;
  readonly coarseLowerM?: Metres;
  readonly minPixelSize?: Pixels;
  readonly remakeMs?: number;
  readonly instances: readonly Omit<CrowdInstanceSpec, 'cellIndex'>[];
}

export interface StreamStepResult {
  readonly uploadedInstances: number;
  readonly uploadedBytes: number;
  readonly newlyReadyCells: readonly string[];
  readonly replacedParents: readonly string[];
  readonly pendingInstances: number;
  readonly pendingCells: number;
}

interface ResidentCell {
  readonly key: string;
  readonly owner: string;
  readonly frameIndex: number;
  readonly center: Vector3;
  readonly radiusM: Metres;
  readonly parentKey?: string;
  readonly expectedChildren: readonly string[];
  readonly keepPoint: boolean;
  readonly growS: Seconds;
  readonly coarseLowerM: Metres;
  readonly minPixelSize: Pixels;
  readonly instances: readonly Omit<CrowdInstanceSpec, 'cellIndex'>[];
  uploadedInstances: number;
  ready: boolean;
  replaced: boolean;
  bornS: Seconds;
  readonly bytes: number;
}

const INSTANCE_BYTES = INSTANCE_WORDS * 4;

export class CrowdStream {
  private readonly archetypes: CrowdArchetypeSpec[] = [];
  private readonly archetypeIndex = new Map<string, number>();
  private readonly cells = new Map<string, ResidentCell>();
  private readonly pendingQueue: string[] = [];
  private readonly unsubscribeEvict: () => void;

  constructor(readonly ledger: MemoryLedger) {
    this.unsubscribeEvict = ledger.subscribeEvict(handle => this.handleEviction(handle));
  }

  detach(): void {
    this.unsubscribeEvict();
  }

  registerArchetype(spec: CrowdArchetypeSpec, owner: string, frame: number): Result<number, StoreFault> {
    const existing = this.archetypeIndex.get(spec.key);
    if (existing !== undefined) {
      for (const lod of spec.lods) {
        const touched = this.ledger.touch('mesh', lod.key, frame);
        if (!touched.ok) {
          const claimed = this.claimLodMesh(lod, owner, frame, spec.lods.indexOf(lod) === spec.lods.length - 1);
          if (!claimed.ok) return claimed;
        }
      }
      return succeeded(existing);
    }

    for (let i = 0; i < spec.lods.length; i++) {
      const lod = spec.lods[i]!;
      const claimed = this.claimLodMesh(lod, owner, frame, i === spec.lods.length - 1);
      if (!claimed.ok) return claimed;
      if (lod.resident) {
        const marked = this.ledger.markReady('mesh', lod.key, true);
        if (!marked.ok) return marked;
      }
    }
    const index = this.archetypes.length;
    this.archetypes.push(spec);
    this.archetypeIndex.set(spec.key, index);
    return succeeded(index);
  }

  markMeshReady(lodKey: string, ready = true): Result<AllocationHandle, StoreFault> {
    return this.ledger.markReady('mesh', lodKey, ready);
  }

  admitCell(spec: StreamCellInput, frame: number): Result<AllocationHandle, StoreFault> {
    const existing = this.cells.get(spec.key);
    if (existing) {
      const touched = this.ledger.touch('instance', spec.key, frame);
      if (touched.ok) return touched;
    }
    const bytes = Math.max(INSTANCE_BYTES, spec.instances.length * INSTANCE_BYTES);
    const claimed = this.ledger.claim({
      kind: 'instance',
      key: spec.key,
      owner: spec.owner,
      bytes,
      parentKey: spec.parentKey,
      parentKind: spec.parentKey ? 'instance' : undefined,
      pinned: true,
      coarse: !spec.parentKey,
      remakeMs: spec.remakeMs ?? 2,
      frame,
    });
    if (!claimed.ok) return claimed;

    const cell: ResidentCell = {
      key: spec.key,
      owner: spec.owner,
      frameIndex: spec.frameIndex,
      center: spec.center,
      radiusM: spec.radiusM,
      parentKey: spec.parentKey,
      expectedChildren: spec.expectedChildren ?? [],
      keepPoint: spec.keepPoint ?? false,
      growS: spec.growS ?? GROW_S,
      coarseLowerM: spec.coarseLowerM ?? 0,
      minPixelSize: spec.minPixelSize ?? 0,
      instances: spec.instances,
      uploadedInstances: 0,
      ready: false,
      replaced: false,
      bornS: 0,
      bytes,
    };
    this.cells.set(spec.key, cell);
    if (!this.pendingQueue.includes(spec.key)) {
      if (!spec.parentKey) this.pendingQueue.unshift(spec.key);
      else this.pendingQueue.push(spec.key);
    }
    return claimed;
  }

  stepStream(
    frame: number,
    nowS: Seconds,
    maxInstancesPerSlice = MAX_INSTANCES_PER_SLICE,
    maxBytesPerSlice = this.ledger.budget.maxUploadBytesPerFrame,
  ): StreamStepResult {
    const capInstances = Math.max(1, Math.min(maxInstancesPerSlice, Math.floor(maxBytesPerSlice / INSTANCE_BYTES)));
    let uploadedInstances = 0;
    const newlyReadyCells: string[] = [];

    while (this.pendingQueue.length > 0 && uploadedInstances < capInstances) {
      const key = this.pendingQueue[0]!;
      const cell = this.cells.get(key);
      if (!cell || !this.ledger.has('instance', key)) {
        this.pendingQueue.shift();
        continue;
      }
      const left = cell.instances.length - cell.uploadedInstances;
      const take = Math.min(left, capInstances - uploadedInstances);
      cell.uploadedInstances += take;
      uploadedInstances += take;
      if (cell.uploadedInstances >= cell.instances.length) {
        this.pendingQueue.shift();
        cell.ready = true;
        cell.bornS = cell.parentKey !== undefined ? nowS : 0;
        const marked = this.ledger.markReady('instance', key, true);
        if (marked.ok) newlyReadyCells.push(key);
      }
    }

    const replacedParents: string[] = [];
    for (const cell of this.cells.values()) {
      if (cell.expectedChildren.length === 0) {
        cell.replaced = false;
        continue;
      }
      let allEmerged = true;
      for (const childKey of cell.expectedChildren) {
        const child = this.cells.get(childKey);
        if (!child || !child.ready || !this.ledger.isReady('instance', childKey)) {
          allEmerged = false;
          break;
        }
        const elapsed = nowS - child.bornS;
        if (child.bornS > 0 && elapsed < child.growS) {
          allEmerged = false;
          break;
        }
      }
      const wasReplaced = cell.replaced;
      cell.replaced = allEmerged;
      if (allEmerged && !wasReplaced) {
        replacedParents.push(cell.key);
        const unpinned = this.ledger.pin('instance', cell.key, false, frame);
        if (!unpinned.ok) continue;
      } else if (!allEmerged && wasReplaced) {
        const pinned = this.ledger.pin('instance', cell.key, true, frame);
        if (!pinned.ok) continue;
      }
    }

    let pendingInstances = 0;
    for (const key of this.pendingQueue) {
      const cell = this.cells.get(key);
      if (cell) pendingInstances += Math.max(0, cell.instances.length - cell.uploadedInstances);
    }
    const uploadedBytes = uploadedInstances * INSTANCE_BYTES;
    this.ledger.noteUploads(uploadedBytes, pendingInstances * INSTANCE_BYTES, this.pendingQueue.length, frame);

    return {
      uploadedInstances,
      uploadedBytes,
      newlyReadyCells,
      replacedParents,
      pendingInstances,
      pendingCells: this.pendingQueue.length,
    };
  }

  handleEviction(handle: AllocationHandle): void {
    if (handle.kind !== 'instance') return;
    const evicted = this.cells.get(handle.key);
    if (!evicted) return;
    this.cells.delete(handle.key);
    const pendingIdx = this.pendingQueue.indexOf(handle.key);
    if (pendingIdx >= 0) this.pendingQueue.splice(pendingIdx, 1);
    if (evicted.parentKey) {
      const parent = this.cells.get(evicted.parentKey);
      if (parent) {
        parent.replaced = false;
        const pinned = this.ledger.pin('instance', parent.key, true, handle.lastUsedFrame);
        if (!pinned.ok) return;
      }
    }
  }

  buildSceneInput(
    viewport: CrowdViewport,
    switches: CrowdSwitches,
  ): Result<CrowdSceneInput, { readonly kind: 'empty-stream'; readonly says: string }> {
    const orderedKeys = [...this.cells.keys()].filter(key => this.ledger.has('instance', key));
    if (orderedKeys.length === 0) {
      return failed({ kind: 'empty-stream', says: 'Admit at least one cell before assembling a crowd scene.' });
    }
    const indexByKey = new Map<string, number>();
    orderedKeys.forEach((key, index) => indexByKey.set(key, index));

    const archetypes: CrowdArchetypeSpec[] = this.archetypes.map(arch => ({
      ...arch,
      lods: arch.lods.map(lod => ({
        ...lod,
        resident: this.ledger.isReady('mesh', lod.key),
      })),
    }));

    const cells: CrowdCellSpec[] = [];
    const instances: CrowdInstanceSpec[] = [];
    for (let c = 0; c < orderedKeys.length; c++) {
      const cell = this.cells.get(orderedKeys[c]!)!;
      const parentIdx = cell.parentKey !== undefined ? (indexByKey.get(cell.parentKey) ?? NO_PARENT_CELL) : NO_PARENT_CELL;
      cells.push({
        key: cell.key,
        owner: cell.owner,
        frameIndex: cell.frameIndex,
        center: cell.center,
        radiusM: cell.radiusM,
        parentIndex: parentIdx,
        ready: cell.ready,
        replaced: cell.replaced,
        keepPoint: cell.keepPoint,
        bornS: cell.bornS,
        growS: cell.growS,
        coarseLowerM: cell.coarseLowerM,
        minPixelSize: cell.minPixelSize,
      });
      for (let i = 0; i < cell.instances.length; i++) {
        instances.push({ ...cell.instances[i]!, cellIndex: c });
      }
    }

    return succeeded({
      width: viewport.width,
      height: viewport.height,
      nearM: viewport.nearM,
      targetErrorPx: viewport.targetErrorPx,
      minSizePx: viewport.minSizePx,
      logDepthSpan: viewport.logDepthSpan,
      switches,
      archetypes,
      cells,
      instances,
    });
  }

  private claimLodMesh(
    lod: CrowdArchetypeSpec['lods'][number],
    owner: string,
    frame: number,
    coarse: boolean,
  ): Result<AllocationHandle, StoreFault> {
    const vertexBytes = Math.max(32, lod.vertexBytes ?? Math.max(1, Math.ceil(lod.indexCount / 3)) * 32);
    const indexBytes = Math.max(12, lod.indexBytes ?? Math.max(3, lod.indexCount) * 4);
    return this.ledger.claim({
      kind: 'mesh',
      key: lod.key,
      owner,
      bytes: vertexBytes,
      secondaryBytes: indexBytes,
      coarse,
      remakeMs: 4,
      frame,
    });
  }
}
