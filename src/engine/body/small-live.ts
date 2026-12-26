/**
 * A picture of the small world that is not a page: worked out for the view ray by ray, and gathered while the eye stands still. The inside of a cell (kinds/small/cell.wgsl) and a bed of sand
 * (kinds/small/sand.wgsl) are two of these: each brings its text and what lies about the eye; strips, passes and the picture among the sheets are the same for all.
 */
import { computePipeline } from '../gpu/pipelines';
import { retire } from '../gpu/retired';

export interface LiveKind {
  label: string; /** Text with the three entry points. Bindings: 0 the view, 1 to 3 what lies about the eye, 4 the light gathered, 5 the sheet, 6 four numbers for the exposure. */ code: string; light: string; levels?: string; show: string;
  /** Pictures gathered side by side in one buffer. */ sums: number; /** Most pixels across, samples a pixel, strips a frame and rows of each: between two strips the submit may be cut. */ wide: number; paths: number; strips: number; rows: number;
  /** Floats of the view. */ floats: number;
}
type Three = readonly [GPUBuffer, GPUBuffer, GPUBuffer];
export class Live {
  private readonly view: GPUBuffer[]; private pipes: { light: GPUComputePipeline; levels?: GPUComputePipeline; show: GPUComputePipeline } | null = null; private sum: GPUBuffer | null = null; private readonly levels: GPUBuffer; private about: Three | null = null;
  private groups: { light: GPUBindGroup[]; levels?: GPUBindGroup; show: GPUBindGroup } | null = null; private now = ''; private passes = 0; private row = 0; private steps = 0; private wanted = false; private size: [number, number] = [1, 1];
  /** What was laid about the eye last. */ holds = '';
  constructor(private readonly device: GPUDevice, private readonly sheets: GPUTexture, private readonly layer: number, private readonly kind: LiveKind, private readonly ready: () => void) {
    this.view = Array.from({ length: kind.strips }, () => device.createBuffer({ label: `${kind.label}, view`, size: 4 * kind.floats, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
    this.levels = device.createBuffer({ label: `${kind.label}, exposure`, size: 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    const module = device.createShaderModule({ label: kind.label, code: kind.code }), of = (entryPoint: string) => computePipeline(device, entryPoint, { label: entryPoint, layout: 'auto', compute: { module, entryPoint } });
    Promise.all([of(kind.light), of(kind.show), kind.levels ? of(kind.levels) : undefined]).then(([light, show, levels]) => { this.pipes = { light, show, levels }; ready(); }, (e: unknown) => console.error(`${kind.label} cannot be drawn.`, e));
  }
  get any() { return this.wanted || this.steps > 0; }
  get waits() { return this.passes < this.kind.paths + 1; }
  rest(): void { this.wanted = false; }
  /** What lies about the eye, by a name: laid anew only when that is another. */
  fill(holds: string, data: readonly [ArrayBufferView<ArrayBuffer>, ArrayBufferView<ArrayBuffer>, ArrayBufferView<ArrayBuffer>]): void {
    if (this.holds === holds) return;
    if (this.about) retire(this.device, ...this.about);
    this.about = data.map((d, i) => { const b = this.device.createBuffer({ label: `${this.kind.label}, ${i + 1}`, size: Math.max(16, d.byteLength), usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); this.device.queue.writeBuffer(b, 0, d); return b; }) as unknown as Three;
    this.holds = holds; this.groups = null; this.now = '';
  }
  /** `key`: all the picture depends on; `rows`: the view for the strip that begins at `first`. Returns the picture's size. */
  see(key: string, f: { width: number; height: number }, most: number, rows: (at: { size: [number, number]; pass: number; block: number; first: number }) => Float32Array<ArrayBuffer>): [number, number] {
    const k = Math.min(1, this.kind.wide / f.width, most / f.height), size: [number, number] = [Math.max(1, Math.round(f.width * k)), Math.max(1, Math.round(f.height * k))];
    this.wanted = !!this.about && !!this.pipes;
    const now = `${key}|${size}`;
    if (now !== this.now) { this.now = now; this.passes = this.row = this.steps = 0; }
    if (size[0] !== this.size[0] || size[1] !== this.size[1] || !this.sum) { retire(this.device, this.sum); this.size = size; this.sum = this.device.createBuffer({ label: `${this.kind.label}, light`, size: 16 * this.kind.sums * size[0] * size[1], usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); this.groups = null; }
    if (!this.wanted) return size;
    const block = this.passes === 0 ? 4 : 1; this.view.forEach((b, i) => this.device.queue.writeBuffer(b, 0, rows({ size, pass: this.passes, block, first: this.row + i * this.kind.rows * block })));
    return size;
  }
  encode(enc: GPUCommandEncoder, between?: () => void): void {
    if (!this.wanted || !this.waits) return;
    const P = this.pipes!, d = this.device, entry = (binding: number, buffer: GPUBuffer) => ({ binding, resource: { buffer } }), group = (p: GPUComputePipeline, entries: GPUBindGroupEntry[]) => d.createBindGroup({ layout: p.getBindGroupLayout(0), entries }), exposed = P.levels ? [entry(6, this.levels)] : [];
    this.groups ??= { light: this.view.map(v => group(P.light, [entry(0, v), ...this.about!.map((b, i) => entry(1 + i, b)), entry(4, this.sum!)])), levels: P.levels && group(P.levels, [entry(0, this.view[0]!), entry(4, this.sum!), entry(6, this.levels)]),
      show: group(P.show, [entry(0, this.view[0]!), entry(4, this.sum!), { binding: 5, resource: this.sheets.createView({ dimension: '2d', baseArrayLayer: this.layer, arrayLayerCount: 1 }) }, ...exposed]) };
    if (!this.steps) enc.clearBuffer(this.sum!);
    const block = this.passes ? 1 : 4, { rows, strips, label } = this.kind;
    for (let i = 0; i < strips && this.row < this.size[1]; i++, this.row += rows * block) {
      if (i) between?.();
      const p = enc.beginComputePass({ label: `${label}, light` }); p.setPipeline(P.light); p.setBindGroup(0, this.groups.light[i]!); p.dispatchWorkgroups(Math.ceil(this.size[0] / block / 8), rows / 8); p.end();
    }
    const p = enc.beginComputePass({ label: `${label}, shown` }); if (P.levels) { p.setPipeline(P.levels); p.setBindGroup(0, this.groups.levels!); p.dispatchWorkgroups(1); }
    p.setPipeline(P.show); p.setBindGroup(0, this.groups.show); p.dispatchWorkgroups(Math.ceil(this.size[0] / 8), Math.ceil(this.size[1] / 8)); p.end();
    this.steps++;
    if (this.row >= this.size[1]) { this.row = 0; this.passes++; }
    if (this.waits) this.ready();
  }
  destroy(): void { for (const b of [...this.view, this.levels, this.sum, ...this.about ?? []]) b?.destroy(); }
}
