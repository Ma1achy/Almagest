import { attempt, failed, succeeded, type Result } from '../../../core/result';
import { freeRetired, retire } from '../gpu/memory/retired.gpu';
import { textureBytes } from '../gpu/memory/size';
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

const ALIGN_BYTES = 16;
const alignUp = (bytes: number) => Math.max(ALIGN_BYTES, Math.ceil(bytes / ALIGN_BYTES) * ALIGN_BYTES);

export class ChipStore {
  readonly ledger: MemoryLedger;
  private readonly meshVertexBuf: GPUBuffer;
  private readonly meshIndexBuf: GPUBuffer;
  private readonly instanceBuf: GPUBuffer;
  private readonly brickBuf: GPUBuffer;
  private readonly pageBuf: GPUBuffer;
  private readonly textureAtlas: GPUTexture;
  private readonly textureAtlasBytes: number;
  private readonly textureTileSide: number;
  private readonly textureCols: number;
  private readonly textureTilesPerLayer: number;
  private readonly queue: PendingUpload[] = [];
  private readonly unsubscribeEvict: () => void;
  private destroyed = false;

  private constructor(
    private readonly device: GPUDevice,
    ledger: MemoryLedger,
    buffers: {
      meshVertexBuf: GPUBuffer;
      meshIndexBuf: GPUBuffer;
      instanceBuf: GPUBuffer;
      brickBuf: GPUBuffer;
      pageBuf: GPUBuffer;
      textureAtlas: GPUTexture;
      textureAtlasBytes: number;
      textureTileSide: number;
      textureCols: number;
      textureTilesPerLayer: number;
    },
  ) {
    this.ledger = ledger;
    this.meshVertexBuf = buffers.meshVertexBuf;
    this.meshIndexBuf = buffers.meshIndexBuf;
    this.instanceBuf = buffers.instanceBuf;
    this.brickBuf = buffers.brickBuf;
    this.pageBuf = buffers.pageBuf;
    this.textureAtlas = buffers.textureAtlas;
    this.textureAtlasBytes = buffers.textureAtlasBytes;
    this.textureTileSide = buffers.textureTileSide;
    this.textureCols = buffers.textureCols;
    this.textureTilesPerLayer = buffers.textureTilesPerLayer;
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
    if (largestBuf > limit) {
      return failed({ kind: 'device-limit', bytes: largestBuf, limitBytes: limit });
    }
    const maxLayers = Math.max(1, device.limits.maxTextureArrayLayers ?? 256);
    const maxDim = Math.max(64, Math.min(device.limits.maxTextureDimension2D ?? 2048, 2048));
    const texSide = Math.max(1, Math.floor(Math.sqrt(chosen.textureSlotBytes / 4)));
    const cols = chosen.textureSlots <= maxLayers ? 1 : Math.max(1, Math.floor(maxDim / texSide));
    const tilesPerLayer = cols * cols;
    const layers = Math.max(1, Math.min(maxLayers, Math.ceil(chosen.textureSlots / tilesPerLayer)));
    const effectiveSlots = Math.min(chosen.textureSlots, layers * tilesPerLayer);
    const effectiveBudget = effectiveSlots === chosen.textureSlots ? chosen : { ...chosen, textureSlots: effectiveSlots };
    const texDesc: GPUTextureDescriptor = {
      label: 'Chip texture atlas',
      size: [texSide * cols, texSide * cols, layers],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    };
    const created = attempt(() => {
      const storage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
      const meshVertexBuf = device.createBuffer({
        label: 'Chip mesh vertices',
        size: alignUp(chosen.meshVertexBytes),
        usage: GPUBufferUsage.VERTEX | storage,
      });
      const meshIndexBuf = device.createBuffer({
        label: 'Chip mesh indices',
        size: alignUp(chosen.meshIndexBytes),
        usage: GPUBufferUsage.INDEX | storage,
      });
      const instanceBuf = device.createBuffer({
        label: 'Chip instances',
        size: alignUp(chosen.instanceBytes),
        usage: storage,
      });
      const brickBuf = device.createBuffer({
        label: 'Chip bricks',
        size: alignUp(chosen.brickSlots * chosen.brickSlotBytes),
        usage: storage,
      });
      const pageBuf = device.createBuffer({
        label: 'Chip pages',
        size: alignUp(chosen.pageSlots * chosen.pageSlotBytes),
        usage: storage,
      });
      const textureAtlas = device.createTexture(texDesc);
      return {
        meshVertexBuf,
        meshIndexBuf,
        instanceBuf,
        brickBuf,
        pageBuf,
        textureAtlas,
        textureAtlasBytes: textureBytes(texDesc),
        textureTileSide: texSide,
        textureCols: cols,
        textureTilesPerLayer: tilesPerLayer,
      };
    }, cause => ({ kind: 'device-fault', label: 'ChipStore.open', cause } as const));
    if (!created.ok) return created;
    const ledger = new MemoryLedger(effectiveBudget, onEvict);
    return succeeded(new ChipStore(device, ledger, created.value));
  }

  get meshVertices(): GPUBuffer { return this.meshVertexBuf; }
  get meshIndices(): GPUBuffer { return this.meshIndexBuf; }
  get instances(): GPUBuffer { return this.instanceBuf; }
  get bricks(): GPUBuffer { return this.brickBuf; }
  get pages(): GPUBuffer { return this.pageBuf; }
  get textures(): GPUTexture { return this.textureAtlas; }

  textureSlotOrigin(slot: number): readonly [number, number, number] {
    const layer = Math.floor(slot / this.textureTilesPerLayer);
    const inLayer = slot - layer * this.textureTilesPerLayer;
    const col = inLayer % this.textureCols;
    const row = Math.floor(inLayer / this.textureCols);
    return [col * this.textureTileSide, row * this.textureTileSide, layer];
  }

  get allocatedGpuBytes(): number {
    return this.meshVertexBuf.size
      + this.meshIndexBuf.size
      + this.instanceBuf.size
      + this.brickBuf.size
      + this.pageBuf.size
      + this.textureAtlasBytes;
  }

  claimAndStage(spec: AllocationSpec, slice: UploadSlice): Result<AllocationHandle, StoreFault> {
    if (this.destroyed) return failed({ kind: 'invalid-request', says: 'Store is destroyed.' });
    if (spec.kind !== 'texture' && slice.primaryData.byteLength % 4 !== 0) {
      return failed({ kind: 'invalid-request', says: 'Buffer upload byteLength must be a multiple of 4 bytes.' });
    }
    if (slice.secondaryData && slice.secondaryData.byteLength % 4 !== 0) {
      return failed({ kind: 'invalid-request', says: 'Secondary index upload byteLength must be a multiple of 4 bytes.' });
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

  flushUploads(frame: number, maxBytes = this.ledger.budget.maxUploadBytesPerFrame): Result<FlushResult, StoreFault> {
    if (this.destroyed) return failed({ kind: 'invalid-request', says: 'Store is destroyed.' });
    const budget = Math.max(ALIGN_BYTES, maxBytes);
    let uploadedBytes = 0;
    let uploadedItems = 0;

    const written = attempt(() => {
      while (this.queue.length > 0 && uploadedBytes < budget) {
        const job = this.queue[0]!;
        const live = this.ledger.get(job.handle.kind, job.handle.key);
        if (!live || live.generation !== job.handle.generation) {
          this.queue.shift();
          continue;
        }
        const remainingBudget = budget - uploadedBytes;
        const primaryLeft = job.slice.primaryData.byteLength - job.primaryOffsetBytes;
        if (primaryLeft > 0) {
          if (job.handle.kind === 'texture') {
            if (primaryLeft > remainingBudget && uploadedBytes > 0) break;
            const extent = job.slice.textureExtent ?? [this.textureTileSide, this.textureTileSide, 1];
            const origin = this.textureSlotOrigin(job.handle.offset);
            this.device.queue.writeTexture(
              { texture: this.textureAtlas, origin: [origin[0], origin[1], origin[2]] },
              job.slice.primaryData.buffer,
              {
                offset: job.slice.primaryData.byteOffset,
                bytesPerRow: job.slice.bytesPerRow ?? extent[0] * 4,
                rowsPerImage: job.slice.rowsPerImage ?? extent[1],
              },
              [extent[0], extent[1], extent[2]],
            );
            job.primaryOffsetBytes = job.slice.primaryData.byteLength;
            uploadedBytes += primaryLeft;
          } else {
            const chunk = this.chunkBytes(primaryLeft, remainingBudget, uploadedBytes === 0);
            if (chunk <= 0) break;
            const target = this.bufferFor(job.handle.kind);
            const baseByte = this.primaryByteOffset(job.handle);
            this.device.queue.writeBuffer(
              target,
              baseByte + job.primaryOffsetBytes,
              job.slice.primaryData.buffer,
              job.slice.primaryData.byteOffset + job.primaryOffsetBytes,
              chunk,
            );
            job.primaryOffsetBytes += chunk;
            uploadedBytes += chunk;
          }
        }

        const secondaryData = job.slice.secondaryData;
        if (job.primaryOffsetBytes >= job.slice.primaryData.byteLength && secondaryData) {
          const secLeft = secondaryData.byteLength - job.secondaryOffsetBytes;
          if (secLeft > 0 && uploadedBytes < budget) {
            const chunk = this.chunkBytes(secLeft, budget - uploadedBytes, uploadedBytes === 0);
            if (chunk > 0) {
              this.device.queue.writeBuffer(
                this.meshIndexBuf,
                job.handle.secondaryOffset + job.secondaryOffsetBytes,
                secondaryData.buffer,
                secondaryData.byteOffset + job.secondaryOffsetBytes,
                chunk,
              );
              job.secondaryOffsetBytes += chunk;
              uploadedBytes += chunk;
            }
          }
        }

        const donePrimary = job.primaryOffsetBytes >= job.slice.primaryData.byteLength;
        const doneSecondary = !secondaryData || job.secondaryOffsetBytes >= secondaryData.byteLength;
        if (donePrimary && doneSecondary) {
          this.queue.shift();
          const marked = this.ledger.markReady(job.handle.kind, job.handle.key, true);
          if (marked.ok) uploadedItems++;
        } else {
          break;
        }
      }
    }, cause => ({ kind: 'device-fault', label: 'ChipStore.flushUploads', cause } as const));
    if (!written.ok) return written;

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
    retire(this.device, this.meshVertexBuf, this.meshIndexBuf, this.instanceBuf, this.brickBuf, this.pageBuf, this.textureAtlas);
    freeRetired(this.device);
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

  private bufferFor(kind: Exclude<ResourceKind, 'texture'>): GPUBuffer {
    switch (kind) {
      case 'mesh': return this.meshVertexBuf;
      case 'instance': return this.instanceBuf;
      case 'brick': return this.brickBuf;
      case 'page': return this.pageBuf;
    }
  }

  private primaryByteOffset(handle: AllocationHandle): number {
    switch (handle.kind) {
      case 'mesh': return handle.offset;
      case 'instance': return handle.offset;
      case 'brick': return handle.offset * this.ledger.budget.brickSlotBytes;
      case 'page': return handle.offset * this.ledger.budget.pageSlotBytes;
      case 'texture': return handle.offset * this.ledger.budget.textureSlotBytes;
    }
  }

  private chunkBytes(remaining: number, allowed: number, allowOversize: boolean): number {
    if (remaining <= allowed) return remaining;
    const aligned = Math.floor(allowed / 4) * 4;
    if (aligned >= 4) return aligned;
    return allowOversize ? remaining : 0;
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
