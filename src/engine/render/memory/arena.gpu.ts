import { attempt, failed, succeeded, type Result } from '../../../core/result';
import { GpuMemoryTracker } from '../gpu/memory/tracker.gpu';
import { freeRetired } from '../gpu/memory/retired.gpu';
import { heard } from '../../../core/workers/spawn';
import { atlasBacking, bufferBacking } from './backing.gpu';
import { wholeBytes } from './grown.gpu';
import { chunkBytes, CopyBudget } from './room';
import { defaultStoreBudget, MemoryLedger } from './ledger';
import type {
  AllocationHandle,
  AllocationSpec,
  MemorySnapshot,
  ResourceKind,
  StoreBudget,
  StoreFault,
} from './types';

export interface UploadSlice {
  readonly kind: ResourceKind;
  readonly key: string;
  readonly priority: number;
  readonly primaryData: ArrayBufferView<ArrayBuffer>;
  readonly secondaryData?: ArrayBufferView<ArrayBuffer>;
  readonly textureExtent?: readonly [number, number, number];
  readonly bytesPerRow?: number;
  readonly rowsPerImage?: number;
}

export interface FlushResult {
  readonly uploadedBytes: number;
  readonly uploadedItems: number;
  readonly remainingBytes: number;
  readonly remainingItems: number;
}

interface PendingUpload {
  readonly slice: UploadSlice;
  readonly handle: AllocationHandle;
  primaryOffsetBytes: number;
  secondaryOffsetBytes: number;
  readonly totalBytes: number;
}

type StoreKind = ResourceKind | 'index';
const storesInOrder = ['mesh', 'index', 'instance', 'brick', 'page', 'texture'] satisfies StoreKind[];

function openBackings(device: GPUDevice, budget: StoreBudget, side: number, cols: number, layers: number) {
  return {
    mesh: bufferBacking(device, 'Chip mesh vertices', budget.meshVertexBytes, GPUBufferUsage.VERTEX),
    index: bufferBacking(device, 'Chip mesh indices', budget.meshIndexBytes, GPUBufferUsage.INDEX),
    instance: bufferBacking(device, 'Chip instances', budget.instanceBytes),
    brick: bufferBacking(device, 'Chip bricks', budget.brickSlots * budget.brickSlotBytes),
    page: bufferBacking(device, 'Chip pages', budget.pageSlots * budget.pageSlotBytes),
    texture: atlasBacking(device, side, cols, layers),
  };
}

export class ChipStore {
  private lastFrame?: number;
  private copies = new CopyBudget();
  private lost?: GPUDeviceLostInfo;
  private readonly queue: PendingUpload[] = [];
  private readonly unsubscribeEvict: () => void;
  private destroyed = false;

  private constructor(
    private readonly device: GPUDevice,
    readonly ledger: MemoryLedger,
    private readonly stores: ReturnType<typeof openBackings>,
    private readonly textureTileSide: number,
    private readonly textureCols: number,
    private readonly textureTilesPerLayer: number,
  ) {
    if ('lost' in device) {
      const ref = new WeakRef(this);
      heard(device.lost.then(info => {
        const store = ref.deref();
        if (store) { store.lost = info; store.destroy(); }
      }), 'Could not release chip stores after losing the device');
    }
    this.unsubscribeEvict = ledger.subscribeEvict(handle => this.prunePending(handle));
  }

  static open(device: GPUDevice, budget?: StoreBudget, onEvict?: (handle: AllocationHandle) => void): Result<ChipStore, StoreFault> {
    const limit = Math.min(device.limits.maxBufferSize, device.limits.maxStorageBufferBindingSize);
    const chosen = budget ?? defaultStoreBudget(limit);
    const largestBuf = Math.max(
      chosen.meshVertexBytes,
      chosen.meshIndexBytes,
      chosen.instanceBytes,
      chosen.brickSlots * chosen.brickSlotBytes,
      chosen.pageSlots * chosen.pageSlotBytes,
    );
    if (wholeBytes(largestBuf) > limit) {
      return failed({ kind: 'device-limit', bytes: wholeBytes(largestBuf), limitBytes: limit });
    }
    const maxLayers = Math.max(1, device.limits.maxTextureArrayLayers ?? 256);
    const maxDim = Math.max(64, Math.min(device.limits.maxTextureDimension2D ?? 2048, 2048));
    const texSide = Math.max(1, Math.floor(Math.sqrt(chosen.textureSlotBytes / 4)));
    const cols = chosen.textureSlots <= maxLayers ? 1 : Math.max(1, Math.floor(maxDim / texSide));
    const tilesPerLayer = cols * cols;
    const layers = Math.max(1, Math.min(maxLayers, Math.ceil(chosen.textureSlots / tilesPerLayer)));
    const effectiveSlots = Math.min(chosen.textureSlots, layers * tilesPerLayer);
    const effectiveBudget = effectiveSlots === chosen.textureSlots ? chosen : { ...chosen, textureSlots: effectiveSlots };
    const created = attempt(() => openBackings(device, effectiveBudget, texSide, cols, layers),
      (cause): StoreFault => ({ kind: 'device-fault', label: 'ChipStore.open', cause }));
    if (!created.ok) return created;
    const ledger = new MemoryLedger(effectiveBudget, onEvict);
    return succeeded(new ChipStore(device, ledger, created.value, texSide, cols, tilesPerLayer));
  }

  get meshVertices(): GPUBuffer { return this.stores.mesh.resource; }
  get meshIndices(): GPUBuffer { return this.stores.index.resource; }
  get instances(): GPUBuffer { return this.stores.instance.resource; }
  get bricks(): GPUBuffer { return this.stores.brick.resource; }
  get pages(): GPUBuffer { return this.stores.page.resource; }
  get textures(): GPUTexture { return this.stores.texture.resource; }

  textureSlotOrigin(slot: number): readonly [number, number, number] {
    const layer = Math.floor(slot / this.textureTilesPerLayer);
    const inLayer = slot - layer * this.textureTilesPerLayer;
    const col = inLayer % this.textureCols;
    const row = Math.floor(inLayer / this.textureCols);
    return [col * this.textureTileSide, row * this.textureTileSide, layer];
  }

  get allocatedGpuBytes(): number {
    return Object.values(this.stores).reduce((total, store) => total + store.bytes, 0);
  }

  due(nowS: number): boolean { return Object.values(this.stores).some(store => store.due(nowS)); }
  get changing(): boolean { return Object.values(this.stores).some(store => store.changing); }

  allocations() {
    const memory = GpuMemoryTracker.of(this.device);
    const stores = storesInOrder.map(kind => {
      const store = this.stores[kind];
      return { kind, endBytes: this.ledger.end(kind) * this.stride(kind), allocatedBytes: store.bytes, changing: store.changing };
    });
    return {
      allocatedGpuBytes: this.allocatedGpuBytes, stores,
      device: memory && { ...memory.snapshot(), active: memory.active, byLabel: memory.byLabel() },
    };
  }

  private stride(kind: StoreKind): number {
    switch (kind) {
      case 'brick': return this.ledger.budget.brickSlotBytes;
      case 'page': return this.ledger.budget.pageSlotBytes;
      case 'texture': return this.textureTileSide ** 2 * 4;
      case 'mesh': case 'index': case 'instance': return 1;
    }
  }

  private writtenEndBytes(kind: StoreKind): number {
    const stride = this.stride(kind);
    let end = this.ledger.readyEnd(kind) * stride;
    for (const { handle, primaryOffsetBytes, secondaryOffsetBytes } of this.queue) {
      if (!primaryOffsetBytes || this.ledger.get(handle.kind, handle.key)?.generation !== handle.generation) continue;
      if (kind === handle.kind) end = Math.max(end, handle.offset * stride + primaryOffsetBytes);
      if (kind === 'index' && secondaryOffsetBytes) end = Math.max(end, handle.secondaryOffset + secondaryOffsetBytes);
    }
    return end;
  }

  private fits(handle: AllocationHandle): boolean {
    return this.stores[handle.kind].fits((handle.offset + handle.units) * this.stride(handle.kind))
      && this.stores.index.fits(handle.secondaryOffset + handle.secondaryUnits);
  }

  claimAndStage(spec: AllocationSpec, slice: UploadSlice): Result<AllocationHandle, StoreFault> {
    if (this.lost) return failed({ kind: 'device-fault', label: 'ChipStore', cause: this.lost });
    if (this.destroyed) return failed({ kind: 'invalid-request', says: 'Store is destroyed.' });
    if (spec.kind !== 'texture' && slice.primaryData.byteLength % 4 !== 0) {
      return failed({ kind: 'invalid-request', says: 'Buffer upload byteLength must be a multiple of 4 bytes.' });
    }
    if (slice.secondaryData && slice.secondaryData.byteLength % 4 !== 0) {
      return failed({ kind: 'invalid-request', says: 'Secondary index upload byteLength must be a multiple of 4 bytes.' });
    }
    if (slice.kind !== spec.kind || slice.key !== spec.key || (slice.secondaryData && spec.kind !== 'mesh')) {
      return failed({ kind: 'invalid-request', says: 'Stage data with the claimed kind and key, and indices only for meshes.' });
    }
    if (spec.kind !== 'texture' && (slice.primaryData.byteLength > (spec.units ?? spec.bytes / this.stride(spec.kind)) * this.stride(spec.kind)
      || (slice.secondaryData?.byteLength ?? 0) > (spec.secondaryUnits ?? spec.secondaryBytes ?? 0))) {
      return failed({ kind: 'invalid-request', says: 'Claim enough space for both parts of the upload.' });
    }
    const hadBefore = this.ledger.has(spec.kind, spec.key);
    const claimed = this.ledger.claim(spec);
    if (!claimed.ok) return claimed;
    if (!hadBefore) {
      const totalBytes = slice.primaryData.byteLength + (slice.secondaryData?.byteLength ?? 0);
      this.queue.push({
        slice,
        handle: claimed.value,
        primaryOffsetBytes: 0,
        secondaryOffsetBytes: 0,
        totalBytes,
      });
      this.queue.sort((a, b) => a.slice.priority - b.slice.priority);
      this.syncPending(spec.frame);
    }
    return claimed;
  }

  flushUploads(frame: number, maxBytes = this.ledger.budget.maxUploadBytesPerFrame, nowS?: number, copies?: CopyBudget): Result<FlushResult, StoreFault> {
    if (this.lost) return failed({ kind: 'device-fault', label: 'ChipStore', cause: this.lost });
    if (this.destroyed) return failed({ kind: 'invalid-request', says: 'Store is destroyed.' });
    if (this.lastFrame !== frame) {
      this.copies = copies ?? new CopyBudget();
      this.lastFrame = frame;
    }
    const budget = Math.max(wholeBytes(0), maxBytes);
    let uploadedBytes = 0;
    let uploadedItems = 0;

    const written = attempt(() => {
      for (const kind of storesInOrder) {
        const need = this.ledger.end(kind) * this.stride(kind);
        this.stores[kind].advance(need, () => this.writtenEndBytes(kind), this.copies, nowS);
      }
      let at = 0;
      while (at < this.queue.length && uploadedBytes < budget) {
        const job = this.queue[at]!;
        const live = this.ledger.get(job.handle.kind, job.handle.key);
        if (!live || live.generation !== job.handle.generation) {
          this.queue.splice(at, 1);
          continue;
        }
        if (!this.fits(job.handle)) { at++; continue; }
        const remainingBudget = budget - uploadedBytes;
        const primaryLeft = job.slice.primaryData.byteLength - job.primaryOffsetBytes;
        if (primaryLeft > 0) {
          if (job.handle.kind === 'texture') {
            if (primaryLeft > remainingBudget && uploadedBytes > 0) break;
            const extent = job.slice.textureExtent ?? [this.textureTileSide, this.textureTileSide, 1];
            const origin = this.textureSlotOrigin(job.handle.offset);
            this.stores.texture.write(texture => this.device.queue.writeTexture(
              { texture, origin: [origin[0], origin[1], origin[2]] },
              job.slice.primaryData.buffer,
              {
                offset: job.slice.primaryData.byteOffset,
                bytesPerRow: job.slice.bytesPerRow ?? extent[0] * 4,
                rowsPerImage: job.slice.rowsPerImage ?? extent[1],
              },
              [extent[0], extent[1], extent[2]],
            ));
            job.primaryOffsetBytes = job.slice.primaryData.byteLength;
            uploadedBytes += primaryLeft;
          } else {
            const chunk = chunkBytes(primaryLeft, remainingBudget);
            if (chunk <= 0) break;
            const store = this.stores[job.handle.kind];
            const baseByte = job.handle.offset * this.stride(job.handle.kind);
            store.write(target => this.device.queue.writeBuffer(
              target,
              baseByte + job.primaryOffsetBytes,
              job.slice.primaryData.buffer,
              job.slice.primaryData.byteOffset + job.primaryOffsetBytes,
              chunk,
            ));
            job.primaryOffsetBytes += chunk;
            uploadedBytes += chunk;
          }
        }

        const secondaryData = job.slice.secondaryData;
        if (job.primaryOffsetBytes >= job.slice.primaryData.byteLength && secondaryData) {
          const secLeft = secondaryData.byteLength - job.secondaryOffsetBytes;
          if (secLeft > 0 && uploadedBytes < budget) {
            const chunk = chunkBytes(secLeft, budget - uploadedBytes);
            if (chunk > 0) {
              this.stores.index.write(target => this.device.queue.writeBuffer(
                target,
                job.handle.secondaryOffset + job.secondaryOffsetBytes,
                secondaryData.buffer,
                secondaryData.byteOffset + job.secondaryOffsetBytes,
                chunk,
              ));
              job.secondaryOffsetBytes += chunk;
              uploadedBytes += chunk;
            }
          }
        }

        const donePrimary = job.primaryOffsetBytes >= job.slice.primaryData.byteLength;
        const doneSecondary = !secondaryData || job.secondaryOffsetBytes >= secondaryData.byteLength;
        if (donePrimary && doneSecondary) {
          this.queue.splice(at, 1);
          const marked = this.ledger.markReady(job.handle.kind, job.handle.key, true);
          if (!marked.ok) return marked;
          uploadedItems++;
        } else {
          break;
        }
      }
      return succeeded(undefined);
    }, (cause): StoreFault => ({ kind: 'device-fault', label: 'ChipStore.flushUploads', cause }));
    if (!written.ok) return written;
    if (!written.value.ok) return written.value;

    const { remainingBytes, remainingItems } = this.pendingTotals();
    this.ledger.noteUploads(uploadedBytes, remainingBytes, remainingItems, frame);
    return succeeded({ uploadedBytes, uploadedItems, remainingBytes, remainingItems });
  }

  snapshot(frame?: number): MemorySnapshot {
    return this.ledger.snapshot(frame);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.unsubscribeEvict();
    this.queue.length = 0;
    this.ledger.clear();
    for (const store of Object.values(this.stores)) store.destroy();
    if (this.lost) freeRetired(this.device);
  }

  private prunePending(evicted: AllocationHandle): void {
    let changed = false;
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const job = this.queue[i]!;
      if (job.handle.kind === evicted.kind && job.handle.key === evicted.key && job.handle.generation === evicted.generation) {
        this.queue.splice(i, 1);
        changed = true;
      }
    }
    if (changed) this.syncPending(evicted.lastUsedFrame);
  }

  private pendingTotals(): { remainingBytes: number; remainingItems: number } {
    let remainingBytes = 0;
    for (const job of this.queue) {
      remainingBytes += (job.slice.primaryData.byteLength - job.primaryOffsetBytes)
        + ((job.slice.secondaryData?.byteLength ?? 0) - job.secondaryOffsetBytes);
    }
    return { remainingBytes, remainingItems: this.queue.length };
  }

  private syncPending(frame: number): void {
    const { remainingBytes, remainingItems } = this.pendingTotals();
    this.ledger.noteUploads(0, remainingBytes, remainingItems, frame);
  }
}
