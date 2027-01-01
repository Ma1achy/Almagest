import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createContext, runInContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const code = readFileSync(new URL('../../../../tools/cli/gpu-safe/paced.js', import.meta.url), 'utf8');

function page(o: { cost?: (p: any, a: any[]) => number;   lose?: number; options?: object;   others?: number;   copied?: (from: any, to: any) => void;   compile?: number;   observer?: unknown;   clock?: 'right' | 'absent' | 'zero' | 'backwards' | 'equal' | 'mute' | 'slow' } = {}) {
  const { cost = () => 1, lose = Infinity, options = {}, clock = 'right' } = o, features = new Set(clock === 'absent' ? [] : ['timestamp-query']), asked: any[] = [];
  let now = 0, lost!: (i: object) => void, busy = 0, flying = 0, compiling = 0; const sent: { ms: number; ops: any[] }[] = [], said: string[] = [], done: any[] = [], devices: any[] = [], begun: unknown[] = [];
  class GPUBuffer { map = 'free'; stamps?: BigUint64Array; constructor(public desc: any) { if (desc.usage & 0x200 || desc.usage === 9 && desc.size === 512) this.stamps = new BigUint64Array(desc.size / 8); } async mapAsync() { if (this.stamps) { if (clock === 'mute') throw Error('cannot map'); if (clock === 'slow') await new Promise(r => setTimeout(r, 1200)); return; } done.push(['map', this.desc.label]); } destroy() { done.push(['destroy', this.desc.label]); } getMappedRange() { return this.stamps?.buffer ?? new ArrayBuffer(this.desc.size); } unmap() { } }
  class GPUTexture { constructor(public desc: any) { } get width() { return this.desc.size[0]; } get height() { return this.desc.size[1]; } destroy() { } createView() { return {}; } }
  class GPURenderPassEncoder { constructor(public ops: any[]) { } setPipeline() { } setScissorRect() { } setVertexBuffer() { } draw() { this.ops.push(['draw']); } end() { } }
  class ComputePass { state: any = { groups: {} }; constructor(public ops: any[], public desc: any) { const t = desc?.timestampWrites; if (t?.querySet.guard) (ops as any).own = t; else if (t) ops.push(['ts', t]); }
    setPipeline(p: any) { this.state.pipe = p; } setBindGroup(i: number, ...a: any[]) { this.state.groups[i] = a; }
    dispatchWorkgroups(...a: any[]) { this.ops.push(['dispatch', this.state.pipe, { ...this.state.groups }, a]); } end() { } }
  class Encoder { ops: any[] = []; beginComputePass(d: any) { return new ComputePass(this.ops, d); } beginRenderPass(d: any) { begun.push(d?.depthStencilAttachment?.depthLoadOp); return new GPURenderPassEncoder(this.ops); } finish() { return this.ops; }
    clearBuffer() { } copyTextureToBuffer() { this.ops.push(['copy']); } after: (() => void)[] = (this.ops as any).after = [];
    copyBufferToBuffer(a: any, from: number, b: any, to: number, n: number) { if (!a.stamps) { this.ops.push(['copy']); this.after.push(() => o.copied?.(a, b)); return; } this.after.push(() => { for (let k = 0; k < n / 8; k++) b.stamps[to / 8 + k] = a.stamps[from / 8 + k]; }); }
    resolveQuerySet(set: any, first: number, n: number, to: any, at: number) { expect(at % 256).toBe(0); this.after.push(() => { for (let k = 0; k < n; k++) to.stamps[at / 8 + k] = set.guard[first + k]; }); } }
  class GPUQueue {
    submit(list: any[]) { flying++; expect(flying, 'two submissions at once').toBe(1); const ops = list.flat(), held = o.others ?? 0, mine = ops.reduce((s, x) => s + (x[0] === 'dispatch' ? cost(x[1], x[3]) : 0.1), 0), ms = held + mine; if (ops.length) sent.push({ ms, ops });
      for (const { own: t } of list) if (t) { const from = BigInt(Math.round((5000 + now + held) * 1e6)), to = BigInt(Math.round((5000 + now + ms) * 1e6)); [t.querySet.guard[t.beginningOfPassWriteIndex], t.querySet.guard[t.endOfPassWriteIndex]] = clock === 'zero' ? [0n, 0n] : clock === 'equal' ? [from, from] : clock === 'backwards' ? [to, from] : [from, to]; } for (const l of list) for (const f of l.after ?? []) f(); done.push(['submit', ops.length]); busy = ms + compiling; compiling = 0;
      if (sent.length >= lose) { lost({ reason: 'unknown', message: 'Metal command buffer failed: Caused GPU Hang Error' }); } }
    async onSubmittedWorkDone() { now += busy; busy = 0; flying = 0; if (sent.length >= lose) await new Promise(() => { }); }
    writeBuffer(_b: any, _o: number, data: any) { done.push(['write', [...new Uint8Array(data)]]); } writeTexture() { }
  }
  class GPUDevice { features = features; createQuerySet(d: any) { return { guard: new BigUint64Array(d.count) }; } queue = new GPUQueue(); lost = new Promise(r => { lost = r; }); addEventListener() { } createCommandEncoder() { return new Encoder(); } createShaderModule(d: any) { return { label: d.label }; } createComputePipeline(d: any) { compiling += o.compile ?? 0; return { d }; } createRenderPipeline(d: any) { compiling += o.compile ?? 0; return { d }; } async createComputePipelineAsync(d: any) { return { d }; } createBuffer(d: any) { return new GPUBuffer(d); } createTexture(d: any) { return new GPUTexture(d); } }
  class GPUAdapter { features = features; async requestDevice(desc: any) { asked.push(desc); const d = new GPUDevice(); devices.push(d); return d; } }
  class GPU { async requestAdapter() { return new GPUAdapter(); } }
  class GPUCanvasContext { canvas = { width: 8, height: 4, getContext: () => this }; configure() { } getCurrentTexture() { throw Error('the real canvas'); } }
  const g: any = createContext({ GPU, GPUAdapter, GPUDevice, GPUQueue, GPUBuffer, GPUTexture, GPURenderPassEncoder, GPUCanvasContext, GPU_PACED: options, performance: { now: () => now }, ...o.observer ? { PerformanceObserver: o.observer } : {}, ...clock === 'slow' && { setTimeout, clearTimeout }, console: { error: (s: string) => said.push(s) }, gpuStop: (s: string) => said.push('told: ' + s) });
  runInContext(code, g);
  const open = async () => { const a = await new g.GPU().requestAdapter(), d = await a.requestDevice(); return d; };
  return { g, open, sent, said, done, devices, asked, begun };
}
/** One march of `rows` rows, handed over the way page.js does. */
const march = (g: any, d: any, rows: number, pipe: any, weight = 1, key = pipe) => {
  const e = d.createCommandEncoder(), p = e.beginComputePass({ label: 'dust march' });
  g.paced.march(p, key, weight, 0, rows, (q: any, y: number, n: number) => { q.setPipeline(pipe); q.setBindGroup(0, `rows ${y}`); q.dispatchWorkgroups(y, n); });
  p.end(); d.queue.submit([e.finish()]); return d.queue.onSubmittedWorkDone();
};
const rowsOf = (sent: { ops: any[] }[]) => sent.flatMap(s => s.ops).flatMap(([, , groups, [y, n]]: any) => { expect(groups[0][0]).toBe(`rows ${y}`); return Array.from({ length: n }, (_, i) => y + i); }).sort((a: number, b: number) => a - b);
const all = (n: number) => Array.from({ length: n }, (_, i) => i), sum = (row: (y: number) => number) => (_: any, [y, n]: any[]) => { let s = 0; for (let i = 0; i < n; i++) s += row(y + i); return s; };
const most = (sent: { ms: number }[]) => Math.max(...sent.map(s => s.ms));

describe('capture jobs on a shared graphics chip', () => {
  it('keeps to the limit where a cheap sky meets a horizon ten times dearer, and draws every row once', async () => {
    // About 5 s a march, on a chip that keeps everyone waiting 20 ms. Cheap stripes put together by their own times were 402 ms here.
    const { g, open, sent, said } = page({ cost: sum(y => y > 400 && y < 500 ? 25 : 2.5), others: 20 }), d = await open(), pipe = { label: 'march' };
    for (let k = 0; k < 6; k++) { const from = sent.length; await march(g, d, 945, pipe); expect(rowsOf(sent.slice(from))).toEqual(all(945)); }
    expect(most(sent)).toBeLessThan(100); expect(said).toEqual([]);
  });

  it('sends what was never timed alone and small, and puts together only what was', async () => {
    const { g, open, sent } = page({ cost: sum(() => 0.02) }), d = await open(), pipe = { label: 'march' };
    await march(g, d, 944, pipe); expect(sent.length).toBe(472); expect(sent.every(s => s.ops.length === 1 && s.ops[0][3][1] === 2)).toBe(true);
    let from = sent.length; await march(g, d, 944, pipe); expect(sent.length - from).toBeLessThan(12);
    from = sent.length; await march(g, d, 944, pipe, 16); expect(sent.length - from).toBe(472);
    from = sent.length; await march(g, d, 944, pipe, 1, {}); expect(sent.length - from).toBe(472);
    const work = async (n: number) => { const at = sent.length, e = d.createCommandEncoder(), p = e.beginComputePass({ label: 'tent' }); for (let i = 0; i < n; i++) { p.setPipeline(pipe); p.dispatchWorkgroups(0, 1); } p.end(); d.queue.submit([e.finish()]); await g.paced.idle(); return sent.length - at; };
    expect(await work(4)).toBe(4); expect(await work(4)).toBe(1); expect(await work(6)).toBe(3);
  });

  it('keeps each pass as it was described, though the page changes the same description for the next', async () => {
    const { g, open, begun } = page({}), d = await open(), depthStencilAttachment = { depthLoadOp: '' }, same = { depthStencilAttachment }, e = d.createCommandEncoder();
    for (const how of ['clear', 'load']) { depthStencilAttachment.depthLoadOp = how; const p = e.beginRenderPass(same); p.setPipeline({ label: how }); p.draw(3); p.end(); }
    d.queue.submit([e.finish()]); await d.queue.onSubmittedWorkDone(); await g.paced.idle();
    expect(begun).toEqual(['clear', 'load']);
  });

  it('counts a pack at the dearest piece, not the mean', async () => {
    // Nineteen pieces of 0.1 ms and one of 9 with the same pipeline: by the mean all twenty would go together, by the dearest none do.
    const { g, open, sent } = page({ cost: (_: any, [i]: any[]) => i === 7 ? 9 : 0.1 }), d = await open(), pipe = {};
    const work = async () => { const at = sent.length, e = d.createCommandEncoder(), p = e.beginComputePass(); for (let i = 0; i < 20; i++) { p.setPipeline(pipe); p.dispatchWorkgroups(i); } p.end(); d.queue.submit([e.finish()]); await g.paced.idle(); return sent.length - at; };
    await work(); expect(await work()).toBe(20);
  });

  it('keeps to the limit when some rows become nine times dearer from one frame to the next, or the whole picture does', async () => {
    let row = (_: number) => 1; const { g, open, sent, said } = page({ cost: sum(y => row(y)) }), d = await open(), pipe = { label: 'march' };
    for (let k = 0; k < 3; k++) await march(g, d, 944, pipe);
    row = y => y >= 300 && y < 340 ? 9 : 1; for (let k = 0; k < 3; k++) { const from = sent.length; await march(g, d, 944, pipe); expect(rowsOf(sent.slice(from))).toEqual(all(944)); }
    row = () => 40; for (let k = 0; k < 3; k++) await march(g, d, 944, pipe);
    expect(most(sent)).toBeLessThan(100); expect(said).toEqual([]);
  });

  it('cuts smaller at once where a stripe took longer than the limit, and goes on', async () => {
    let row = (_: number) => 1; const { g, open, sent, said } = page({ cost: sum(y => row(y)) }), d = await open(), pipe = { label: 'march' };
    for (let k = 0; k < 3; k++) await march(g, d, 944, pipe);
    row = y => y >= 302 && y < 342 ? 20 : 1; const from = sent.length; await march(g, d, 944, pipe); expect(rowsOf(sent.slice(from))).toEqual(all(944));
    const over = sent.slice(from).filter(s => s.ms > 100); expect(over).toHaveLength(1); expect(over[0]!.ms).toBeLessThan(400);
    const later = sent.length; for (let k = 0; k < 3; k++) await march(g, d, 944, pipe); expect(most(sent.slice(later))).toBeLessThan(100); expect(said).toEqual([]);
  });

  it('stops the job where a piece over the limit cannot be cut: the smallest stripe, or one dispatch', async () => {
    const a = page({ cost: () => 150 }), d = await a.open(); await expect(march(a.g, d, 40, {})).rejects.toThrow('cannot be cut took 150 ms'); expect(a.sent.length).toBe(1);
    expect(JSON.parse(a.said.find(s => s.startsWith('told: '))!.slice(6))).toMatchObject({ kind: 'limit', pass: 'dust march rows 0 to 2, unnamed' });
    const b = page({ cost: () => 150 }), f = await b.open(), e = f.createCommandEncoder(), p = e.beginComputePass({ label: 'trace' }); p.setPipeline({}); p.dispatchWorkgroups(1); p.dispatchWorkgroups(2); p.end();
    f.queue.submit([e.finish()]); await b.g.paced.idle(); expect(b.sent.length).toBe(1); expect(b.g.paced.dead).toContain('cannot be cut');
  });

  it('stops before anything is sent where a march goes past the hook', async () => {
    const { g, open, sent } = page(), d = await open(), pipe = (label: string, entryPoint: string) => d.createComputePipeline({ compute: { module: d.createShaderModule({ label }), entryPoint } });
    const go = (p: any, hook = false) => { const e = d.createCommandEncoder(), q = e.beginComputePass({ label: 'x' }), draw = (r: any) => { r.setPipeline(p); r.dispatchWorkgroups(1, 2); }; if (hook) g.paced.march(q, p, 1, 0, 4, draw); else draw(q); q.end(); d.queue.submit([e.finish()]); return g.paced.idle(); };
    const kernel = pipe('dust march', 'ks_denseN'), late = await d.createComputePipelineAsync({ compute: { module: d.createShaderModule({ label: 'dust march, 6 layers' }), entryPoint: 'ks_light' } });
    await go(pipe('dust march', 'ks_classify')); await go(kernel, true); await go(late, true); expect(g.paced.stats.marches).toBe(2); expect(g.paced.dead).toBe('');
    const cl = page({ options: { allow: ['closure march/cl_near'] } }), f = await cl.open(), page2 = (entryPoint: string) => f.createComputePipeline({ compute: { module: f.createShaderModule({ label: 'closure march' }), entryPoint } });
    const near = page2('cl_near'), twice = async (p: any) => { const e = f.createCommandEncoder(), q = e.beginComputePass(); for (let i = 0; i < 3; i++) { q.setPipeline(p); q.dispatchWorkgroups(1); } q.end(); f.queue.submit([e.finish()]); await cl.g.paced.idle(); };
    await twice(near); await twice(near); expect(cl.sent.length).toBe(6); expect(cl.g.paced.costs().map((c: any) => c.slice(0, 2))).toEqual([['uncut closure march/cl_near', 1]]);
    await expect(twice(page2('cl_fill'))).rejects.toThrow('closure march/cl_fill'); expect(cl.sent.length).toBe(6);
    const at = sent.length; expect(() => go(late)).toThrow('not handed over'); expect(sent.length).toBe(at); expect(g.paced.dead).toContain('dust march, 6 layers/ks_light');
  });

  it('says beside a stop what an empty submission takes, just after and as a rule, and does not try again', async () => {
    const chip = { cost: () => 3, others: 20, clock: 'absent' as const }, { g, open, sent, said } = page(chip), d = await open();
    await march(g, d, 40, {}); const at = sent.length; chip.others = 500; await expect(march(g, d, 40, {})).rejects.toThrow('a submission took 503 ms, waiting for others included; an empty one took 500 ms just after it');
    expect(sent.length).toBe(at + 1); expect(said.filter(s => s.startsWith('told: '))).toHaveLength(1);
  });

  it('does not count as time on the chip what was compiled before a submission, nor take it for what is usual', async () => {
    const { g, open, sent, said } = page({ cost: () => 3, compile: 5000 }), d = await open();
    for (const make of ['createComputePipeline', 'createRenderPipeline']) { await march(g, d, 40, {}); d[make]({ compute: { module: {}, entryPoint: 'x' } }); await march(g, d, 40, {}); }
    expect(said.length).toBe(2); for (const s of said) expect(s).toMatch(/^GPU PING \d{4}-\S+Z .*: an empty submission took 5000 ms, after 'dust march.*'; being compiled: unnamed\//); expect(g.paced.stats.longest).toBe(3); expect(sent.length).toBeGreaterThan(20);
    expect(g.paced.costs()[0][1]).toBeGreaterThan(2.9);
  });

  /** A march of 20 pieces of 3 ms each. While the fifth is on the way a pipeline is compiled for `compile` ms; `again`: and while it is repeated too. */
  const beside = (o: object, again = false) => { let n = 0; const p = page({ cost: () => { if (++n === 5 || again && n === 6) d.createComputePipeline({ compute: { module: d.createShaderModule({ label: 'late' }), entryPoint: 'x' } }); return 3; }, ...o }); let d: any; return { ...p, go: async () => { d = await p.open(); await march(p.g, d, 40, {}); } }; };
  it('goes by the chip\'s own stamps where a compile made a piece long on the wall, and says the stall with the pipelines', async () => {
    const { g, sent, said, go } = beside({ compile: 5000 }); await go(); expect(g.paced.dead).toBe(''); expect(sent.length).toBe(20); expect(rowsOf(sent)).toEqual(all(40));
    const stall = said.filter(x => x.startsWith('GPU STALL')); expect(stall).toHaveLength(1); expect(stall[0]).toMatch(/dust march rows 8 to 10, unnamed: chip began .*: 3\.0 ms of 5003\.0 on the wall; 1 pipelines compiled meanwhile: late\/x$/);
    expect(g.paced.stats).toMatchObject({ stalls: 1, over: 0 }); expect(g.paced.costs()[0][1]).toBeLessThan(3.1);
  });
  it('waits for the stamps as long as for the work: a compile holds up both', async () => {
    const { g, sent, go } = beside({ compile: 5000, clock: 'slow' }); await go(); expect(g.paced.dead).toBe(''); expect(sent.length).toBe(20);
  });
  /** One pass beside which a pipeline is compiled for 5 s: with a clock of the page's own from its begin to its end, or only at its begin. */
  const heldUp = async (whole: boolean, ms: number) => {
    const p = page({ compile: 5000, cost: () => { d.createComputePipeline({ compute: { module: d.createShaderModule({ label: 'late' }), entryPoint: 'x' } }); return ms; } }), d: any = await p.open(), e = d.createCommandEncoder(), querySet = d.createQuerySet({ type: 'timestamp', count: 8 });
    const q = e.beginComputePass({ label: 'cull', timestampWrites: { querySet, beginningOfPassWriteIndex: 5, ...whole && { endOfPassWriteIndex: 6 } } }); q.setPipeline({}); q.dispatchWorkgroups(1); q.end(); d.queue.submit([e.finish()]); await p.g.paced.idle(); return p;
  };
  it('reads the page\'s own clock where a pass has one, and does not send that pass again', async () => {
    const a = await heldUp(true, 3); expect(a.g.paced.dead).toBe(''); expect(a.sent).toHaveLength(1); expect(a.said.find(x => x.startsWith('GPU STALL'))).toMatch(/cull: chip began .*: 3\.0 ms of 5003\.0 on the wall/); expect(a.g.paced.costs()[0][1]).toBeCloseTo(3, 3);
    const b = await heldUp(true, 450); expect(b.g.paced.dead).toContain('a submission took 450 ms on the chip');
    const c = await heldUp(false, 3); expect(c.g.paced.dead).toContain('a submission took 5003 ms'); expect(c.sent).toHaveLength(1);
  });
  it('sends every copy alone and passes with passes, so that every submission is stamped or may be sent again', async () => {
    const { g, open, sent } = page({ cost: () => .1 }), d = await open(), a = {}, frame = async () => { const e = d.createCommandEncoder(); for (let k = 0; k < 2; k++) { for (let i = 0; i < 3; i++) { const p = e.beginComputePass(); p.setPipeline(a); p.dispatchWorkgroups(i); p.end(); } e.copyBufferToBuffer({}, 0, {}, 0, 4); e.copyBufferToBuffer({}, 0, {}, 0, 4); } d.queue.submit([e.finish()]); await g.paced.idle(); };
    await frame(); expect(sent).toHaveLength(10); const from = sent.length; await frame(); expect(sent.slice(from).map(x => x.ops.map(o => o[0]).join())).toEqual(['dispatch,dispatch,dispatch', 'copy', 'copy', 'dispatch,dispatch,dispatch', 'copy', 'copy']);
  });
  it('keeps the history of A to B, then C to A, whichever of the two is held up and sent again', async () => {
    for (const held of [1, 2, 3, 4]) {
      // The copies are done for real, on one number a buffer. Two frames; the held-th submission runs beside a compile and takes 700 ms.
      const A = { v: 'old' }, B = { v: '' }, C = { v: 'new' }; let k = 0, making = () => { };
      const p = page({ get others() { if (++k > 1 && p.sent.length === held - 1 && making !== done) { making(); making = done; return 700; } return 0; }, copied: (a: any, b: any) => { b.v = a.v; } }), done = () => { }, d: any = await p.open(); making = () => d.createComputePipeline({ compute: { module: d.createShaderModule({ label: 'late' }), entryPoint: 'x' } });
      for (const [was, now] of [['old', 'new'], ['new', 'newer']]) { C.v = now!; const e = d.createCommandEncoder(); e.copyBufferToBuffer(A, 0, B, 0, 4); e.copyBufferToBuffer(C, 0, A, 0, 4); d.queue.submit([e.finish()]); await p.g.paced.idle(); expect(p.g.paced.dead).toBe(''); expect([A.v, B.v], `held ${held}`).toEqual([now, was]); }
      expect(p.sent).toHaveLength(5); expect(p.said.filter(x => /sent once more/.test(x))).toHaveLength(1);
    }
  });
  it('sends a plain copy once more that ran beside a compile', async () => {
    let k = 0, making = () => { }; const p = page({ get others() { if (++k === 2) { making(); return 700; } return 0; } }), d: any = await p.open(); making = () => d.createComputePipeline({ compute: { module: d.createShaderModule({ label: 'late' }), entryPoint: 'x' } });
    const e = d.createCommandEncoder(); e.copyBufferToBuffer({}, 0, {}, 0, 4); d.queue.submit([e.finish()]); await p.g.paced.idle();
    expect(p.g.paced.dead).toBe(''); expect(p.sent.map(x => x.ops[0][0])).toEqual(['copy', 'copy']); expect(p.said.filter(x => /^GPU STALL.*sent once more/.test(x))).toHaveLength(1);
  });
  it('names the large buffers of a copy that took too long, and which of them it was the first to use', async () => {
    let slow = false; const { g, open } = page({ get others() { const ms = slow ? 150 : 0; slow = false; return ms; } }), d: any = await open(), MB = 2 ** 20;
    const large = (label: string, size: number) => Object.assign(d.createBuffer({ label, size }), { label, size }), from = large('Volumes', 128 * MB), to = large('Volumes', 256 * MB);
    d.queue.writeBuffer(from, 0, new Uint8Array(2 * MB)); const e = d.createCommandEncoder(); e.copyBufferToBuffer(from, 0, to, 0, 8 * MB);
    await g.paced.idle(); const warm = d.createCommandEncoder(); warm.beginComputePass().end(); d.queue.submit([warm.finish()]); await g.paced.idle();
    d.queue.submit([e.finish()]); await null; await null; slow = true; await g.paced.idle();
    expect(g.paced.dead).toContain('cannot be cut took 150 ms'); expect(g.paced.dead).toContain('memory: from Volumes of 128.0 MB to Volumes of 256.0 MB, its first use, 8.0 MB copied');
    expect(g.paced.dead).toMatch(/being compiled: nothing; compiled within the second before: nothing/);
  });
  it('names in a stop the programs whose compiling ended within the second before', async () => {
    let slow = false; const { g, open } = page({ get others() { const ms = slow ? 150 : 0; slow = false; return ms; } }), d: any = await open();
    await d.createComputePipelineAsync({ compute: { module: d.createShaderModule({ label: 'Sky' }), entryPoint: 'main' } });
    await g.paced.idle(); const e = d.createCommandEncoder(); e.copyBufferToBuffer({}, 0, {}, 0, 4); d.queue.submit([e.finish()]); await null; await null; slow = true; await g.paced.idle();
    expect(g.paced.dead).toMatch(/cannot be cut took 150 ms.*being compiled: nothing; compiled within the second before: Sky\/main \d+ ms before/);
  });
  it('says of a stop how long the page itself was at work meanwhile, by what, and what memory came and went', async () => {
    let slow = false; const told: object[] = [];
    class Observer { static supportedEntryTypes = ['longtask', 'long-animation-frame']; type = ''; observe({ type }: { type: string }) { this.type = type; } takeRecords() { return this.type === 'longtask' ? [] : told.splice(0); } }
    const { g, open } = page({ observer: Observer, get others() { const ms = slow ? 310 : 0; slow = false; return ms; } }), d: any = await open();
    await g.paced.idle(); d.createBuffer({ label: 'Volumes', size: 64 * 2 ** 20 });
    const e = d.createCommandEncoder(); e.copyBufferToBuffer({}, 0, {}, 0, 4); d.queue.submit([e.finish()]); await null; await null; slow = true;
    told.push({ startTime: 0, duration: 1e6, scripts: [{ sourceFunctionName: 'takeAnswer', sourceURL: 'http://a/render.gpu.ts?x', duration: 280 }] }); await g.paced.idle();
    expect(g.paced.dead).toMatch(/in one task for \d+ of these \d+ ms \(takeAnswer in render\.gpu\.ts, 280 ms\); the processor's time of it is not known here/);
    expect(g.paced.dead).toMatch(/made Volumes of 64\.0 MB \d+ ms before; held in all: 64 MB of buffers, 0 MB of textures/);
  });
  it('stops all the same when what is told beside the stop breaks', async () => {
    let slow = false; class Broken { static supportedEntryTypes = ['longtask']; observe() { } takeRecords() { throw Error('gone'); } }
    const { g, open } = page({ observer: Broken, get others() { const ms = slow ? 150 : 0; slow = false; return ms; } }), d: any = await open();
    await g.paced.idle(); const e = d.createCommandEncoder(); e.copyBufferToBuffer({}, 0, {}, 0, 4); d.queue.submit([e.finish()]); await null; await null; slow = true; await g.paced.idle();
    expect(g.paced.dead).toMatch(/cannot be cut took 150 ms.*could not be told: Error: gone/);
  });
  it('says of a pass that was stopped where it drew and how much', async () => {
    let slow = false; const { g, open } = page({ clock: 'absent', get others() { const ms = slow ? 150 : 0; slow = false; return ms; } }), d: any = await open();
    await g.paced.idle(); const e = d.createCommandEncoder(), p = e.beginRenderPass({ label: 'Ground', colorAttachments: [] });
    p.setScissorRect(0, 64, 800, 32); p.draw(300, 2); p.draw(60); p.end(); d.queue.submit([e.finish()]); await null; await null; slow = true; await g.paced.idle();
    expect(g.paced.dead).toContain('it drew 2 times, 660 corners as far as the page knows them, within 800x32 px from 0 64');
  });
  it('ends the job when the wall shows more than 15 s, whatever the stamps say', async () => {
    const { g, sent, go } = beside({ compile: 16000 }); await expect(go()).rejects.toThrow('a submission took 16003 ms, limit 15000; 1 pipelines compiled meanwhile: late/x'); expect(sent.length).toBe(5); expect(g.paced.dead).toContain('16003');
  });
  it('without stamps sends a piece of a march once more that ran beside a compile, and no other work', async () => {
    for (const clock of ['absent', 'zero', 'backwards', 'mute', 'equal'] as const) {
      const a = beside({ compile: 5000, clock }); await a.go(); expect(a.sent.length, clock).toBe(21); expect(a.sent[5]!.ops).toEqual(a.sent[4]!.ops); expect(a.g.paced.dead).toBe(''); expect(a.said.filter(x => /^GPU STALL.*sent once more/.test(x))).toHaveLength(1);
      const b = beside({ compile: 5000, clock }, true); await expect(b.go(), clock).rejects.toThrow('a submission took 5003 ms'); expect(b.sent.length).toBe(6);
      const c = page({ compile: 5000, clock, cost: () => { d.createComputePipeline({ compute: { module: d.createShaderModule({ label: 'late' }), entryPoint: 'x' } }); return 3; } }), d: any = await c.open(), e = d.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline({}); p.dispatchWorkgroups(1); p.end();
      d.queue.submit([e.finish()]); await c.g.paced.idle(); expect(c.sent.length).toBe(1); expect(c.g.paced.dead).toContain('a submission took 5003 ms');
    }
  });
  it('still stops for work that is long by the chip\'s own stamps, compile or not', async () => {
    let row = 1; const { g, open, sent } = page({ compile: 5000, cost: () => { if (row > 1) d.createComputePipeline({ compute: { module: d.createShaderModule({ label: 'late' }), entryPoint: 'x' } }); return row; } }), d: any = await open(); await march(g, d, 40, {});
    const at = sent.length; row = 420; await expect(march(g, d, 40, {}, 1, {})).rejects.toThrow('a submission took 420 ms on the chip, limit 400'); expect(sent.length).toBe(at + 1);
    row = 1; const b = page({ cost: () => 150, others: 700 }), f = await b.open(); await expect(march(b.g, f, 40, {})).rejects.toThrow('cannot be cut took 150 ms'); expect(b.sent.length).toBe(1);
  });

  it('goes on in large pieces after a piece that only waited: over a fifth of the limit it counts at its own stamps', async () => {
    const run = async (clock: 'right' | 'absent' | 'equal' | 'zero' | 'backwards') => { let k = 0; const { g, open, sent } = page({ clock, cost: sum(() => .01), get others() { return ++k === 9 ? 70 : 0; } }), d = await open(), pipe = {}; for (let i = 0; i < 2; i++) await march(g, d, 200, pipe); const from = sent.length; await march(g, d, 200, pipe); expect(g.paced.dead).toBe(''); expect(rowsOf(sent.slice(from))).toEqual(all(200)); return sent.length - from; };
    expect(await run('right')).toBeLessThan(6); expect(await run('equal')).toBeLessThan(6); for (const none of ['absent', 'zero', 'backwards'] as const) expect(await run(none)).toBeGreaterThan(50);
  });
  it('does not blame the page for the time that others hold the chip', async () => {
    const chip = { cost: () => 3, others: 5 }, { g, open, sent, said } = page(chip), d = await open();
    await march(g, d, 40, {}); chip.others = 180; await march(g, d, 40, {}); expect(sent.length).toBeGreaterThan(20); expect(said.filter(x => !x.startsWith('GPU STALL'))).toEqual([]); expect(g.paced.stats.over).toBe(0);
  });

  it('stops at the first lost device: nothing more is sent, waited for or opened', async () => {
    const { g, open, sent, said, devices } = page({ lose: 5 }), d = await open();
    await expect(march(g, d, 400, {})).rejects.toThrow('GPU stopped');
    expect(sent.length).toBe(5); expect(g.paced.dead).toContain('Hang');
    expect(() => d.queue.submit([])).not.toThrow(); expect(() => d.createCommandEncoder()).toThrow('GPU stopped');
    expect(await new g.GPU().requestAdapter()).toBeNull(); await expect(new g.GPUAdapter().requestDevice()).rejects.toThrow('GPU stopped');
    await new Promise(r => setTimeout(r, 5)); expect(sent.length).toBe(5); expect(devices.length).toBe(1);
    expect(said.filter(s => s.startsWith('told: '))).toHaveLength(1);
  });

  it('stops when one submission takes more than four times the limit', async () => {
    const { g, open, sent } = page({ cost: () => 1200 }), d = await open();
    await expect(march(g, d, 40, {})).rejects.toThrow('a submission took 1200 ms'); expect(sent.length).toBe(1);
  });

  it('keeps the order of writes, submissions and reads, and copies what is written at once', async () => {
    const { g, open, done } = page(), d = await open(), data = new Uint8Array([1, 2]), b = d.createBuffer({ label: 'back', size: 4 });
    const pass = () => { const e = d.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline({}); p.dispatchWorkgroups(1); p.end(); d.queue.submit([e.finish()]); };
    d.queue.writeBuffer(b, 0, data); data[0] = 9; pass(); d.queue.writeBuffer(b, 0, new Uint16Array([7, 8, 9]), 1, 1); pass(); const read = b.mapAsync(1); b.destroy(); await read; await g.paced.idle();
    expect(done.filter((x: any[]) => x[0] !== 'submit' || x[1])).toEqual([['write', [1, 2]], ['submit', 1], ['write', [8, 0]], ['submit', 1], ['map', 'back'], ['destroy', 'back']]);
  });

  it('keeps a pass whole for its clock: begin on the first piece, end on the last', async () => {
    const { g, open, sent } = page({ cost: () => 30 }), d = await open(), e = d.createCommandEncoder(), p = e.beginComputePass({ timestampWrites: { querySet: 'q', beginningOfPassWriteIndex: 2, endOfPassWriteIndex: 3 } });
    p.setPipeline({}); for (let i = 0; i < 4; i++) p.dispatchWorkgroups(i); p.end(); d.queue.submit([e.finish()]); await g.paced.idle();
    expect(sent.length).toBeGreaterThan(1);
    expect(sent.flatMap(s => s.ops).filter(x => x[0] === 'ts').map(x => x[1])).toEqual([{ querySet: 'q', beginningOfPassWriteIndex: 2 }, { querySet: 'q', endOfPassWriteIndex: 3 }]);
  });

  it('says why the device was lost in full, with the time and the job', async () => {
    const { g, open, said } = page({ lose: 1, options: { job: 'galaxy-half' } }), d = await open();
    await expect(march(g, d, 4, {})).rejects.toThrow('galaxy-half: device lost');
    expect(said.find(s => s.startsWith('GPU LOST'))).toMatch(/^GPU LOST \d{4}-\d\d-\d\dT[\d:.]+Z galaxy-half reason: unknown message: Metal command buffer failed: Caused GPU Hang Error$/);
  });

  it('probes a new picture small, and refuses the size at which one piece of work would hold the chip too long', async () => {
    const { probe } = await import('../../../../tools/cli/gpu-safe/guard.mjs' as string);
    const run = async (perPixel: number, label: string) => {
      let scale = 1; const drawn: number[] = [], { g, open } = page({ cost: () => 5 + perPixel * 1000 * scale ** 2 }), d = await open();
      const draw = async (s: number) => { scale = s; drawn.push(s); const e = d.createCommandEncoder(), p = e.beginComputePass({ label }); p.setPipeline({ label: 'work' }); p.dispatchWorkgroups(1); p.end(); d.queue.submit([e.finish()]); await g.paced.idle(); };
      return { drawn, end: await probe(draw, async () => g.paced.costs(true)).then(() => 'may start', (e: Error) => e.message) };
    };
    expect(await run(0.01, 'trace')).toEqual({ drawn: [0.25, 0.5], end: 'may start' });
    const half = await run(0.1, 'trace'); expect(half.drawn).toEqual([0.25, 0.5]); expect(half.end).toContain("GPU PROBE REFUSED: 'work'");
    const quarter = await run(1, 'trace'); expect(quarter.drawn).toEqual([0.25]); expect(quarter.end).toContain('at 0.5');
    expect((await run(0.1, 'dust march')).end).toContain('GPU PROBE REFUSED');
  });

  it('judges each kernel of a march by its smallest piece, and by four times the dearest where none was timed', async () => {
    const { judge } = await import('../../../../tools/cli/gpu-safe/guard.mjs' as string), says = (costs: any) => { try { judge(costs, 0.25); return 'may start'; } catch (e) { return (e as Error).message; } };
    const drawn = async (row: number, slow = 0) => {
      const { g, open } = page({ cost: (p: any, a: any[]) => p.other ? slow : row * a[1] }), d = await open(), kernels = ['a', 'b', 'c'].map(label => ({ label }));
      const draw = async (extra: boolean) => { const e = d.createCommandEncoder(), p = e.beginComputePass({ label: 'dust march' }); g.paced.march(p, kernels, 1, 0, 200, (q: any, y: number, n: number) => { for (const k of kernels) { q.setPipeline(k); q.dispatchWorkgroups(y, n); } }); if (extra) { p.setPipeline({ other: true, label: 'froxels' }); p.dispatchWorkgroups(1); } p.end(); d.queue.submit([e.finish()]); await g.paced.idle(); };
      await draw(slow > 0); await draw(false); return g;
    };
    const cheap = (await drawn(0.3)).paced.costs(); expect(cheap.map((c: any) => c[0]).sort()).toEqual(['march 1, a', 'march 1, b', 'march 1, c']);
    for (const c of cheap) { expect(c[2].at).toMatch(/with 3 kernels$/); expect(c[2].smallAt).toMatch(/^rows \d+ to \d+ alone$/); expect(c[2].small).toBeLessThan(c[1]); } expect(says(cheap)).toBe('may start');
    // Three kernels of 40 ms on the same two rows would be 120 ms together, timed before or not.
    { const { stats } = (await drawn(20)).paced; expect(stats.over).toBe(0); expect(stats.longest).toBe(40); }
    // Smallest pieces of 40 ms: the rule of four would refuse them. Then 60 ms: too long at twice the width.
    expect(says((await drawn(20)).paced.costs())).toBe('may start'); expect(says((await drawn(30)).paced.costs())).toMatch(/PROBE REFUSED: 'march 1, [abc], rows \d+ to \d+ alone' took 60\.0 ms .* about 120 ms/);
    expect(says((await drawn(0.3, 30)).paced.costs())).toContain("REFUSED: 'froxels' took 30.0 ms");
    const seen = ['march 1, a', 53.9, { at: 'rows 0 to 128 with 2 kernels', small: 3, smallAt: 'rows 0 to 2 alone' }], never = ['march 1, b', 53.9, { at: 'rows 0 to 128 with 2 kernels' }];
    expect(says([seen])).toBe('may start'); expect(says([seen, never])).toMatch(/'march 1, b, rows 0 to 128 with 2 kernels' .* about 216 ms/); expect(says([['dust march', 30]])).toContain('about 120 ms');
    { const { g, open } = page({ cost: sum(() => 30) }), d = await open(); await march(g, d, 1, { label: 'a' }); const [c] = g.paced.costs(); expect(c.slice(0, 2)).toEqual(['march 1, a', 30]); expect(c[2].small).toBeUndefined(); expect(says([c])).toContain('about 120 ms');
      await march(g, d, 3, { label: 'b' }); expect(g.paced.costs().find((x: any) => x[0].endsWith(' b'))[2]).toMatchObject({ small: 60, smallAt: 'rows 0 to 2 alone' }); }
    const g = await drawn(0.3); g.paced.costs(true); expect(g.paced.costs()).toEqual([]);
  });

  it("writes the chip's own times beside each piece, and decides the same whatever they say as long as nothing is over the limit on the wall", async () => {
    const { judge } = await import('../../../../tools/cli/gpu-safe/guard.mjs' as string), clocks = ['right', 'absent', 'zero', 'backwards', 'mute'] as const;
    const says = { right: /^chip began \d+\.\d, ended \d+\.\d: \d+\.\d ms of \d+\.\d on the wall$/, absent: /^no timestamp-query here$/, zero: /^stamp missing \(zero\)$/, backwards: /^stamps run backwards: begin /, mute: /^stamps not read: cannot map$/ };
    const draw = async (clock: typeof clocks[number], row: number) => {
      const x = page({ clock, cost: (p, [y, n]) => p.other ? 7 : n * (y > 60 && y < 80 ? row + y / 100 : 0.3 + y / 1e4), others: 4 }), d = await x.open();
      for (let k = 0; k < 2; k++) { await march(x.g, d, 200, { label: 'a' }, 1, x); const e = d.createCommandEncoder(), p = e.beginComputePass(); p.setPipeline({ other: true, label: 'work' }); p.dispatchWorkgroups(1, 1); p.end(); d.queue.submit([e.finish()]); await x.g.paced.idle(); }
      const costs = x.g.paced.costs(); return { ...x, costs, verdict: (() => { try { judge(costs, 0.25); return 'may start'; } catch (e) { return (e as Error).message.replace(/ \([^()]*(\(zero\))?\)$/, ''); } })() };
    };
    for (const row of [12, 30]) {
      const right = await draw('right', row); expect(right.verdict).toMatch(row === 12 ? /^may start$/ : /PROBE REFUSED: 'march 1, a, rows \d+ to \d+ alone' took 61\.6 ms/); expect(right.said).toEqual([]);
      for (const clock of clocks) {
        const x = await draw(clock, row); expect(x.verdict, clock).toBe(right.verdict); expect(x.sent, clock).toEqual(right.sent); expect(x.g.paced.dead).toBe('');
        const plain = (costs: any) => costs.map(([name, ms, c]: any) => [name, ms.toFixed(6), c.at, c.small?.toFixed(6), c.smallAt]); expect(plain(x.costs), clock).toEqual(plain(right.costs));
        for (const [, , c] of x.costs) { expect(c.chip.says).toMatch(says[clock]); if (c.small !== undefined) expect(c.smallChip.says).toMatch(says[clock]); expect(c.chip.begin === undefined).toBe(clock !== 'right'); }
        expect(x.said.map(s => s.replace(/^GPU CLOCK : /, '')), clock).toEqual(clock === 'absent' ? ['no timestamp-query here; pieces have only their time on the wall'] : clock === 'mute' ? ['stamps not read: cannot map; pieces have only their time on the wall'] : []);
        expect(x.asked[0]?.requiredFeatures).toEqual(clock === 'absent' ? undefined : ['timestamp-query']);
      }
      const small = right.costs.find((c: any) => c[2].small)[2]; expect(small.small).toBeGreaterThan(2 * row); expect(small.smallChip.ms).toBeCloseTo(small.small, 3); expect(small.smallChip.wall).toBeCloseTo(small.small + 4, 3); expect(small.smallChip.end - small.smallChip.begin).toBeCloseTo(small.small, 3);
    }
    // Others hold the chip for 290 ms before one piece of 3 ms, and not after it: right stamps clear the piece, without them the job stops as before.
    for (const clock of clocks) {
      let k = 0; const { g, open, sent, said } = page({ clock, cost: () => 3, get others() { return ++k === 5 ? 290 : 0; } }), d = await open(); if (clock === 'right') { await march(g, d, 40, {}); expect(g.paced.dead).toBe(''); expect(said).toHaveLength(1); expect(said[0]).toMatch(/^GPU STALL .*: 3\.0 ms of 293\.0 on the wall$/); continue; } await expect(march(g, d, 40, {})).rejects.toThrow('cannot be cut took 293 ms'); expect(sent.length).toBe(4);
      const told = JSON.parse(said.find(s => s.startsWith('told: '))!.slice(6)); expect(told).toMatchObject({ kind: 'limit', pass: 'dust march rows 6 to 8, unnamed' }); expect(told.chip).toMatch(says[clock]);
    }
    { const { g, asked } = page(); await (await new g.GPU().requestAdapter()).requestDevice({ requiredFeatures: [] }); expect(asked[0].requiredFeatures).toEqual([]); }
    { const { g, open, said } = page({ cost: () => 500 }), d = await open(); await expect(march(g, d, 40, {})).rejects.toThrow('a submission took 500 ms on the chip'); expect(JSON.parse(said.find(s => s.startsWith('told: '))!.slice(6)).chip).toMatch(/: 500\.0 ms of 500\.0 on the wall$/); }
  });

  it('goes on after a device lost only where the page destroyed it and the job says it does so', () => {
    const src = readFileSync(new URL('../../../../tools/cli/gpu-safe/guard.mjs', import.meta.url), 'utf8'), re = (n: string) => { const m = new RegExp(`^const ${n} = /(.*)/(i?)$`, 'm').exec(src)!; return new RegExp(m[1]!, m[2]); }, own = re('OWN'), lost = re('LOST');
    const mine = '[Almagest GPU] Recovery #1: Graphics device lost (destroyed): Device was destroyed.'; expect(lost.test(mine)).toBe(true); expect(own.test(mine)).toBe(true);
    for (const s of ['[Almagest GPU] Recovery #1: Graphics device lost (unknown): Caused GPU Hang Error', '[Almagest GPU] Graphics device lost (destroyed): Device was destroyed. GPU Hang', 'Graphics device lost (unknown): Device was destroyed.', 'GPUCommandBufferErrorTimeout']) expect(own.test(s), s).toBe(false);
    expect(src).toContain('own = false,'); expect(src).toContain('LOST.test(s) && !(own && OWN.test(s))');
  });
  it('ends the process and its browser at once', async () => {
    const guard = new URL('../../../../tools/cli/gpu-safe/guard.mjs', import.meta.url).href, dir = mkdtempSync(join(tmpdir(), 'stop-'));
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', `import { chromium } from 'playwright'; import { guardPage } from ${JSON.stringify(guard)}; import { softBrowser } from ${JSON.stringify(new URL('../../../../tools/cli/browser/soft-browser.mjs', import.meta.url).href)};
      const b = await softBrowser(chromium, { args: ['--user-agent=' + ${JSON.stringify(dir)}] }), p = await b.newPage(); await guardPage(p, { pace: false, lane: 'test', job: 'blank', build: 'none', probing: true }); await p.goto('about:blank');
      p.on('console', message => { if (message.text().includes('GPU Hang')) console.log('handled after loss'); });
      await p.evaluate(() => { console.error('Graphics device lost (unknown): Caused GPU Hang Error'); return new Promise(() => {}) }); console.log('went on')`],
      { cwd: new URL('../../../..', import.meta.url), env: { ...process.env, GPU_WHOLE_FRAMES: '1', GPU_STOP_FILE: join(dir, 'stopped') }, encoding: 'utf8', timeout: 60000 });
    expect(r.status, r.stderr).toBe(86); expect(r.stdout).not.toContain('went on'); expect(r.stdout).toContain('GPU STOP'); expect(r.stdout).not.toContain('handled after loss');
    expect(spawnSync('ps', ['-axww', '-o', 'command='], { encoding: 'utf8', maxBuffer: 1e8 }).stdout.split('\n').filter(l => l.includes(dir) && !l.startsWith('ps '))).toEqual([]);
  });

  const guardUrl = new URL('../../../../tools/cli/gpu-safe/guard.mjs', import.meta.url).href;
  const job = (env: Record<string, string>, says = '', opt: object = { probing: true }, after = '', stats: object = { marches: 1 }) => { const clean = { ...process.env }; for (const n of ['GPU_STOP_FILE', 'GPU_JOB_STOP', 'GPU_LANE', 'GPU_WHOLE_FRAMES']) delete clean[n];
    return spawnSync(process.execPath, ['--input-type=module', '-e', `import { guardPage, mayStart } from ${JSON.stringify(guardUrl)}; const on = {}; mayStart(); console.log('starts');
      const s = await guardPage({ exposeFunction: async () => {}, on: (n, f) => { on[n] = f }, addInitScript: async () => {}, evaluate: async () => (${JSON.stringify(stats)}) }, { lane: 'a', job: 'disc', build: 'b1', ...${JSON.stringify(opt)} }); if (${JSON.stringify(says)}) on.console({ text: () => ${JSON.stringify(says)} }); console.log('ran'); ${after || 'await s.finish()'}`], { env: { ...clean, ...env }, encoding: 'utf8' }); };

  it('refuses to start where no stop file is named, and says so', () => {
    const r = job({}); expect(r.status).toBe(86); expect(r.stdout).toContain('GPU_STOP_FILE is not set'); expect(r.stdout).not.toContain('starts');
  });

  it('refuses to start while the stop file is there, and leaves it there', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'stop-')), 'stop'); expect(job({ GPU_STOP_FILE: file }).stdout).toContain('ran');
    writeFileSync(file, 'hang'); const r = job({ GPU_STOP_FILE: file }); expect(r.status).toBe(86); expect(r.stdout).toContain('hang'); expect(r.stdout).not.toContain('starts'); expect(existsSync(file)).toBe(true);
  });

  it('stops the next job, in another process, after a loss in this one', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'stop-')), 'stop'), lost = job({ GPU_STOP_FILE: file }, 'Graphics device lost (unknown): Caused GPU Hang Error');
    expect(lost.status).toBe(86); expect(lost.stdout).toContain('starts'); expect(lost.stdout).not.toContain('ran');
    const next = job({ GPU_STOP_FILE: file }); expect(next.status).toBe(86); expect(next.stdout).not.toContain('starts'); expect(next.stdout).toContain('Caused GPU Hang Error');
  });

  it('fails a job that ends without a march through the hook, or without asking', () => {
    const env = { GPU_STOP_FILE: join(mkdtempSync(join(tmpdir(), 'stop-')), 'stop') }, p = { probing: true };
    expect(job(env).status).toBe(0);
    const none = job(env, '', p, '', { marches: 0 }); expect(none.status).toBe(1); expect(none.stderr).toContain('no march came through paced.march');
    expect(job(env, '', { ...p, march: false }, '', { marches: 0 }).status).toBe(0);
    const silent = job(env, '', p, '0'); expect(silent.status).toBe(1); expect(silent.stdout).toContain('ended without finish()');
    expect(existsSync(env.GPU_STOP_FILE)).toBe(false);
  });

  it('refuses a pose, a build or a commit without a probe at a quarter and at half of its size', () => {
    const env = { GPU_STOP_FILE: join(mkdtempSync(join(tmpdir(), 'stop-')), 'stop') }, whole = (opt: object = {}, e: Record<string, string> = env) => { const r = job(e, '', opt); return r.status ? /GPU REFUSED: ([^|]*)/.exec(r.stderr)?.[1] ?? r.stderr : 'ran'; };
    const drawn = (scale: number, ms: number, opt = {}) => { const r = job(env, '', { probing: scale, ...opt }, `(await import(${JSON.stringify(guardUrl)})).judge([['march 1', 90, { at: 'rows 0 to 90', small: 9, smallAt: 'rows 0 to 2', smallChip: { wall: 60, begin: 5, end: 7, ms: 2, says: 'two of sixty' } }], ['trace', ${ms}]], ${scale}, { state: s }); await s.finish()`); return r.status ? r.stderr : 'passed'; };
    expect(whole()).toContain('no probe at 0.25 and 0.5');
    expect(drawn(0.5, 1)).toContain('no probe at 0.25');
    expect(drawn(0.25, 40)).toContain('GPU PROBE REFUSED'); expect(whole()).toContain('0.25 and 0.5');
    expect(drawn(0.25, 1)).toBe('passed'); expect(whole()).toContain('no probe at 0.5');
    expect(drawn(0.5, 4)).toBe('passed'); expect(whole()).toBe('ran');
    { const last = JSON.parse(readFileSync(env.GPU_STOP_FILE + '-probes', 'utf8').trim().split('\n').pop()!); expect(last).toMatchObject({ dearest: 'march 1, rows 0 to 2', ms: 9, chip: { wall: 60, begin: 5, end: 7, ms: 2 } }); }
    expect(whole({ job: 'arm' })).toContain('no probe'); expect(whole({ build: 'b2' })).toContain('no probe'); expect(whole({ lane: 'b' })).toContain('no probe'); expect(whole({ build: '' })).toContain('are needed');
    const allow = ['closure march/cl_near'], o = { job: 'outside', allow }, near = (scale: number, more: string) => job(env, '', { probing: scale, ...o }, `(await import(${JSON.stringify(guardUrl)})).judge([['trace', 1]${more}], ${scale}, { state: s }); await s.finish()`).status, is = ", ['uncut closure march/cl_near', 2]";
    expect(near(0.25, is)).toBe(0); expect(near(0.5, '')).toBe(0); expect(whole({ ...o, allow: [] })).toBe('ran'); expect(whole(o)).toContain('did not run in the probe at 0.5');
    expect(near(0.5, is)).toBe(0); expect(whole(o)).toBe('ran'); expect(whole({ ...o, allow: ['closure march/cl_fill'] })).toContain('cl_fill did not run');
    expect(whole({}, { ...env, GIT_DIR: join(tmpdir(), 'no-such-repository') })).toContain('no probe');
  });

  it('writes who, what and when into the shared file on a loss, and then lets no guarded job start', async () => {
    const guard: any = await import('../../../../tools/cli/gpu-safe/guard.mjs' as string), dir = mkdtempSync(join(tmpdir(), 'stop-')), file = join(dir, 'stopped'), jobFile = join(dir, 'job');
    const names = ['GPU_STOP_FILE', 'GPU_JOB_STOP', 'GPU_WHOLE_FRAMES', 'GPU_LANE'], was = names.map(n => process.env[n]); names.forEach(n => delete process.env[n]); process.env.GPU_STOP_FILE = file; process.env.GPU_JOB_STOP = jobFile;
    const open = async (opt = {}) => { const heard: Record<string, (x: any) => void> = {}, p: any = { heard, script: '', left: 0 };
      p.state = await guard.guardPage({ exposeFunction: async (_: string, f: any) => { p.tell = f; }, on: (n: string, f: any) => { heard[n] = f; }, addInitScript: async (x: any) => { p.script = x.content; } }, { lane: 'inside-shells', job: 'disc still', build: 'b1', probing: true, end: () => { p.left++; }, ...opt }); return p; };
    try {
      await expect(open({ lane: '' })).rejects.toThrow('whose job'); await expect(open({ pace: false })).rejects.toThrow('GPU_WHOLE_FRAMES');
      const slow = await open(); expect(slow.script).toContain('"job":"disc still"'); slow.heard.console({ text: () => 'an ordinary error' }); expect(slow.left).toBe(0);
      const x = await open(), wait = x.state.race(new Promise(() => { }));
      slow.heard.console({ text: () => 'GPU STOP ' + JSON.stringify({ kind: 'limit', why: 'took 150 ms', pass: 'trace', chip: 'chip began 1.0, ended 4.0: 3.0 ms of 150.0 on the wall' }) }); expect(JSON.parse(readFileSync(jobFile, 'utf8')).chip).toContain('3.0 ms of 150.0'); expect(slow.left).toBe(1); expect(existsSync(file)).toBe(false); expect(readFileSync(jobFile, 'utf8')).toContain('took 150 ms');
      x.heard.console({ text: () => 'GPU STOP ' + JSON.stringify({ kind: 'lost', why: 'device lost (unknown): Caused GPU Hang Error', pass: 'dust march rows 400 to 402, denseN' }) }); x.heard.console({ text: () => 'Graphics device lost' }); x.tell('again');
      await expect(wait).rejects.toThrow('GPU STOP'); expect(x.left).toBe(1);
      const lines = readFileSync(file, 'utf8').trim().split('\n').map(l => JSON.parse(l)); expect(lines).toHaveLength(1);
      expect(lines[0]).toMatchObject({ lane: 'inside-shells', pose: 'disc still', pass: 'dust march rows 400 to 402, denseN', reason: 'device lost (unknown): Caused GPU Hang Error' }); expect(lines[0].utc).toMatch(/^\d{4}-\d\d-\d\dT.*Z$/);
    } finally { names.forEach((n, i) => { if (was[i] === undefined) delete process.env[n]; else process.env[n] = was[i]; }); }
  });
});
