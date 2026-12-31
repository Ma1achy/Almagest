import { mark } from '../../../core/tape/start';
import type { PlaceCopy, PointPlaces } from './point-places';
import type { VolumeStore } from './volume-store';

// source: OURS, measured on an M3 in Chrome: a megabyte takes the page's thread some 3 ms
export const STAGE_BYTES = 3 << 20;
// source: OURS, those bytes in each frame of a 60 Hz screen, so that a slow frame takes as much as the quick ones it stands for; at 3 ms a megabyte that is half of its time, so a long frame is followed by one half as long
const STAGE_BYTES_PER_MS = STAGE_BYTES * 60 / 1000;
export const stageBytes = (sinceMs: number) => Math.max(STAGE_BYTES, STAGE_BYTES_PER_MS * sinceMs);
const HEAD_ROOM = 1.25;
// source: OURS, said by the page on a loaded M3: 92 MB of new buffer held the chip 296 ms at its first use, whatever was copied into it. A galaxy of 73 MB fits the first room, which is a quarter of what the device binds at once and so a phone's is smaller; each later one doubles
const VOLUMES_FIRST_BYTES = 128 << 20, VOLUMES_GROW = 2;
// source: OURS, the next store is made and touched when this share of the one in use is full, not when a thing arrives that needs it
const NEARLY_FULL = .75;
const ASIDE_KEPT_BYTES = 16 << 20;
// source: ESTIMATE, so much of a copy is one submission, a millisecond or less of an M3
const COPY_VEC4S = (8 << 20) / 16;

type Rows = Float32Array<ArrayBuffer>;

export class MatterBuffers {
  prims?: GPUBuffer;
  volumes?: GPUBuffer;
  index?: GPUBuffer;
  private nextPrims?: GPUBuffer;
  private nextVolumes?: GPUBuffer;
  private nextIndex?: GPUBuffer;
  private aside?: GPUBuffer;
  private spare?: GPUBuffer;
  private limit = 0;
  private indexSent = 0;
  volumesAnew = false;

  constructor(private readonly device: GPUDevice) {}

  private make(label: string, bytes: number, limit: number, headRoom = HEAD_ROOM, least = 0): GPUBuffer {
    const { STORAGE, COPY_DST, COPY_SRC } = GPUBufferUsage, size = 16 * Math.ceil(Math.max(16, bytes) / 16);
    return this.device.createBuffer({ label, size: Math.max(size, Math.min(16 * Math.floor(limit / 16), 16 * Math.ceil(Math.max(least, headRoom * size) / 16))), usage: STORAGE | COPY_DST | COPY_SRC });
  }

  private copy(label: string, from: GPUBuffer, to: GPUBuffer, copies: readonly PlaceCopy[]): void {
    const { device } = this;
    let encoder = device.createCommandEncoder({ label }), left = COPY_VEC4S;
    for (const { from: a, to: b, vec4s } of copies) for (let at = 0; at < vec4s;) {
      const n = Math.min(left, vec4s - at);
      encoder.copyBufferToBuffer(from, 16 * (a + at), to, 16 * (b + at), 16 * n);
      at += n;
      if (left -= n) continue;
      device.queue.submit([encoder.finish()]);
      encoder = device.createCommandEncoder({ label });
      left = COPY_VEC4S;
    }
    device.queue.submit([encoder.finish()]);
  }

  private following(label: string, now: GPUBuffer | undefined, vec4s: number, limit: number, moved?: readonly PlaceCopy[], headRoom?: number, least?: number): GPUBuffer {
    if (now && !moved && now.size >= 16 * vec4s) return now;
    const spare = now && now === this.volumes && this.spare && this.spare.size >= 16 * vec4s ? this.spare : undefined;
    if (spare) this.spare = undefined;
    const next = spare ?? this.make(label, 16 * vec4s, limit, headRoom, least), copies = moved ?? (now ? [{ from: 0, to: 0, vec4s: now.size / 16 }] : []);
    if (now && copies.length) this.copy(label + ' move', now, next, copies);
    return next;
  }

  begin(points: PointPlaces, volumes: VolumeStore, index: Uint32Array, limit: number): void {
    this.limit = limit;
    this.nextPrims = this.following('Picture primitives', this.prims, points.vec4s, limit, points.takeMoved());
    this.volumesAnew = volumes.takeAnew();
    this.nextVolumes = this.following('Volumes', this.volumes, volumes.vec4s, limit, this.volumesAnew ? [] : undefined, VOLUMES_GROW, Math.min(VOLUMES_FIRST_BYTES, limit / 4));
    if ((this.nextIndex?.size ?? 0) < index.byteLength) {
      this.nextIndex?.destroy();
      this.nextIndex = this.make('Picture primitive index', index.byteLength, limit);
    }
    const aside = 16 * points.asideNeeds;
    if ((this.aside?.size ?? 0) < aside) {
      this.aside?.destroy();
      this.aside = this.make('Picture primitives aside', aside, limit);
    }
    this.indexSent = 0;
  }

  send(points: PointPlaces, volumes: VolumeStore, index: Uint32Array<ArrayBuffer>, mostBytes: number): boolean {
    const { queue } = this.device, pieces = points.waits ? points.stage(mostBytes) : [];
    let left = mostBytes;
    const aside = pieces.filter(piece => piece.aside);
    for (const { vec4, data, aside: waits } of pieces) {
      if (!waits) queue.writeBuffer(this.nextPrims!, 16 * vec4, data as Rows);
      left -= data.byteLength;
    }
    if (aside.length) {
      const from = aside[0]!.vec4, last = aside.at(-1)!, joined = new Float32Array(4 * (last.vec4 - from) + last.data.length);
      for (const { vec4, data } of aside) joined.set(data, 4 * (vec4 - from));
      queue.writeBuffer(this.aside!, 16 * from, joined);
    }
    if (volumes.waits && left > 0) for (const { vec4, data } of volumes.stage(left)) {
      queue.writeBuffer(this.nextVolumes!, 16 * vec4, data as Rows);
      left -= data.byteLength;
    }
    const piece = index.subarray(this.indexSent, this.indexSent + Math.max(0, Math.floor(left / 4)));
    if (piece.length) queue.writeBuffer(this.nextIndex!, 4 * this.indexSent, piece);
    this.indexSent += piece.length;
    return !points.waits && !volumes.waits && this.indexSent === index.length;
  }

  settle(points: PointPlaces, volumes: VolumeStore): void {
    const copies = points.settle();
    volumes.settle();
    if (copies.length) this.copy('Picture primitives settle', this.aside!, this.nextPrims!, copies);
    if (this.prims !== this.nextPrims) this.prims?.destroy();
    if (this.volumes !== this.nextVolumes) this.volumes?.destroy();
    this.prims = this.nextPrims;
    this.volumes = this.nextVolumes;
    [this.index, this.nextIndex] = [this.nextIndex, this.index];
    this.ahead(volumes);
    if ((this.aside?.size ?? 0) > ASIDE_KEPT_BYTES) {
      this.aside!.destroy();
      this.aside = undefined;
    }
  }

  private ahead(volumes: VolumeStore): void {
    const size = this.volumes?.size ?? 0;
    if (this.spare || !size || size >= 16 * Math.floor(this.limit / 16) || 16 * volumes.vec4s < NEARLY_FULL * size) return;
    this.spare = this.make('Volumes', size, this.limit, VOLUMES_GROW);
    this.device.queue.writeBuffer(this.spare, 0, new Float32Array(4));
    mark(`the store of volumes is ${Math.round(16 * volumes.vec4s / 2 ** 20)} MB of ${size / 2 ** 20} full; the next, of ${Math.round(this.spare.size / 2 ** 20)} MB, is made`);
  }

  destroy(): void {
    for (const buffer of new Set([this.prims, this.volumes, this.index, this.nextPrims, this.nextVolumes, this.nextIndex, this.aside, this.spare])) buffer?.destroy();
  }
}
