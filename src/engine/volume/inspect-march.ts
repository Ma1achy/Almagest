import { computePipeline } from '../gpu/pipelines';
import { VT_STATS_BYTES } from './bindings';
import { heatCode } from './heat-shaders';
import { EVENT_WORDS, HEADER_WORDS, KERNEL, RAY_WORDS, eventsOf, type MarchRows } from './ray-record';
import type { MarchKernels } from './dust-volume';

export interface MarchRequest {
  pixel?: readonly [number, number];
  timing?: boolean;
}
interface Replay {
  device: GPUDevice;
  width: number;
  bandHeight: number;
  stripeRows: number;
  height: number;
  scale: number;
  screen: readonly [number, number];
  code: string;
  layouts: GPUBindGroupLayout[];
  entries: Record<keyof MarchKernels, string>;
  outputs(views: GPUTextureView[]): GPUBindGroup;
  tree(buffer: GPUBuffer): GPUBindGroup;
  current(): boolean;
  marchRows(pass: GPUComputePassEncoder, bg: GPUBindGroup, first: number, rows: number, pipes: Partial<MarchKernels> | undefined, tree: GPUBindGroup, only?: number): void;
  frame: GPUBindGroup;
}

const variants = new WeakMap<GPUBindGroupLayout, Map<string, Promise<MarchKernels>>>();
function counted(r: Replay) {
  const key = r.layouts[0]!;
  let all = variants.get(key);
  if (!all) variants.set(key, all = new Map());
  let made = all.get(r.code);
  if (!made) {
    const d = r.device, module = d.createShaderModule({ label: 'dust march', code: heatCode(r.code) });
    const layout = d.createPipelineLayout({ bindGroupLayouts: r.layouts });
    made = Promise.all(Object.entries(r.entries).map(async ([name, entryPoint]) => {
      const label = 'inspect ' + entryPoint;
      return [name, await computePipeline(d, label, { layout, label, compute: { module, entryPoint } })];
    })).then(pipes => Object.fromEntries(pipes) as MarchKernels);
    all.set(r.code, made);
  }
  return made;
}

export function rayPosition(request: MarchRequest, screen: readonly [number, number], scale: number) {
  if (!request.pixel) return null;
  const [x, y] = request.pixel;
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || x < 0 || y < 0 || x >= screen[0] || y >= screen[1]) {
    throw new RangeError(`Choose a pixel inside ${screen[0]} × ${screen[1]}`);
  }
  return [Math.floor((x + .5) * scale / 2), Math.floor((y + .5) * scale / 2)] as const;
}

export function elapsedMs(start: bigint, end: bigint) {
  return start > 0n && end >= start ? Number(end - start) / 1e6 : null;
}

// source: encodeUnits, ksMarch and ks_tail. Preserve the shared fade ray even for a single timed row pair.
export function* bands(height: number, bandHeight: number, stripeRows: number, timed: boolean) {
  for (let start = 0; start < height; start += bandHeight) {
    const end = Math.min(height, start + bandHeight);
    for (let stripe = start; stripe < end; stripe += stripeRows) {
      for (let first = stripe; first < Math.min(end, stripe + stripeRows); first += 8) {
        const last = Math.min(end, stripe + stripeRows, first + 8);
        const centre = Math.min(last - 1, first + Math.ceil((last - first) / 2));
        for (let y = first; y < last; y += timed ? 2 : 8) {
          yield { y, rows: Math.min(last - y, timed ? 2 : 8), centre };
        }
      }
    }
  }
}

export async function inspectMarch(r: Replay, request: MarchRequest) {
  const { device: d, width, height, screen, scale } = r;
  const pixel = rayPosition(request, screen, scale);
  const timed = !!request.timing && d.features.has('timestamp-query');
  const stripes = [...bands(height, r.bandHeight, r.stripeRows, timed)]
    .filter(({ y, rows }) => !pixel || (pixel[1] >= y && pixel[1] < y + rows));
  if (!stripes.length) throw new RangeError('Choose a pixel inside the march');
  const firstRow = stripes[0]!.y, last = stripes.at(-1)!.y + stripes.at(-1)!.rows;
  const pipes = await counted(r);
  const check = () => { if (!r.current()) throw new RangeError('The view changed during the reading. Ask again at rest.'); };
  check();
  const words = new Uint32Array((last - firstRow) * width * RAY_WORDS);
  const data: MarchRows = { width, height: last - firstRow, firstRow, words, times: [] };
  const room = HEADER_WORDS + (timed ? 2 : 8) * width * RAY_WORDS;
  // source: VT_MAX_SPANS, one span, four nodes and room for their reads. Longer logs report truncation.
  const bytes = VT_STATS_BYTES + 4 * (room + (pixel ? 4096 * 8 * EVENT_WORDS : 0));
  const owned: { destroy(): void }[] = [];
  function keep<T extends { destroy(): void }>(thing: T) { owned.push(thing); return thing; }
  try {
    const use = GPUBufferUsage;
    const stats = keep(d.createBuffer({ label: 'march inspection', size: bytes, usage: use.STORAGE | use.COPY_SRC | use.COPY_DST }));
    const tree = r.tree(stats);
    const read = keep(d.createBuffer({ label: 'march readings', size: bytes + 64, usage: use.MAP_READ | use.COPY_DST }));
    const stamps = timed ? keep(d.createQuerySet({ type: 'timestamp', count: 8 })) : undefined;
    const clock = timed ? keep(d.createBuffer({ size: 64, usage: use.QUERY_RESOLVE | use.COPY_SRC })) : undefined;
    const scratch = timed ? keep(d.createTexture({ label: 'timed march', size: [width, height, 3],
      format: 'rgba32float', usage: GPUTextureUsage.STORAGE_BINDING })) : undefined;
    const bg = scratch ? r.outputs(Array.from({ length: scratch.depthOrArrayLayers }, (_, baseArrayLayer) =>
      scratch.createView({ dimension: '2d', baseArrayLayer, arrayLayerCount: 1 }))) : r.frame;
    for (const { y, rows, centre } of stripes) {
      check();
      d.queue.writeBuffer(stats, VT_STATS_BYTES, Uint32Array.of(pixel?.[0] ?? -1, pixel?.[1] ?? -1, y, room, 0, 0, 0, 0, centre, 0));
      const enc = d.createCommandEncoder({ label: 'inspect dust march' });
      enc.clearBuffer(stats, VT_STATS_BYTES + HEADER_WORDS * 4);
      const pass = enc.beginComputePass({ label: 'march readings' });
      r.marchRows(pass, bg, y, rows, pipes, tree);
      pass.end();
      if (stamps && clock) {
        for (let i = 0; i < 4; i++) {
          const p = enc.beginComputePass({ label: KERNEL[i + 1], timestampWrites: {
            querySet: stamps, beginningOfPassWriteIndex: 2 * i, endOfPassWriteIndex: 2 * i + 1,
          } });
          r.marchRows(p, bg, y, rows, undefined, tree, i + 1);
          p.end();
        }
        enc.resolveQuerySet(stamps, 0, 8, clock, 0);
        enc.copyBufferToBuffer(clock, 0, read, bytes, 64);
      }
      enc.copyBufferToBuffer(stats, 0, read, 0, bytes);
      d.queue.submit([enc.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      check();
      const raw = read.getMappedRange();
      words.set(new Uint32Array(raw, VT_STATS_BYTES + HEADER_WORDS * 4, width * rows * RAY_WORDS), (y - firstRow) * width * RAY_WORDS);
      if (stamps) {
        const times = new BigUint64Array(raw, bytes, 8);
        for (let i = 0; i < 4; i++) data.times.push({ firstRow: y, kernel: KERNEL[i + 1]!, ms: elapsedMs(times[2 * i]!, times[2 * i + 1]!) });
      }
      if (pixel) {
        const header = new Uint32Array(raw, VT_STATS_BYTES, HEADER_WORDS);
        const direction = [...new Float32Array(raw, VT_STATS_BYTES + 20, 3)];
        const events = new Uint32Array(raw, VT_STATS_BYTES + 4 * room, (bytes - VT_STATS_BYTES) / 4 - room);
        return { ...data, pixel, direction, ...eventsOf(events, header[4]!) };
      }
      read.unmap();
    }
    return { ...data, pixel: null };
  } finally { for (const item of owned) item.destroy(); }
}
