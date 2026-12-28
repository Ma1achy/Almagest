import { succeeded } from '../../../../core/result';
import { compiled, computePipeline } from '../../../../engine/render/gpu/pipelines.gpu';
import { spanCount, type SheetAt } from '../march/sky';
import { COLUMN, FINE, pageWords, TILE } from './pages';
import { INNER, RIM, ACROSS, type Source, windowOf, reaches, mapCodes } from './windows';

type Step = 'inputs' | 'tiles' | 'seen' | 'keep' | 'spread' | 'finish' | 'blocks' | 'empty' | 'wider' | 'join';
const FROM: Record<Step, keyof ReturnType<typeof mapCodes>> = { inputs: 'cloud-window', tiles: 'cloud-columns', seen: 'cloud-finish', keep: 'cloud-finish', spread: 'cloud-finish', finish: 'cloud-finish', blocks: 'cloud-finish', empty: 'cloud-wide', wider: 'cloud-wide', join: 'cloud-wide' };
export class MapMaker {
  private constructor(private readonly d: GPUDevice, private readonly pipes: Record<Step, GPUComputePipeline>) {}
  static async make(d: GPUDevice) {
    const codes = mapCodes(), modules = new Map(Object.entries(codes).map(([label, code]) => [label, d.createShaderModule({ label, code })]));
    const keys = Object.keys(FROM) as Step[];
    const all = await compiled(keys.map(entryPoint => computePipeline(d, `cloud maps ${entryPoint}`, { label: `cloud maps ${entryPoint}`, layout: 'auto', compute: { module: modules.get(FROM[entryPoint])!, entryPoint } })));
    if (!all.ok) return all;
    return succeeded(new MapMaker(d, Object.fromEntries(keys.map((key, i) => [key, all.value[i]!])) as Record<Step, GPUComputePipeline>));
  }
  async lay(m: Source, s: SheetAt, words: readonly GPUBuffer[], firstWord: number, spans: GPUBuffer, firstSpan: number, rest: () => Promise<void> = async () => {}): Promise<void> {
    const d = this.d, U = GPUBufferUsage, own: GPUBuffer[] = [], room = (size: number, usage: number) => { const b = d.createBuffer({ label: 'cloud maps', size, usage }); own.push(b); return b; };
    const put = (data: ArrayBuffer | Float32Array<ArrayBuffer>, usage: number) => { const b = room(data.byteLength, usage | U.COPY_DST); d.queue.writeBuffer(b, 0, data); return b; };
    const run = async (step: Step, binds: [number, GPUBuffer][], x: number, y = x) => {
      const p = this.pipes[step], enc = d.createCommandEncoder({ label: `cloud maps ${step}` }), pass = enc.beginComputePass({ label: `cloud maps ${step}` }); pass.setPipeline(p);
      pass.setBindGroup(0, d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: binds.map(([binding, buffer]) => ({ binding, resource: { buffer } })) })); pass.dispatchWorkgroups(x, y); pass.end(); d.queue.submit([enc.finish()]); await rest();
    };
    try {
      const page = put(pageWords({ c: s.c, half: s.half, size: s.size, radiusKm: m.radiusKm, hours: m.hours }), U.UNIFORM), texels = ACROSS * ACROSS, S = U.STORAGE;
      const fine = room(texels * FINE * 4, S), land = room(texels * 16, S), cols = room(texels * COLUMN * 4, S | U.COPY_DST), has = room(texels * 4, S), raw = room(spanCount(s.size) * 4, S), table = (level: number) => put(new Uint32Array([s.size, 0, firstSpan, level]).buffer, U.UNIFORM);
      const blocks = spanCount(s.size) / 8; await run('empty', [[0, table(0)], [1, raw]], Math.ceil(Math.min(blocks, 4096) / 64), Math.ceil(blocks / 4096));
      for (let y = 0; y < s.size; y += INNER) for (let x = 0; x < s.size; x += INNER) {
        const f = windowOf(s, m.radiusKm, x - RIM, y - RIM, ACROSS, m.fineWide, 3), l = windowOf(s, m.radiusKm, x - RIM, y - RIM, ACROSS, m.landWide, 2, 50), w = new ArrayBuffer(64), i = new Int32Array(w); i.set([x - RIM, y - RIM, ACROSS, 0, f.x, f.y, f.w, f.h, l.x, l.y, l.w, l.h]); new Float32Array(w).set([m.fineWide, m.landWide, 0, 0], 12);
        const from = own.length, win = put(w, U.UNIFORM), here = await m.cut(f, l), fineMap = put(here.fine, S), landMap = put(here.land, S);
        await run('inputs', [[0, page], [1, win], [2, fineMap], [3, landMap], [4, fine], [5, land]], ACROSS / 8);
        for (let b = 0; b < ACROSS; b += TILE) for (let a = 0; a < ACROSS; a += TILE) await run('tiles', [[0, page], [1, fine], [2, land], [3, cols], [6, put(new Int32Array([x - RIM, y - RIM, ACROSS, a | b << 16]).buffer, U.UNIFORM)]], TILE / 8);
        if (m.stormy && m.storms?.some(q => reaches(q, s, m.radiusKm, x - RIM, y - RIM))) { const w = await m.stormy(s, x - RIM, y - RIM, ACROSS); let from_ = 0; for (const [first, n] of w.runs) { d.queue.writeBuffer(cols, 4 * COLUMN * first, w.columns, COLUMN * from_, COLUMN * n); from_ += n; } }
        const tile = put(new Uint32Array([x, y, ACROSS, firstWord, 0, 0, 0, 0]).buffer, U.UNIFORM), all: [number, GPUBuffer][] = [[0, page], [1, tile], [2, cols], [3, has]], g = ACROSS / 8; await run('seen', all, g);
        for (let k = 0; k < 3; k++) { await run('keep', [[1, tile], [3, has]], g); await run('spread', all, g); }
        await run('finish', [[0, page], [1, tile], [2, cols], [4, words[0]!], [6, words[1]!], [7, words[2]!]], INNER / 8); await run('blocks', [[0, page], [1, tile], [2, cols], [5, raw]], Math.ceil(INNER / 32));
        for (const b of own.splice(from)) b.destroy();
      }
      for (const l of [1, 2]) await run('wider', [[0, table(l)], [1, raw]], Math.ceil((Math.floor(s.size / (8 << 2 * l)) + 1) / 8));
      for (const l of [0, 1, 2]) await run('join', [[0, table(l)], [1, raw], [2, spans]], Math.ceil((Math.floor(s.size / (8 << 2 * l)) + 1) / 8));
    } finally { for (const b of own) b.destroy(); }
  }
}
