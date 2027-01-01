import type { PageRun } from '../../ground/draws';
import { attempt, failed, succeeded, type Result } from '../../../../core/result';
import type { FlatFrame } from '../../frame/hosts';
import { uploadRows } from '../../debug-picture/rows/upload.gpu';
import { deviceFault, type MatterFault } from './binding.gpu';
import { RELIEF_WORDS } from '../../ground/relief';
import { SOIL_WORDS } from './soil';
import { packSunlight, type LitGround } from './sunlight';

export class SurfacePages {
  private pages?: GPUBuffer;
  private light?: GPUBuffer;
  private relief?: GPUBuffer;
  get reliefBinding() { return { binding: 10, resource: { buffer: this.relief! } }; }
  private last?: Uint32Array;
  private groups: LitGround[] = [];
  revision = 0;
  constructor(private readonly device: GPUDevice) {}

  get bytes() { return (this.relief?.size ?? 0) + (this.pages?.size ?? 0) + (this.light?.size ?? 0); }
  get buffer() { return this.pages!; }
  get bindings() {
    return [{ binding: 8, resource: { buffer: this.pages! } }, { binding: 9, resource: { buffer: this.light! } }];
  }

  prepare(frame: FlatFrame, groups: LitGround[], limitBytes: number): Result<number, MatterFault> {
    const { device } = this, { soil, relief } = frame.scene;
    const light = packSunlight(groups, frame.reading!.soil?.batches.length ?? 0, frame.surface!, frame.material!);
    const detailBytes = Math.max(4 * RELIEF_WORDS, relief.bytes);
    const size = Math.max(4 * SOIL_WORDS, soil.bytes), bytes = Math.max(size, detailBytes, light.byteLength);
    if (bytes > limitBytes) return failed({ kind: 'matter-limit', bytes, limitBytes });
    this.groups = groups;
    const written = attempt(() => {
      const usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST;
      const fresh = !this.pages || this.pages.size < size;
      if (fresh) {
        const next = device.createBuffer({ label: 'Ground pages', size, usage });
        this.pages?.destroy();
        this.pages = next;
      }
      let sent = uploadRows(soil, device.queue, this.pages!, fresh);
      const changed = !this.relief || this.relief.size < detailBytes;
      if (changed) {
        const next = device.createBuffer({ label: 'Ground relief', size: detailBytes, usage });
        this.relief?.destroy();
        this.relief = next;
      }
      sent += uploadRows(relief, device.queue, this.relief!, changed);
      if (!this.light || this.light.size < light.byteLength) {
        const next = device.createBuffer({ label: 'Surface sunlight', size: Math.max(16, light.byteLength), usage });
        this.light?.destroy();
        this.light = next;
        this.last = undefined;
      }
      const words = new Uint32Array(light.buffer);
      if (words.length && (this.last?.length !== words.length || words.some((word, i) => word !== this.last![i]))) {
        device.queue.writeBuffer(this.light, 0, light);
        this.last = words;
        sent++;
      }
      if (sent) this.revision++;
    }, deviceFault);
    if (!written.ok) return written;
    let count = 0;
    for (const { batch } of groups) for (const range of batch.ranges) count += range.count / 3;
    return succeeded(count);
  }

  drawSky(pass: GPURenderPassEncoder) {
    for (const { index, sky } of this.groups) if (sky.angles) pass.draw(3, 1, 0, 0x40000000 + index);
  }

  drawSoil(pass: GPURenderPassEncoder, runs?: readonly PageRun[]) {
    const draw = (batch: PageRun) => pass.draw(batch.vertices, batch.pages, 0, 0x80000000 + batch.firstPage);
    if (runs) runs.forEach(draw);
    else for (const { batch } of this.groups) draw(batch);
  }

  draw(pass: GPURenderPassEncoder, debug: boolean) {
    if (!debug) this.drawSky(pass);
    this.drawSoil(pass);
  }

  destroy() {
    this.pages?.destroy();
    this.relief?.destroy();
    this.light?.destroy();
  }
}
