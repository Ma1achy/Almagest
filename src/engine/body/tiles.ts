import type { PartLayer, TracePart } from './trace-part.gpu';
import { retire } from '../gpu/retired';
import { groundTrace, shortTrace, sortCode, TILE_KINDS, TILE_LIST } from './tile-code';

const listBytes = TILE_LIST * 4;
export function bodyStrips(width: number, height: number, count: number) {
  const across = Math.ceil(width / 8), high = Math.ceil(height / 8);
  const rows = Math.min(Math.ceil(high / count), Math.floor(TILE_LIST / across));
  if (!rows) throw new Error('Split the picture into narrower body strips');
  return { across, high, rows, count: Math.ceil(high / rows) };
}

type Draw = { pipe: GPUComputePipeline; scene: GPUBindGroup; tiles: GPUBindGroup };
type Sort = { pipe: GPUComputePipeline; scene: GPUBindGroup; strips: GPUBindGroup[] };
export class BodyTiles {
  private readonly pipes = new Map<string, GPUComputePipeline>();
  private readonly lists: GPUBuffer;
  private readonly commands: GPUBuffer;
  private readonly strips: GPUBuffer[] = [];
  private empty?: GPUBuffer;
  private clearEmpty = false;
  private layer?: GPUTexture;
  private mirror?: GPUTexture;
  private count = 0;
  private bound?: GPUBindGroup;
  private sort!: Sort;
  private draws!: Draw[];
  private trace?: GPUComputePipeline;

  constructor(private readonly device: GPUDevice, private readonly bare: () => string, private readonly ground: (parts: readonly TracePart[]) => GPUComputePipeline | null | undefined) {
    this.lists = device.createBuffer({ label: 'body tiles', size: TILE_KINDS.length * listBytes, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.UNIFORM });
    this.commands = device.createBuffer({ label: 'body commands', size: TILE_KINDS.length * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST });
  }

  private pipe(label: string, code: () => string, entryPoint = 'body_trace') {
    let pipe = this.pipes.get(label);
    if (!pipe) {
      const module = this.device.createShaderModule({ code: code(), label });
      pipe = this.device.createComputePipeline({ label, layout: 'auto', compute: { module, entryPoint } });
      this.pipes.set(label, pipe);
    }
    return pipe;
  }

  private bind(layer: GPUTexture, mirror: GPUTexture | undefined, layers: readonly PartLayer[], entries: GPUBindGroupEntry[], full: GPUComputePipeline, scene: GPUBindGroup) {
    const parts = layers.map(l => l.part), has = (id: string) => parts.some(p => p.id === id);
    const count = Math.max(8, ...layers.map(l => l.cutInto ?? 0));
    const grid = bodyStrips(layer.width, layer.height, count);
    if (this.layer !== layer || this.mirror !== mirror || this.trace !== full) {
      retire(this.device, this.empty);
      this.empty = this.device.createBuffer({ label: 'empty body tiles', size: 4 * grid.across * grid.high, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      this.clearEmpty = false;
      this.layer = layer; this.mirror = mirror; this.trace = full;
    }
    const group = (p: GPUComputePipeline, index: number, entries: GPUBindGroupEntry[]) =>
      this.device.createBindGroup({ layout: p.getBindGroupLayout(index), entries });
    const bind = (p: GPUComputePipeline, keys: number[]) => group(p, 0, entries.filter(e => keys.includes(e.binding)));
    const bounds = ['rings', 'zodiac', 'sun', 'giant'].filter(has);
    const pipe = this.pipe(['sort bodies', ...bounds].join(' '), () => sortCode(this.bare(), parts), 'sort_body');
    const strips = Array.from({ length: grid.count }, (_, k) => {
      const rows = this.strips[k] ??= this.device.createBuffer({ label: 'body strip', size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      this.device.queue.writeBuffer(rows, 0, new Uint32Array([0, 8 * k * grid.rows, 0, 0]));
      return group(pipe, 1, [rows, this.lists, this.commands, this.empty!].map((buffer, binding) => ({ binding, resource: { buffer } })));
    });
    this.sort = { pipe, scene: bind(pipe, [0, 1, 8, 15, ...has('sun') || has('giant') ? [16] : [], 17, 24]), strips };
    this.draws = TILE_KINDS.map((kind, i) => {
      let p = full, bg = scene;
      if (kind === 'ground' && layers.length) {
        p = this.ground(groundTrace(parts)) ?? full;
        if (p !== full) bg = group(p, 0, entries.filter(e => e.binding !== 19 && e.binding !== 24));
      } else if (kind !== 'all' && kind !== 'ground') {
        p = this.pipe(`body ${kind}${mirror ? ' with water' : ''}`, () => shortTrace(this.bare(), kind, !!mirror));
        bg = bind(p, [0, 5, 6, 7, 25, ...kind === 'clear' ? [] : [1, 2, 3, 4, 15, 16]]);
      }
      const tiles = group(p, 1, [{ binding: 0, resource: { buffer: this.lists, offset: i * listBytes, size: listBytes } }]);
      return { pipe: p, scene: bg, tiles };
    });
    this.count = count; this.bound = scene;
  }

  forget(): void { this.clearEmpty = true; }

  encode(enc: GPUCommandEncoder, layer: GPUTexture, mirror: GPUTexture | undefined, layers: readonly PartLayer[], entries: () => GPUBindGroupEntry[],
    full: GPUComputePipeline, scene: GPUBindGroup, times?: GPUComputePassTimestampWrites, between?: () => void) {
    if (scene !== this.bound || layer !== this.layer || mirror !== this.mirror || full !== this.trace)
      this.bind(layer, mirror, layers, entries(), full, scene);
    if (this.clearEmpty) { enc.clearBuffer(this.empty!); this.clearEmpty = false; }
    const grid = bodyStrips(layer.width, layer.height, this.count);
    const extra = (pipe: GPUComputePipeline) => layers.flatMap(layer => layer.groups?.(pipe) ?? []);
    const ground = this.draws[TILE_KINDS.indexOf('ground')]!.pipe;
    const allGroups = extra(full), groundGroups = ground === full ? allGroups : extra(ground);
    for (let k = 0; k < grid.count; k++) {
      if (k) between?.();
      enc.clearBuffer(this.commands);
      const sort = enc.beginComputePass({ label: 'sort bodies', timestampWrites: times && k === 0 && times.beginningOfPassWriteIndex !== undefined ?
        { querySet: times.querySet, beginningOfPassWriteIndex: times.beginningOfPassWriteIndex } : undefined });
      sort.setPipeline(this.sort.pipe);
      sort.setBindGroup(0, this.sort.scene);
      sort.setBindGroup(1, this.sort.strips[k]!);
      sort.dispatchWorkgroups(grid.across, Math.min(grid.rows, grid.high - k * grid.rows));
      sort.end();
      const pass = enc.beginComputePass({ label: 'body trace', timestampWrites: times && k === grid.count - 1 && times.endOfPassWriteIndex !== undefined ?
        { querySet: times.querySet, endOfPassWriteIndex: times.endOfPassWriteIndex } : undefined });
      this.draws.forEach(({ pipe, scene, tiles }, i) => {
        pass.setPipeline(pipe);
        pass.setBindGroup(0, scene);
        pass.setBindGroup(1, tiles);
        const groups = TILE_KINDS[i] === 'ground' ? groundGroups : TILE_KINDS[i] === 'all' ? allGroups : undefined;
        groups?.forEach((g, j) => pass.setBindGroup(2 + j, g));
        pass.dispatchWorkgroupsIndirect(this.commands, i * 16);
      });
      pass.end();
    }
  }

  destroy() {
    this.empty?.destroy(); this.lists.destroy(); this.commands.destroy();
    for (const rows of this.strips) rows.destroy();
  }
}
