import { heard, noteFault } from '../../../../core/spawn';
/** The old sea's foam (makers/sea/core/src/foam.rs) on the chip: pages of the last eleven seconds of breaking round the eye, made anew after a jump and carried on while the clock runs. Metres on the plane of the waves. */
import { computePipeline } from '../../../../engine/gpu/pipelines.gpu';
import type { SeaRender } from '../../sea/pass.gpu';
import { FOAM_CELLS, FOAM_PAGES, frothCode, AT_ONCE, FoamClock } from './levels';

/** Bytes of one step of one page in the buffer of steps: eight numbers, then the moment. */
const ROW = 256, MOST = (AT_ONCE + 1) * FOAM_PAGES + 1;
export class LivingFoam {
  readonly clock = new FoamClock(); bytes = 0;
  private readonly kept: GPUBuffer[] = []; private readonly given: GPUBuffer; private readonly rows: GPUBuffer; private groups: GPUBindGroup[] = []; private pipe: GPUComputePipeline | null = null; private gone = false; private readonly data = new Float32Array(MOST * ROW / 4);
  constructor(private readonly device: GPUDevice, private readonly sea: SeaRender, private readonly sg: number, ready: () => void) {
    const n = FOAM_CELLS, B = GPUBufferUsage, buf = (label: string, size: number, usage: number) => { this.bytes += size; return device.createBuffer({ label, size, usage }); };
    for (let i = 0; i < 2; i++) this.kept.push(buf('sea foam kept', FOAM_PAGES * n * n * 8, B.STORAGE)); this.given = buf('sea foam given', FOAM_PAGES * n * n * 8, B.STORAGE | B.COPY_SRC); this.rows = buf('sea foam steps', MOST * ROW, B.UNIFORM | B.COPY_DST | B.COPY_SRC);
    const C = GPUShaderStage.COMPUTE, own = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'storage' } }, { binding: 1, visibility: C, buffer: { type: 'storage' } }, { binding: 2, visibility: C, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 32 } }] });
    this.groups = this.kept.map(b => device.createBindGroup({ layout: own, entries: [{ binding: 0, resource: { buffer: b } }, { binding: 1, resource: { buffer: this.given } }, { binding: 2, resource: { buffer: this.rows, size: 32 } }] }));
    heard(computePipeline(device, 'sea froth', { label: 'sea froth', layout: device.createPipelineLayout({ bindGroupLayouts: [...sea.reading.layouts, own] }), compute: { module: device.createShaderModule({ label: 'sea froth', code: frothCode() }), entryPoint: 'grow' } })
      .then(result => {
        if (this.gone) return;
        if (result.ok) this.pipe = result.value;
        else noteFault(result.error.message);
        ready();
      }), 'The foam of the sea cannot be drawn');
  }
  get here() { return !!this.pipe; }
  encode(enc: GPUCommandEncoder, now: number, between?: () => void): void {
    const steps = this.pipe ? this.clock.steps() : []; if (!steps.length) return;
    const f = this.data, put = (row: number, v: readonly number[]) => f.set(v, row * ROW / 4); let row = 0;
    for (const s of steps) for (let k = 0; k < s.pages.length; k++) put(row++, [s.dt, Number(s.first), this.sg, FOAM_CELLS, ...s.pages[k]!, k, s.seconds]); put(row, [0, 0, 0, 0, 0, 0, 0, 0, now]);
    this.device.queue.writeBuffer(this.rows, 0, f, 0, (row + 1) * ROW / 4); let at = 0, there = now;
    const go = (seconds: number, r: number) => { if (seconds !== there) { this.sea.moment(enc, this.rows, r * ROW + 32); there = seconds; } };
    for (const s of steps) {
      go(s.seconds, at);
      for (let k = 0; k < s.pages.length; k++) { const c = enc.beginComputePass({ label: 'sea froth' }); c.setPipeline(this.pipe!); this.sea.reading.groups.forEach((g, i) => c.setBindGroup(i, g)); c.setBindGroup(2, this.groups[s.slot]!, [(at + k) * ROW]); c.dispatchWorkgroups(FOAM_CELLS / 8, FOAM_CELLS / 8); c.end(); }
      at += s.pages.length; if (s.show) this.hand(enc, s.pages.length); between?.();
    }
    go(now, row);
  }
  private hand(enc: GPUCommandEncoder, pages: number): void {
    const n = FOAM_CELLS; for (let k = 0; k < pages; k++) for (let q = 0; q < 4; q++) enc.copyBufferToTexture({ buffer: this.given, offset: 8 * (k * n * n + (q >> 1) * 256 * n + (q & 1) * 256), bytesPerRow: 8 * n, rowsPerImage: 256 }, { texture: this.sea.tiles.tiles, origin: [0, 0, this.sea.spare + 4 * k + q] }, [256, 256, 1]);
  }
  destroy(): void { this.gone = true; for (const b of [...this.kept, this.given, this.rows]) b.destroy(); }
}
