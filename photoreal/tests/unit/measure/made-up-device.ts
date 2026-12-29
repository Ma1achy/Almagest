// A device that draws nothing and keeps time by arithmetic: a pass costs what `cost` says; `overlap` starts it that much before the last one ends.
export interface Work { pipeline: string; n: number }
export function madeUpDevice(o: { cost?: (w: Work) => number; overlap?: number; stepNs?: number; stamps?: boolean; bad?: (pass: number) => 'zero' | 'backwards' | null } = {}) {
  let chip = 1000, passes = 0, page = 0; const sent: Work[][] = [], step = BigInt(o.stepNs ?? 1), ns = (ms: number) => BigInt(Math.round(ms * 1e6)) / step * step;
  const flags = new Proxy({}, { get: () => 0 }); for (const n of ['GPUBufferUsage', 'GPUTextureUsage', 'GPUShaderStage', 'GPUMapMode']) (globalThis as any)[n] ??= flags;
  const names = new WeakMap<object, string>(), pipeline = (x: any) => { const p = { label: x.label ?? '' }; names.set(p, `${names.get((x.compute ?? x.fragment ?? x.vertex).module)}/${(x.compute ?? x.fragment ?? x.vertex).entryPoint}`); return p; };
  const buffer = (x: any) => ({ label: x.label, size: x.size, bytes: new Uint8Array(x.size), destroyed: false, destroy() { this.destroyed = true; }, mapAsync: () => Promise.resolve(), getMappedRange(from = 0, n = x.size) { return this.bytes.buffer.slice(from, from + n); }, unmap() {} });
  const device: any = {
    features: new Set(o.stamps === false ? [] : ['timestamp-query']), createShaderModule: (x: any) => { const m = {}; names.set(m, x.label ?? ''); return m; },
    createComputePipeline: (x: any) => { page += 5; return pipeline(x); }, createRenderPipeline: pipeline, createComputePipelineAsync: async (x: any) => pipeline(x), createRenderPipelineAsync: async (x: any) => pipeline(x),
    createBuffer: buffer, createTexture: (x: any) => ({ ...x, destroy() {} }), createQuerySet: (x: any) => ({ at: new BigUint64Array(x.count), destroy() {} }),
    createCommandEncoder: () => {
      const jobs: (() => void)[] = [], begin = (x: any) => {
        const work: Work[] = []; let pipe: any, bound: Record<number, any[]> = {}; const set = (p: any) => { pipe = p; }, add = (...n: number[]) => { if (!pipe) throw Error('no pipeline'); work.push({ pipeline: names.get(pipe)!, n: n.reduce((a, b) => a * b, 1) }); void bound; };
        return { setPipeline: set, setBindGroup: (i: number, ...g: any[]) => { bound = { ...bound, [i]: g }; }, dispatchWorkgroups: add, dispatchWorkgroupsIndirect: () => add(1), draw: add, setViewport() {},
          end: () => jobs.push(() => {
            const ms = work.reduce((s, w) => s + (o.cost?.(w) ?? 1), 0), from = Math.max(0, chip - (work.length ? o.overlap ?? 0 : 0)); chip = from + ms; sent.push(work); const k = passes++, t = x?.timestampWrites, bad = t && o.bad?.(k);
            if (t) { t.querySet.at[t.beginningOfPassWriteIndex] = bad === 'zero' ? 0n : ns(from); t.querySet.at[t.endOfPassWriteIndex] = bad === 'zero' ? 0n : bad === 'backwards' ? ns(from) - 5n : ns(chip); }
          }) };
      };
      return { beginComputePass: begin, beginRenderPass: begin, resolveQuerySet: (s: any, a: number, n: number, b: any) => jobs.push(() => b.bytes.set(new Uint8Array(s.at.buffer.slice(8 * a, 8 * (a + n))))),
        copyBufferToBuffer: (a: any, x: number, b: any, y: number, n: number) => jobs.push(() => b.bytes.set(a.bytes.subarray(x, x + n), y)), finish: () => ({ jobs }) };
    },
    queue: { submit: (l: any[]) => { for (const c of l) c.jobs.forEach((j: any) => j()); }, writeBuffer() {}, writeTexture() {}, onSubmittedWorkDone: async () => {} },
  };
  return { device: device as GPUDevice, sent, page: () => page, chip: () => chip };
}
