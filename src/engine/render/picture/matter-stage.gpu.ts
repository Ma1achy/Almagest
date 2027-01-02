import { broken } from '../../../core/result';
import { retire } from '../gpu/memory/retired.gpu';
import { roomyBuffer, wholeBytes } from '../memory/grown.gpu';
import { SKY_BUFFER_BYTES, COPY_BYTES, CopyBudget, StoreRoom, TABLE_STEP_BYTES, tableStepBytes } from '../memory/room';
import { bufferTransfer, writeInPieces, type Transfer } from '../memory/transfer.gpu';
import type { PlaceCopy, PointPlaces } from './point-places';
import type { CustomVolumeGiver } from './contract';
import type { SkySlot } from './sky-store.gpu';
import type { SkyWork } from './sky-work.gpu';
import { vec4sOf, type VolumeStore } from './volume-store';

// source: MEASURED above a sea world on 31 December 2026, 220 MiB of volumes in use. Steps of one eighth of the binding limit keep that table within 256 MiB on the desktop.
const VOLUME_STEP_BYTES = 64 << 20;
// source: picture packing, the prefix reserved by PointPlaces for primitives outside point lists
export const PRIMITIVE_ROWS = TABLE_STEP_BYTES / 16;
const movesOf = (copies: readonly PlaceCopy[]) => copies.map(({ from, to, vec4s }) =>
  ({ from: 16 * from, to: 16 * to, bytes: 16 * vec4s }));

export class MatterBuffers {
  private bound?: { buffer: GPUBuffer; release: (() => void)[] };
  private chosen?: MatterBuffers['bound'];
  private readonly moves: { transfer: Transfer; finish(): void }[] = [];
  get skyLimitBytes() { return this.chosen?.buffer.size ?? SKY_BUFFER_BYTES; }
  skyWork?: () => SkyWork | undefined;
  private afterCopies?: (() => void)[];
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

  chooseSkies(volumes: VolumeStore, clouds: readonly Pick<CustomVolumeGiver, 'blocks'>[]) {
    const work = this.skyWork?.();
    if (!work) return;
    for (const release of this.chosen?.release ?? []) release();
    this.chosen = undefined;
    this.moves.length = 0;
    const slots = new Map<number, SkySlot>(), needed = new Map<string, { slot: SkySlot; words: number }>();
    const tables = new Map<string, number>();
    for (const { blocks } of clouds) for (const block of blocks ?? []) {
      if (!block.sky) continue;
      tables.set(block.key, vec4sOf(block));
      for (const part of block.tables ?? []) {
        const { key, source } = part;
        tables.set(key, vec4sOf(part));
        if (!source) continue;
        const slot = work.slot(source.id);
        if (slot) {
          slots.set(source.id, slot);
          needed.set(key, { slot, words: source.words });
        }
      }
    }
    const freeBytes = ({ table, buffer }: SkySlot) => {
      let bytes = buffer.size - 16 * table.vec4s;
      for (const [key, { slot, words }] of needed) if (slot.table !== table && !table.block(key)) bytes -= 4 * words;
      return bytes;
    };
    const largest = [...slots.values()].sort((a, b) => freeBytes(b) - freeBytes(a))[0];
    const words = 4 * [...tables.values()].reduce((sum, rows) => sum + rows, 0);
    const selected = largest && 4 * words > largest.buffer.size && 4 * words <= SKY_BUFFER_BYTES
      ? work.moreRoom(words) : largest?.store;
    volumes.useSky(selected?.table);
    if (!selected) return;
    const release = [selected.hold()];
    for (const [id, slot] of slots) {
      if (slot.table === selected.table) work.get(id, release);
      else {
        let words = 0;
        for (const range of needed.values()) if (range.slot === slot) words += range.words;
        if (words !== slot.words) continue;
        const move = work.move(id, selected, release);
        if (move) this.moves.push(move);
      }
    }
    this.chosen = { buffer: selected.buffer, release };
  }

  get bytes(): number {
    let bytes = 0;
    for (const buffer of this.held()) bytes += buffer?.size ?? 0;
    return bytes;
  }

  private held() { return new Set([this.prims, this.volumes, this.skies, this.index, this.nextPrims, this.nextVolumes, this.nextSkies, this.nextIndex, this.aside]); }

  get copiesVolumes(): boolean { return this.nextVolumes !== this.volumes; }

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
      skies: this.skyRoom.target(this.skiesAnew ? 0 : this.skies?.size ?? 0, skyBytes, Math.min(limit, SKY_BUFFER_BYTES), nowS, step(skyBytes)),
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
    this.nextSkies = this.chosen?.buffer ?? this.following('Skies', this.bound ? undefined : this.skies, sizes.skies, this.skiesAnew ? [] : undefined);
    for (const move of this.moves) this.transfers.push(move.transfer);
    for (const { first, source } of volumes.sky.copies()) {
      const work = this.skyWork?.(), after = this.afterCopies ??= [];
      const buffer = work?.get(source.id, after);
      const firstWord = (work?.slot(source.id)?.firstWord ?? 0) + source.firstWord;
      if (!buffer || 4 * (firstWord + source.words) > buffer.size) broken('Keep the completed sky until its last picture has been sent');
      const move = { from: 4 * firstWord, to: 16 * first, bytes: 4 * source.words };
      this.transfers.push(bufferTransfer(this.device, 'Sky page', buffer, this.nextSkies, [move]));
    }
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
    for (const move of this.moves) move.finish();
    this.moves.length = 0;
    this.finishCopies();
    const { queue } = this.device, pieces = points.waits ? points.stage(mostBytes, this.nextPrims !== this.prims) : [];
    let left = mostBytes;
    const aside = pieces.filter(piece => piece.aside);
    for (const { vec4, data, aside: waits } of pieces) {
      if (!waits) writeInPieces(queue, this.nextPrims!, 16 * vec4, data.buffer, data.byteOffset, data.byteLength);
      left -= data.byteLength;
    }
    if (aside.length) {
      const from = aside[0]!.vec4, last = aside.at(-1)!, joined = new Float32Array(4 * (last.vec4 - from) + last.data.length);
      for (const { vec4, data } of aside) joined.set(data, 4 * (vec4 - from));
      writeInPieces(queue, this.aside!, 16 * from, joined.buffer, 0, joined.byteLength);
    }
    for (const [store, next] of [[volumes, this.nextVolumes!], [volumes.sky, this.nextSkies!]] as const) if (store.waits && left > 0) for (const { vec4, data } of store.stage(left)) {
      writeInPieces(queue, next, 16 * vec4, data.buffer, data.byteOffset, data.byteLength);
      left -= data.byteLength;
    }
    const piece = index.subarray(this.indexSent, this.indexSent + Math.max(0, Math.floor(left / 4)));
    if (piece.length) writeInPieces(queue, this.nextIndex!, 4 * this.indexSent, piece.buffer, piece.byteOffset, piece.byteLength);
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
    if (this.bound) for (const release of this.bound.release) release();
    else if (this.skies !== this.nextSkies) retire(this.device, this.skies);
    this.bound = this.chosen;
    this.chosen = undefined;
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
    for (const buffer of this.held()) if (buffer !== this.bound?.buffer && buffer !== this.chosen?.buffer) buffer?.destroy();
    for (const held of [this.bound, this.chosen]) for (const release of held?.release ?? []) release();
    this.bound = this.chosen = undefined;
    this.transfers.length = 0;
    this.finishCopies();
  }

  private finishCopies() {
    if (!this.afterCopies) return;
    for (const done of this.afterCopies) done();
    this.afterCopies = undefined;
  }
}
