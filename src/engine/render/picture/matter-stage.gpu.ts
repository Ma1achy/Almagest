import { broken } from '../../../core/result';
import { retire } from '../gpu/memory/retired.gpu';
import { roomyBuffer, wholeBytes } from '../memory/grown.gpu';
import { COPY_BYTES, CopyBudget, StoreRoom, TABLE_STEP_BYTES, tableStepBytes } from '../memory/room';
import { bufferTransfer, type Transfer } from '../memory/transfer.gpu';
import type { PlaceCopy, PointPlaces } from './point-places';
import type { VolumeStore } from './volume-store';

// source: OURS, measured on an M3 in Chrome: a megabyte takes the page's thread some 3 ms
export const STAGE_BYTES = 3 << 20;
// source: MEASURED above a sea world on 31 December 2026, 220 MiB of volumes in use. Steps of one eighth of the binding limit keep that table within 256 MiB on the desktop.
const VOLUME_STEP_BYTES = 64 << 20;
// source: picture packing, the prefix reserved by PointPlaces for primitives outside point lists
export const PRIMITIVE_ROWS = TABLE_STEP_BYTES / 16;
const movesOf = (copies: readonly PlaceCopy[]) => copies.map(({ from, to, vec4s }) =>
  ({ from: 16 * from, to: 16 * to, bytes: 16 * vec4s }));

export class MatterBuffers {
  prims?: GPUBuffer;
  volumes?: GPUBuffer;
  skies?: GPUBuffer;
  index?: GPUBuffer;
  private nextPrims?: GPUBuffer;
  private nextVolumes?: GPUBuffer;
  private nextSkies?: GPUBuffer;
  private nextIndex?: GPUBuffer;
  private aside?: GPUBuffer;
  private indexSent = 0;
  private indexBytes = 0;
  private readonly transfers: Transfer[] = [];
  private readonly primitiveRoom = new StoreRoom(wholeBytes(0));
  private readonly volumeRoom = new StoreRoom(wholeBytes(0));
  private readonly skyRoom = new StoreRoom(wholeBytes(0));
  private readonly indexRoom = new StoreRoom(wholeBytes(0));
  private budget?: CopyBudget;
  private volumeStepBytes = COPY_BYTES;
  private limitBytes = 0;
  private complete = false;
  volumesAnew = false;
  private skiesAnew = false;

  constructor(private readonly device: GPUDevice) {}

  get bytes(): number {
    let bytes = 0;
    for (const buffer of this.held()) bytes += buffer?.size ?? 0;
    return bytes;
  }

  private held() { return new Set([this.prims, this.volumes, this.skies, this.index, this.nextPrims, this.nextVolumes, this.nextSkies, this.nextIndex, this.aside]); }

  due(nowS: number): boolean {
    return this.primitiveRoom.due(nowS) || this.volumeRoom.due(nowS) || this.skyRoom.due(nowS) || this.indexRoom.due(nowS);
  }

  private make(label: string, bytes: number) { return roomyBuffer(this.device, label, bytes, this.limitBytes, bytes); }

  private following(label: string, now: GPUBuffer | undefined, bytes: number, moved?: readonly PlaceCopy[], separate = false): GPUBuffer {
    if (now && !moved && !separate && now.size === bytes) return now;
    const next = this.make(label, bytes);
    if (now) {
      const moves = moved ? movesOf(moved) : [{ from: 0, to: 0, bytes: Math.min(now.size, next.size) }];
      if (moves.length) this.transfers.push(bufferTransfer(this.device, label + ' move', now, next, moves));
    }
    return next;
  }

  private sizes(points: PointPlaces, volumes: VolumeStore, indexBytes: number, nowS?: number) {
    const limit = this.limitBytes, volumeBytes = 16 * volumes.vec4s, skyBytes = 16 * volumes.sky.forTwoVec4s;
    const step = (bytes: number) => bytes < this.volumeStepBytes ? tableStepBytes(bytes) : this.volumeStepBytes;
    return {
      prims: this.primitiveRoom.target(this.prims?.size ?? 0, 16 * points.vec4s, limit, nowS, tableStepBytes(16 * points.vec4s)),
      volumes: this.volumeRoom.target(this.volumesAnew ? 0 : this.volumes?.size ?? 0, volumeBytes, limit, nowS, step(volumeBytes)),
      skies: this.skyRoom.target(this.skiesAnew ? 0 : this.skies?.size ?? 0, skyBytes, limit, nowS, step(skyBytes)),
      index: this.indexRoom.target(Math.max(this.index?.size ?? 0, this.nextIndex?.size ?? 0), indexBytes, limit, nowS, tableStepBytes(indexBytes)),
    };
  }

  begin(points: PointPlaces, volumes: VolumeStore, index: Uint32Array, limit: number, nowS?: number): void {
    this.complete = false;
    this.limitBytes = limit;
    this.volumeStepBytes = Math.min(VOLUME_STEP_BYTES, wholeBytes(limit / 8));
    this.volumesAnew = volumes.takeAnew();
    this.skiesAnew = volumes.sky.takeAnew();
    const sizes = this.sizes(points, volumes, index.byteLength, nowS);
    const aside = 16 * points.asideNeeds;
    this.nextPrims = this.following('Picture primitives', this.prims, sizes.prims, points.takeMoved(), aside > COPY_BYTES);
    this.nextVolumes = this.following('Volumes', this.volumes, sizes.volumes, this.volumesAnew ? [] : undefined);
    this.nextSkies = this.following('Skies', this.skies, sizes.skies, this.skiesAnew ? [] : undefined);
    if (!this.nextIndex || this.nextIndex.size < index.byteLength || this.nextIndex.size > sizes.index) {
      const next = this.make('Picture primitive index', sizes.index);
      retire(this.device, this.nextIndex);
      this.nextIndex = next;
    }
    if (this.nextPrims === this.prims && (this.aside?.size ?? 0) < aside) {
      const next = this.make('Picture primitives aside', aside);
      retire(this.device, this.aside);
      this.aside = next;
    }
    this.indexSent = 0;
    this.indexBytes = sizes.index;
  }

  send(points: PointPlaces, volumes: VolumeStore, index: Uint32Array<ArrayBuffer>, mostBytes: number, budget = new CopyBudget()): boolean {
    while (this.transfers.length) {
      if (!this.transfers[0]!.send(budget)) return false;
      this.transfers.shift();
    }
    const { queue } = this.device, pieces = points.waits ? points.stage(mostBytes, this.nextPrims !== this.prims) : [];
    let left = mostBytes;
    const aside = pieces.filter(piece => piece.aside);
    for (const { vec4, data, aside: waits } of pieces) {
      if (!waits) queue.writeBuffer(this.nextPrims!, 16 * vec4, data.buffer, data.byteOffset, data.byteLength);
      left -= data.byteLength;
    }
    if (aside.length) {
      const from = aside[0]!.vec4, last = aside.at(-1)!, joined = new Float32Array(4 * (last.vec4 - from) + last.data.length);
      for (const { vec4, data } of aside) joined.set(data, 4 * (vec4 - from));
      queue.writeBuffer(this.aside!, 16 * from, joined);
    }
    for (const [store, next] of [[volumes, this.nextVolumes!], [volumes.sky, this.nextSkies!]] as const) if (store.waits && left > 0) for (const { vec4, data } of store.stage(left)) {
      queue.writeBuffer(next, 16 * vec4, data.buffer, data.byteOffset, data.byteLength);
      left -= data.byteLength;
    }
    const piece = index.subarray(this.indexSent, this.indexSent + Math.max(0, Math.floor(left / 4)));
    if (piece.length) queue.writeBuffer(this.nextIndex!, 4 * this.indexSent, piece);
    this.indexSent += piece.length;
    this.budget = budget;
    this.complete = !points.waits && !volumes.waits && !volumes.sky.waits && this.indexSent === index.length && 16 * points.asideNeeds <= budget.leftBytes;
    return this.complete;
  }

  settle(points: PointPlaces, volumes: VolumeStore, nowS?: number): void {
    if (!this.complete) broken('Finish copying and sending the new tables before binding them');
    const copies = points.settle();
    volumes.settle();
    if (copies.length) {
      const transfer = bufferTransfer(this.device, 'Picture primitives settle', this.aside!, this.nextPrims!, movesOf(copies));
      if (!transfer.send(this.budget!)) broken('Reserve the complete edits before replacing visible points');
    }
    if (this.prims !== this.nextPrims) retire(this.device, this.prims);
    if (this.volumes !== this.nextVolumes) retire(this.device, this.volumes);
    if (this.skies !== this.nextSkies) retire(this.device, this.skies);
    this.prims = this.nextPrims;
    this.volumes = this.nextVolumes;
    this.skies = this.nextSkies;
    [this.index, this.nextIndex] = [this.nextIndex, this.index];
    if (this.nextIndex && this.nextIndex.size > this.indexBytes) {
      retire(this.device, this.nextIndex);
      this.nextIndex = undefined;
    }
    this.complete = false;
    this.sizes(points, volumes, 4 * this.indexSent, nowS);
  }

  destroy(): void {
    for (const buffer of this.held()) buffer?.destroy();
    this.transfers.length = 0;
  }
}
