import { broken } from '../../../core/result';
import type { WebDraw } from '../level/web';

// source: flight bench, six million catalogue marks took up to 25 ms in one pass at quarter size
const MARKS_PER_PASS = 500_000;

interface Batch { buffer: GPUBuffer; groups?: Map<GPURenderPipeline, GPUBindGroup>; count: number; start: number }
interface Slice { batch: Batch; first: number; count: number }
interface BufferEntry { slot: number; first: number; count: number; preceding: number }

export class WebMarks {
  private readonly passes: Batch[][] = [];
  private readonly allBatches: Batch[] = [];
  private readonly cells = new Map<number, Slice[]>();
  private readonly byBuffer = new Map<GPUBuffer, BufferEntry[]>();
  private pending: { web: WebDraw; stride: number }[] = [];
  private selectedPasses?: Slice[][];
  private camera?: GPUBuffer;
  private loaded = 0;
  lastUploadBytes = 0;
  totalUploadBytes = 0;
  count = 0;
  revision = 0;

  constructor(private readonly device: GPUDevice) {}

  get bytes() { return this.allBatches.reduce((sum, batch) => sum + batch.buffer.size, 0); }
  get passCount() { return this.selectedPasses ? this.selectedPasses.length : Math.ceil(this.count / MARKS_PER_PASS); }

  receive(web: WebDraw, stride: number) {
    if (web.anew) this.pending.length = 0;
    const previous = this.pending.at(-1)?.web;
    if (previous && !previous.anew && !previous.words?.length) this.pending.pop();
    this.pending.push({ web, stride });
  }

  uploadReceived() {
    if (!this.pending.length) return;
    const before = this.totalUploadBytes, queued = this.pending;
    this.pending = [];
    for (const { web, stride } of queued) this.update(web, stride);
    this.lastUploadBytes = this.totalUploadBytes - before;
  }

  add(words: Uint32Array<ArrayBuffer>, stride: number) {
    const bytes = stride * Uint32Array.BYTES_PER_ELEMENT;
    const limit = Math.floor(this.device.limits.maxStorageBufferBindingSize / bytes);
    if (!limit || words.length % stride) broken('Supply whole catalogue marks that fit the device', RangeError);
    for (let start = 0; start < words.length;) {
      const pass = Math.floor(this.loaded / MARKS_PER_PASS);
      const room = MARKS_PER_PASS - this.loaded % MARKS_PER_PASS;
      const part = words.subarray(start, start + Math.min(room, limit) * stride);
      const buffer = this.device.createBuffer({ label: 'Catalogue marks', size: part.byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      this.device.queue.writeBuffer(buffer, 0, part);
      this.lastUploadBytes += part.byteLength;
      this.totalUploadBytes += part.byteLength;
      const count = part.length / stride;
      const batch: Batch = { buffer, count, start: this.loaded };
      (this.passes[pass] ??= []).push(batch);
      this.allBatches.push(batch);
      this.loaded += count;
      start += part.length;
    }
  }

  update(web: WebDraw, stride: number) {
    this.lastUploadBytes = 0;
    if (web.anew) this.destroy();
    if (web.spans && web.words && web.words.length) {
      let cursor = this.loaded;
      const firstBatchIdx = this.allBatches.length;
      this.add(web.words, stride);
      let bIdx = firstBatchIdx;
      for (let i = 0; i < web.spans.length; i += 2) {
        const slot = web.spans[i]!, markCount = web.spans[i + 1]!;
        const slices: Slice[] = [];
        let left = markCount, preceding = 0;
        while (left > 0) {
          while (this.allBatches[bIdx]!.start + this.allBatches[bIdx]!.count <= cursor) bIdx++;
          const batch = this.allBatches[bIdx]!;
          const first = cursor - batch.start;
          const take = Math.min(left, batch.count - first);
          slices.push({ batch, first, count: take });
          let indexed = this.byBuffer.get(batch.buffer);
          if (!indexed) this.byBuffer.set(batch.buffer, indexed = []);
          indexed.push({ slot, first, count: take, preceding });
          preceding += take;
          cursor += take;
          left -= take;
        }
        this.cells.set(slot, slices);
      }
    }

    const raw: Slice[] = [];
    for (let i = 0; i < web.drawn.length; i++) {
      const slices = this.cells.get(web.drawn[i]!);
      if (!slices) broken('Wait for the requested catalogue cell');
      for (let j = 0; j < slices.length; j++) raw.push(slices[j]!);
    }
    raw.sort((a, b) => a.batch.start - b.batch.start || a.first - b.first);

    const coalesced: Slice[] = [];
    for (let i = 0; i < raw.length; i++) {
      const cur = raw[i]!, prev = coalesced.at(-1);
      if (prev && prev.batch === cur.batch && prev.first + prev.count === cur.first) {
        prev.count += cur.count;
      } else {
        coalesced.push({ batch: cur.batch, first: cur.first, count: cur.count });
      }
    }

    const selected: Slice[][] = [];
    let total = 0, room = 0;
    let currentPass: Slice[] | undefined;
    for (let i = 0; i < coalesced.length; i++) {
      const slice = coalesced[i]!;
      let first = slice.first, left = slice.count;
      while (left > 0) {
        if (!room) {
          currentPass = [];
          selected.push(currentPass);
          room = MARKS_PER_PASS;
        }
        const take = Math.min(left, room);
        currentPass!.push({ batch: slice.batch, first, count: take });
        first += take;
        left -= take;
        room -= take;
        total += take;
      }
    }
    this.selectedPasses = selected;
    this.count = total;
    this.revision++;
  }

  private bind(pipe: GPURenderPipeline, camera: GPUBuffer, batch: Batch) {
    const groups = batch.groups ??= new Map();
    let group = groups.get(pipe);
    if (!group) groups.set(pipe, group = this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [
      { binding: 0, resource: { buffer: camera } }, { binding: 2, resource: { buffer: batch.buffer } },
    ] }));
    return group;
  }

  draw(pass: GPURenderPassEncoder, pipe: GPURenderPipeline, camera: GPUBuffer, index: number) {
    if (this.count > this.loaded) broken('Wait for the requested catalogue marks');
    if (camera !== this.camera) {
      for (const batch of this.allBatches) batch.groups = undefined;
      this.camera = camera;
    }
    pass.setPipeline(pipe);
    if (this.selectedPasses) {
      let bound: Batch | undefined, rows = 0;
      for (const { batch, first, count } of this.selectedPasses[index]!) {
        if (batch !== bound) {
          pass.setBindGroup(0, this.bind(pipe, camera, batch));
          bound = batch;
        }
        if (first) pass.draw(4, count, 0, first);
        else pass.draw(4, count);
        rows += count;
      }
      return rows;
    }
    const rows = Math.min(MARKS_PER_PASS, this.count - index * MARKS_PER_PASS);
    let left = rows;
    for (const batch of this.passes[index]!) {
      if (!left) break;
      pass.setBindGroup(0, this.bind(pipe, camera, batch));
      const n = Math.min(batch.count, left);
      pass.draw(4, n);
      left -= n;
    }
    return rows - left;
  }

  sourceOf(buffer: GPUBuffer, instance: number) {
    const entries = this.byBuffer.get(buffer);
    if (!entries) return;
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]!;
      if (instance >= entry.first && instance < entry.first + entry.count)
        return { slot: entry.slot, row: entry.preceding + instance - entry.first };
    }
  }

  *drawn() { for (const pass of this.selectedPasses ?? this.passes.map(batches => batches.map(batch => ({ batch, first: 0, count: batch.count })))) for (const { batch: { buffer }, first, count } of pass) yield { buffer, first, count }; }

  destroy() {
    for (const batch of this.allBatches) batch.buffer.destroy();
    this.passes.length = this.allBatches.length = this.loaded = this.count = 0;
    this.cells.clear();
    this.byBuffer.clear();
    this.pending.length = 0;
    this.selectedPasses = undefined;
    this.camera = undefined;
  }
}
