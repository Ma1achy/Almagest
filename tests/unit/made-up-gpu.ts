import { createHash } from 'node:crypto';
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js';

/**
 * A graphics device made up of bookkeeping. It draws nothing. Every buffer and
 * texture knows what went into it: bytes written by the host as they are, and
 * for a dispatch a digest of the entry point, its size and all that it could
 * read. Two resources with one digest were made the same way from the same
 * numbers, whatever came before. Time passes only by the work's cost.
 */
interface Thing { label: string; size: number; bytes?: Uint8Array; made: Map<string, string> }
export interface Slice { entry: string; groups: number[]; job: Uint32Array | null }

const sha = (...parts: (string | Uint8Array)[]) => { const h = createHash('sha1'); for (const p of parts) h.update(p).update('|'); return h.digest('hex'); };

// The browser's flag names, which node lacks: no flag matters here.
for (const name of ['GPUBufferUsage', 'GPUTextureUsage', 'GPUShaderStage', 'GPUMapMode']) (globalThis as Record<string, unknown>)[name] ??= new Proxy({}, { get: () => 0 });

export function madeUpGpu(cost: (s: Slice) => number = () => 0) {
  let now = 0, busy = 0, dead = false, lose!: (i: { message: string; reason: string }) => void;
  const lost = new Promise<{ message: string; reason: string }>(r => { lose = r; });
  const slices: (Slice & { ms: number; at: number })[] = [];
  const thing = (label = '', size = 0): Thing => ({ label, size, made: new Map() });
  const of = (r: any): Thing | null => { const t = r?.buffer?.thing ?? r?.thing; return t ?? null; };
  const digest = (r: { thing: Thing }, from = 0, to = Infinity) => {
    const t = r.thing;
    return sha(t.label, t.bytes ? t.bytes.subarray(from, Math.min(to, t.size)) : '', ...[...t.made].sort((a, b) => a[0] < b[0] ? -1 : 1).map(x => x.join()));
  };
  /** What is mapped are the buffer's own bytes. */
  const buffer = (d: any) => { const t = thing(d.label, d.size); return { thing: t, size: d.size, destroy() {}, mapAsync: async () => {}, getMappedRange: () => (t.bytes ??= new Uint8Array(t.size)).buffer, unmap() {} }; };
  const texture = (d: any) => { const t = { thing: thing(d.label), width: d.size[0], destroy() {}, createView: () => ({ thing: t.thing }) }; return t; };
  /** For each entry point: what it reads and writes, helpers included. */
  const uses = (code: string) => Object.fromEntries((new WgslReflect(code) as any).entry.compute.map((e: any) => [e.name, e.resources.map((r: any) => ({
    group: r.group, binding: r.binding, name: r.name, writes: /write/.test(r.access), reads: r.access !== 'write' }))]));
  const modules = new Map<string, any>();
  const pipeline = (d: any) => ({ uses: d.compute.module.uses()[d.compute.entryPoint], entry: d.compute.entryPoint, getBindGroupLayout: () => ({}) });
  const work: (() => void)[] = [];
  const pass = () => {
    let pipe: any; const groups: any[] = [];
    return {
      setPipeline: (p: any) => { pipe = p; }, setBindGroup: (i: number, g: any) => { groups[i] = g; }, end() {},
      dispatchWorkgroups(...n: number[]) {
        const p = pipe, bound = p.uses.map((u: any) => ({ ...u, thing: of(groups[u.group]?.entries.find((e: any) => e.binding === u.binding)?.resource) })).filter((b: any) => b.thing);
        work.push(() => {
          const job = bound.find((b: any) => b.name === 'job')?.thing.bytes;
          const id = sha(p.entry, n.join(), job ?? '');
          const made = sha(id, ...bound.filter((b: any) => b.reads).map((b: any) => `${b.name}:${digest(b)}`));
          for (const b of bound) if (b.writes) b.thing.made.set(b.reads ? 'all' : id, made);
          const s: Slice = { entry: p.entry, groups: n, job: job ? new Uint32Array(job.slice().buffer) : null }, ms = cost(s);
          busy = Math.max(busy, now) + ms;
          slices.push({ ...s, ms, at: now });
        });
      },
    };
  };
  const queue = {
    writeBuffer(b: any, at: number, data: any, first = 0, count?: number) {
      const each = ArrayBuffer.isView(data) ? (data as any).BYTES_PER_ELEMENT ?? 1 : 1, whole = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
      (b.thing.bytes ??= new Uint8Array(b.thing.size)).set(whole.subarray(first * each, count === undefined ? undefined : (first + count) * each), at);
    },
    writeTexture(to: any, data: any, layout: any, size: any) {
      const from = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
      const place = JSON.stringify([to.mipLevel ?? 0, to.origin ?? 0, layout, size]);
      to.texture.thing.made.set(`host ${place}`, sha(place, from));
    },
    submit(lists: { run(): void }[]) { if (dead) throw new Error('sent to a lost device'); for (const l of lists) l.run(); },
    // Some browsers never answer once the device is lost: this one does not.
    onSubmittedWorkDone: () => dead ? new Promise<void>(() => {}) : Promise.resolve().then(() => { now = Math.max(now, busy); }),
  };
  const device = {
    queue, lost,
    createSampler: () => ({}), createBindGroupLayout: () => ({}), createPipelineLayout: () => ({}),
    createBindGroup: (d: any) => ({ entries: d.entries }),
    createShaderModule: (d: any) => ({ uses: () => { if (!modules.has(d.code)) modules.set(d.code, uses(d.code)); return modules.get(d.code); } }),
    createComputePipeline: pipeline, createComputePipelineAsync: async (d: any) => pipeline(d),
    createBuffer: buffer, createTexture: texture,
    createCommandEncoder: () => {
      const from = work.length;
      return { beginComputePass: pass, finish: () => { const mine = work.splice(from); return { run: () => mine.forEach(f => f()) }; },
        copyTextureToTexture(a: any, b: any, size: any) { work.push(() => { b.texture.thing.made.set(`copy ${JSON.stringify([b.mipLevel ?? 0, b.origin ?? 0, size])}`, sha(JSON.stringify([a.mipLevel ?? 0, a.origin ?? 0]), digest(a.texture))); }); },
        copyBufferToBuffer(a: any, x: number, b: any, y: number, n: number) { work.push(() => { if (a.thing.bytes) queue.writeBuffer(b, y, a.thing.bytes.slice(x, x + n)); }); } };
    },
  } as unknown as GPUDevice;
  return { device, slices, digest: digest as (r: unknown, from?: number, to?: number) => string, now: () => now,
    lose: (message: string) => { dead = true; lose({ message, reason: 'unknown' }); } };
}
