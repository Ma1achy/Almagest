import { Lease } from '../../../../engine/render/gpu/lease.gpu';
import type { SkyBatch } from '../../../../engine/render/picture/sky-work.gpu';
import { ScratchBuffers } from '../../../../engine/render/memory/scratch.gpu';
import { GROUP, nearest, pieceOf, piecesByNeed, type SkyView } from './order';
import { attempt, attemptAsync, failed, succeeded, type Result } from '../../../../core/result';
import { compiled, computePipeline } from '../../../../engine/render/gpu/pipelines.gpu';
import { spanCount, type SheetAt } from '../march/sky';
import { COLUMN, CYCLONE_WORDS, FINE, pageWords, TILE, tileWords } from './pages';
import { INNER, RIM, ACROSS, type Source, type WeatherFault, pageBytes, windowInputs, reaches, mapCodes } from './windows';

type Step = 'inputs' | 'tiles' | 'seen' | 'keep' | 'spread' | 'finish' | 'blocks' | 'empty' | 'wider' | 'join';
const FROM: Record<Step, keyof ReturnType<typeof mapCodes>> = { inputs: 'cloud-window', tiles: 'cloud-columns', seen: 'cloud-finish', keep: 'cloud-finish', spread: 'cloud-finish', finish: 'cloud-finish', blocks: 'cloud-finish', empty: 'cloud-wide', wider: 'cloud-wide', join: 'cloud-wide' };
type Bind = [number, GPUBuffer, number?];
interface PageSlot { store: GPUBuffer; firstWord: number; firstSpan: number }
type Stopped = { kind: 'changed' };
type PageTurn = (step: Step | 'publish') => Promise<Result<SkyBatch, Stopped>>;
export type PageFault = WeatherFault | Stopped
  | { kind: 'pass'; step: Step | 'prepare' | 'publish'; cause: unknown }
  | { kind: 'budget'; columns: number }
  | { kind: 'capacity'; bytes: number; bounds: number }
  | { kind: 'incomplete'; field: 'cyclones' | 'window' };

export class MapMaker {
  private constructor(private readonly d: GPUDevice, private readonly pipes: Record<Step, GPUComputePipeline>) {}
  static async make(d: GPUDevice) {
    const modules = attempt(() => new Map(Object.entries(mapCodes()).map(([label, code]) => [label, d.createShaderModule({ label, code })])),
      cause => ({ kind: 'pipeline', label: 'cloud maps', cause, message: 'Could not create the cloud map shaders.' } as const));
    if (!modules.ok) return modules;
    const keys = Object.keys(FROM) as Step[];
    const all = await compiled(keys.map(entryPoint => computePipeline(d, `cloud maps ${entryPoint}`, { label: `cloud maps ${entryPoint}`, layout: 'auto', compute: { module: modules.value.get(FROM[entryPoint])!, entryPoint } })));
    if (!all.ok) return all;
    return succeeded(new MapMaker(d, Object.fromEntries(keys.map((key, i) => [key, all.value[i]!])) as Record<Step, GPUComputePipeline>));
  }
  async lay(source: Source, sheet: SheetAt, target: PageSlot, view: SkyView, turn: PageTurn, shared?: ScratchBuffers): Promise<Result<void, PageFault>> {
    const device = this.d, usage = GPUBufferUsage, scratch = shared ?? new ScratchBuffers(device);
    const { size } = sheet, bytes = pageBytes(size), bounds = spanCount(size) * 4;
    const start = target.firstWord * 4, span = target.firstSpan * 4;
    if (start < 0 || span < 0 || start + bytes > target.store.size || span + bounds > target.store.size ||
        (start < span + bounds && span < start + bytes) || bytes + bounds > device.limits.maxStorageBufferBindingSize) {
      return failed({ kind: 'capacity', bytes, bounds });
    }
    let step: Step | 'publish' | 'prepare' = 'prepare', fault: PageFault | undefined;
    const lease = new Lease(device, 0, cause => { fault = { kind: 'pass', step, cause }; });
    const room = (size: number, usage: number) => scratch.take('cloud maps', size, usage);
    const put = (data: ArrayBuffer | Float32Array<ArrayBuffer>, flags: number) => {
      const buffer = room(data.byteLength, flags | usage.COPY_DST);
      device.queue.writeBuffer(buffer, 0, data);
      return buffer;
    };
    const checked = async <T>(create: () => T): Promise<Result<T, PageFault>> => {
      const result = lease.scope('cloud maps ' + step, create);
      await lease.settled();
      if (!result.ok) return failed({ kind: 'pass', step, cause: result.error });
      return fault ? failed(fault) : result;
    };
    let stamps: GPUComputePassTimestampWrites | undefined;
    let dispatched = 0;
    const run = async (name: Step | 'publish', encode: (encoder: GPUCommandEncoder, cells: number) => void): Promise<Result<void, PageFault>> => {
      step = name;
      const batch = await turn(name);
      if (!batch.ok) return batch;
      const columns = name === 'tiles' ? batch.value.room(GROUP ** 2, TILE ** 2) : GROUP ** 2;
      if (columns < 1) return failed({ kind: 'budget', columns });
      const sent = await checked(() => {
        const encoder = device.createCommandEncoder({ label: 'cloud maps ' + name });
        stamps = batch.value.begin?.(encoder);
        encode(encoder, columns);
        batch.value.resolve?.(encoder);
        device.queue.submit([encoder.finish()]);
      });
      if (!sent.ok) return sent;
      return attemptAsync(async () => {
        await device.queue.onSubmittedWorkDone();
        await batch.value.measured?.(dispatched);
      }, cause => ({ kind: 'pass', step: name, cause } as const));
    };
    const dispatch = (encoder: GPUCommandEncoder, name: Step, buffers: Bind[], x: number, y = x) => {
      const pipe = this.pipes[name], pass = encoder.beginComputePass({ label: 'cloud maps ' + name, timestampWrites: stamps });
      const entries = buffers.map(([binding, buffer, size]) => ({ binding, resource: { buffer, size } }));
      pass.setPipeline(pipe);
      pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries }));
      dispatched = x * y * GROUP ** 2;
      pass.dispatchWorkgroups(x, y);
      pass.end();
    };
    const compute = (name: Step, buffers: Bind[], x: number, y = x) =>
      run(name, encoder => dispatch(encoder, name, buffers, x, y));
    const lay = async (): Promise<Result<void, PageFault>> => {
      const storage = usage.STORAGE, uniform = usage.UNIFORM, texels = ACROSS ** 2;
      const { radiusKm, hours } = source;
      const prepared = await checked(() => ({
        page: put(pageWords({ ...sheet, radiusKm, hours, grown: source.grown }), uniform),
        fine: room(texels * FINE * 4, storage), land: room(texels * 16, storage),
        cols: room(texels * COLUMN * 4, storage), has: room(texels * 8, storage),
        raw: room(bounds, storage),
        tables: [0, 1, 2].map(level => put(Uint32Array.of(size, 0, target.firstSpan, level).buffer, uniform)),
      }));
      if (!prepared.ok) return prepared;
      const { page, fine, land, cols, has, raw, tables } = prepared.value;
      const blocks = spanCount(size) / 8;
      const empty = await compute('empty', [[0, tables[0]!], [1, raw]], Math.ceil(Math.min(blocks, 4096) / 64), Math.ceil(blocks / 4096));
      if (!empty.ok) return empty;
      for (const [index, window] of nearest(sheet, radiusKm, view).entries()) {
        step = 'prepare';
        const from = scratch.mark, x = window.x - RIM, y = window.y - RIM;
        const { f, l, data } = windowInputs(sheet, source, x, y, ACROSS);
        const here = await source.cut(f, l);
        if (!here.ok) return here;
        if (here.value.fine.length !== f.w * f.h * FINE || here.value.land.length !== l.w * l.h * 2) {
          return failed({ kind: 'incomplete', field: 'window' });
        }
        let cyclones = new Float32Array(CYCLONE_WORDS);
        if (source.storms.some(storm => reaches(storm, sheet, radiusKm, x, y))) {
          const storm = await source.stormy(sheet, x, y, ACROSS);
          if (!storm.ok) return storm;
          cyclones = storm.value.cyclones;
          if (cyclones.length !== texels * CYCLONE_WORDS) return failed({ kind: 'incomplete', field: 'cyclones' });
        }
        const uploaded = await checked(() => ({
          win: put(data, uniform), fineMap: put(here.value.fine, storage), landMap: put(here.value.land, storage),
          cyclone: put(cyclones, storage), tile: put(Uint32Array.of(window.x, window.y, ACROSS, target.firstWord, 0, 0, 0, 0).buffer, uniform),
        }));
        if (!uploaded.ok) return uploaded;
        const { win, fineMap, landMap, cyclone, tile } = uploaded.value, groups = ACROSS / GROUP;
        const inputs = await compute('inputs', [[0, page], [1, win], [2, fineMap], [3, landMap], [4, fine], [5, land]], groups);
        if (!inputs.ok) return inputs;
        for (const piece of piecesByNeed(sheet, radiusKm, view, window, index === 0)) {
          const width = Math.ceil(piece.w / GROUP), height = Math.ceil(piece.h / GROUP);
          let first = 0;
          while (first < width * height * GROUP ** 2) {
            const mark = scratch.mark;
            const result = await run('tiles', (encoder, room) => {
              const part = pieceOf(first, width, height, room);
              const origin = put(tileWords(x, y, ACROSS, piece.x + part.x, piece.y + part.y, part.side), uniform);
              dispatch(encoder, 'tiles', [[0, page], [1, fine], [2, land], [3, cols], [6, origin], [7, cyclone, cyclones.byteLength]], part.across, part.down);
              dispatched = part.count;
              first += dispatched;
            });
            if (!result.ok) return result;
            scratch.rewind(mark);
          }
        }
        const all: Bind[] = [[0, page], [1, tile], [2, cols], [3, has]];
        const seen = await compute('seen', all, groups);
        if (!seen.ok) return seen;
        for (let k = 0; k < RIM - 1; k++) {
          const keep = await compute('keep', [[1, tile], [3, has]], groups);
          if (!keep.ok) return keep;
          const spread = await compute('spread', all, groups);
          if (!spread.ok) return spread;
        }
        const finish = await compute('finish', [[0, page], [1, tile], [2, cols], [4, target.store]], INNER / GROUP);
        if (!finish.ok) return finish;
        const bounded = await compute('blocks', [[0, page], [1, tile], [4, target.store], [5, raw]], Math.ceil(INNER / 32));
        if (!bounded.ok) return bounded;
        scratch.rewind(from);
      }
      for (const name of ['wider', 'join'] as const) {
        for (let level = name === 'wider' ? 1 : 0; level < tables.length; level++) {
          const binds: Bind[] = [[0, tables[level]!], [1, raw]];
          if (name === 'join') binds.push([2, target.store]);
          const result = await compute(name, binds, Math.ceil((Math.floor(size / (8 << 2 * level)) + 1) / GROUP));
          if (!result.ok) return result;
        }
      }
      const published = await turn('publish');
      return published.ok ? succeeded(undefined) : published;
    };
    try {
      const result = await attemptAsync(lay, cause => ({ kind: 'pass', step, cause } as const));
      return result.ok ? result.value : result;
    } finally { if (shared) scratch.rewind(0); else scratch.clear(); }
  }
}
