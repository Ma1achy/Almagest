// The profiler's ear: it wraps one graphics device from outside, so every pass, upload, compile and buffer is seen, whoever made it,
// and the engine needs no slot and no line for it. What was wrapped is unwrapped by `remove`; without a tap nothing of this runs.
//
// Stamps: each pass gets two. They are resolved in a command buffer of the tap's own, after the frame. A stamp may be missing, zero or
// backwards (the specification allows it): such a pass is dropped and counted, never read as free. What begins and ends says is kept
// raw; passes overlap on tile-based chips, and timeline.ts deals with that.
import { heard } from '../../core/spawn';
import { textureBytes } from '../../engine/gpu/memory-tracker';
import { belongs } from './modules';

export interface PassRecord { name: string; pipelines: string[]; kind: 'compute' | 'render'; dispatches: number; draws: number; /** False for work that came between two frames. */ inFrame: boolean; begin: bigint; end: bigint; ok: boolean }
export interface CompileRecord { name: string; ms: number; background: boolean; /** Page clock. */ at: number }
export interface FrameRecord {
  index: number; at: number; passes: PassRecord[]; compiles: CompileRecord[];
  /** Bytes written by the page, by module. */ bytes: Record<string, number>; uploads: number; uploadMs: number; submits: number; submitMs: number; encodeMs: number;
  dispatches: number; groups: number; draws: number; vertices: number; /** Work whose size the chip itself decides. */ indirect: number;
  /** Passes that found no room for stamps. */ unstamped: number;
}
export interface TapOptions {
  resources?: import('./frame-resources').FrameResources;
  /** Time the passes. */ stamps?: boolean;
  /** Give every dispatch a pass of its own, to see inside a pass of many kernels. The frame is then no longer the engine's own. */ split?: boolean;
  /** Leave out work of pipelines with these names: what the frame saves without it. The picture is then not valid. */ drop?: RegExp | null;
  now?: () => number;
  boundary?: (encoder: GPUCommandEncoder, point: 'before' | 'after', label: string) => void;
}
const PAIRS = 512, RING = 6;
interface Seat { set: GPUQuerySet; resolve: GPUBuffer; read: GPUBuffer; busy: boolean; used: number }
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const blank = (index: number, at: number): FrameRecord => ({ index, at, passes: [], compiles: [], bytes: {}, uploads: 0, uploadMs: 0, submits: 0, submitMs: 0, encodeMs: 0, dispatches: 0, groups: 0, draws: 0, vertices: 0, indirect: 0, unstamped: 0 });
const short = (code: string) => { let h = 2166136261; for (let i = 0; i < code.length; i++) h = Math.imul(h ^ code.charCodeAt(i), 16777619); return (h >>> 0).toString(16).padStart(8, '0').slice(0, 4); };
/** The first function above the wrappers: `Class.method`, or a file. */
export function caller(stack: string | undefined): string {
  for (const l of (stack ?? '').split('\n').slice(1)) {
    if (/\btap\b|\bTap\b|memory-tracker|GpuMemoryTracker|pass-graph|submit-budget|splitEncoder|\bscope\b|\[as create|Object\.create(Buffer|Texture)|GPUDevice/.test(l)) continue;
    const name = /at (?:async )?(?:new )?([\w$.<>]+) \(/.exec(l)?.[1] ?? /([\w-]+\.[cm]?[jt]s)/.exec(l)?.[1]; if (name && !/^(Object\.)?(<anonymous>|track|next|create|wrap)$/.test(name)) return name.replace(/^_+/, '');
  }
  return '';
}

export class Tap {
  readonly frames: FrameRecord[] = [];
  /** Live bytes by module, and their peak together. */
  readonly owners = new Map<string, number>(); live = 0; peak = 0;
  readonly canStamp: boolean;
  private current: FrameRecord | null = null;
  private inFrame = false;
  private seats: Seat[] = [];
  private seat: Seat | null = null;
  private readonly slots = new WeakMap<PassRecord, number>();
  private readonly sent = new WeakSet<PassRecord>();
  private readonly holds = new WeakMap<object, PassRecord[]>();
  private readonly names = new WeakMap<object, string>();
  private readonly tags = new WeakMap<object, string>();
  private readonly undo: (() => void)[] = [];
  private readonly pending = new Set<Promise<void>>();
  private readonly now: () => number;
  private live_ = true;

  readonly inventory?: import('./frame-resources').FrameResources;
  constructor(private readonly device: GPUDevice, public options: TapOptions = {}) {
    this.now = options.now ?? (() => performance.now());
    this.canStamp = device.features?.has('timestamp-query') ?? false;
    this.inventory = options.resources;
    this.wrapDevice();
  }

  // ---- frames

  /** Everything from here to the next `begin` belongs to frame `index`; what comes after `end` is marked as between frames. */
  begin(index: number) { this.close(); this.current = blank(index, this.now()); this.inFrame = true; if (this.options.stamps && this.canStamp) this.seat = this.takeSeat(); }
  end() { this.inFrame = false; }
  /** Closes the last frame and waits for all stamps. */
  async finish(): Promise<FrameRecord[]> { this.close(); await Promise.all(this.pending); return this.frames.splice(0); }
  /** Puts back what was wrapped. Things already made keep a thin wrapper that only passes on. */
  remove() { this.inventory?.remove(); this.live_ = false; for (const f of this.undo.splice(0).reverse()) f(); for (const s of this.seats) { s.set.destroy?.(); s.resolve.destroy(); s.read.destroy(); } this.seats = []; this.seat = null; this.current = null; }

  private raw<T>(name: string): T { return (this.originals.get(name) ?? (this.device as Any)[name].bind(this.device)) as T; }
  private readonly originals = new Map<string, unknown>();

  private takeSeat(): Seat | null {
    const free = this.seats.find(s => !s.busy); if (free) { free.busy = true; free.used = 0; return free; }
    if (this.seats.length >= RING) return null;
    const make = this.raw<GPUDevice['createBuffer']>('createBuffer'), size = 16 * PAIRS;
    const seat: Seat = { set: this.raw<GPUDevice['createQuerySet']>('createQuerySet')({ type: 'timestamp', count: 2 * PAIRS }), resolve: make({ label: 'measure: stamps', size, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }),
      read: make({ label: 'measure: stamps out', size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), busy: true, used: 0 };
    this.seats.push(seat); return seat;
  }

  private close() {
    const f = this.current, seat = this.seat; this.current = null; this.seat = null; this.inFrame = false; if (!f) return;
    this.frames.push(f); if (!seat) return;
    // A pass that was recorded and never sent would show the stamps of a frame long gone.
    const timed = f.passes.filter(p => this.slots.has(p) && this.sent.has(p)); if (!seat.used || !timed.length) { seat.busy = false; return; }
    const enc = this.raw<GPUDevice['createCommandEncoder']>('createCommandEncoder')({ label: 'measure: stamps' }), bytes = 16 * seat.used;
    enc.resolveQuerySet(seat.set, 0, 2 * seat.used, seat.resolve, 0); enc.copyBufferToBuffer(seat.resolve, 0, seat.read, 0, bytes);
    (this.originals.get('submit') as GPUQueue['submit'])([enc.finish()]);
    const done = seat.read.mapAsync(GPUMapMode.READ, 0, bytes).then(() => {
      const t = new BigUint64Array(seat.read.getMappedRange(0, bytes).slice(0)); seat.read.unmap();
      for (const p of timed) { const k = this.slots.get(p)!; p.begin = t[2 * k]!; p.end = t[2 * k + 1]!; p.ok = p.begin > 0n && p.end >= p.begin; }
      seat.busy = false;
    }, () => { /* the device is gone: these passes stay without a time */ });
    this.pending.add(done); heard(done.then(() => this.pending.delete(done)), 'A reading of the passes\' times was not cleared');
  }

  // ---- the device

  private wrap(on: Any, name: string, make: (old: Any) => Any, key = name) {
    if (typeof on?.[name] !== 'function') return;
    const own = Object.getOwnPropertyDescriptor(on, name), old = on[name].bind(on); this.originals.set(key, old); const mine = make(old); on[name] = mine;
    this.undo.push(() => { if (on[name] !== mine) return; if (own) Object.defineProperty(on, name, own); else delete on[name]; });
  }
  private wrapDevice() {
    const d = this.device as Any, q = d.queue;
    this.wrap(d, 'createQuerySet', old => old);
    this.wrap(d, 'createShaderModule', old => (x: Any) => { const m = old(x); this.names.set(m, x.label || `unnamed ${short(x.code ?? '')}`); return m; });
    const nameOf = (x: Any) => { const s = x.compute ?? x.fragment ?? x.vertex, m = s?.module; return `${(m && this.names.get(m)) ?? 'unknown'}/${s?.entryPoint ?? 'main'}`; };
    for (const n of ['createComputePipeline', 'createRenderPipeline']) {
      this.wrap(d, n, old => (x: Any) => { const t = this.now(), p = old(x), name = nameOf(x); this.names.set(p, name); this.compiled(name, this.now() - t, false); return p; });
      this.wrap(d, `${n}Async`, old => async (x: Any) => { const t = this.now(), p = await old(x), name = nameOf(x); this.names.set(p, name); this.compiled(name, this.now() - t, true); return p; });
    }
    this.wrap(d, 'createBuffer', old => (x: Any) => this.own(old(x), x.size, x.label));
    const book = this.inventory;
    this.wrap(d, 'createTexture', old => (x: Any) => { const t = this.own(old(x), textureBytes(x), x.label); book?.texture(t, x); return t; });
    if (book) this.wrap(d, 'createBindGroup', old => (x: Any) => { const group = old(x); book.group(group, x); return group; });
    this.wrap(d, 'createCommandEncoder', old => (x: Any) => this.encoder(old(x)));
    this.wrap(q, 'submit', old => (list: Iterable<GPUCommandBuffer>) => {
      const all = [...list], t = this.now(), r = old(all); if (this.current) { this.current.submits++; this.current.submitMs += this.now() - t; }
      for (const c of all) for (const p of this.holds.get(c) ?? []) this.sent.add(p); return r;
    });
    this.wrap(q, 'writeBuffer', old => (b: Any, at: number, data: Any, from?: number, n?: number) => {
      const size = ArrayBuffer.isView(data) ? (data as Any).BYTES_PER_ELEMENT ?? 1 : 1, t = this.now(); old(b, at, data, from, n); const bytes = n === undefined ? data.byteLength - (from ?? 0) * size : n * size;
      this.uploaded(b, bytes, t);
      if (book?.active) book.write(b, at, data, (from ?? 0) * size, bytes);
    });
    this.wrap(q, 'writeTexture', old => (to: Any, data: Any, layout: Any, size: Any) => { const t = this.now(); old(to, data, layout, size); this.uploaded(to.texture, data.byteLength - (layout?.offset ?? 0), t); });
  }
  private compiled(name: string, ms: number, background: boolean) { this.current?.compiles.push({ name, ms, background, at: this.now() }); }
  private uploaded(to: object, bytes: number, since: number) {
    const f = this.current; if (!f) return; const who = this.tags.get(to) ?? 'other';
    f.uploads++; f.uploadMs += this.now() - since; f.bytes[who] = (f.bytes[who] ?? 0) + bytes;
  }
  private own<T extends { destroy(): void }>(thing: T, bytes: number, label?: string): T {
    const who = belongs(label, caller(new Error().stack)).module; this.tags.set(thing, who);
    const add = (n: number) => { this.owners.set(who, (this.owners.get(who) ?? 0) + n); this.live += n; this.peak = Math.max(this.peak, this.live); };
    add(bytes); let gone = false; const old = thing.destroy?.bind(thing);
    try { thing.destroy = () => { if (!gone) { gone = true; add(-bytes); } old?.(); }; } catch { /* a read-only destroy: counted until the end */ }
    return thing;
  }

  private encoder(enc: Any): Any {
    const mine: PassRecord[] = [];
    for (const kind of ['compute', 'render'] as const) {
      const name = kind === 'compute' ? 'beginComputePass' : 'beginRenderPass', old = enc[name].bind(enc);
      enc[name] = (x?: Any) => {
        const boundary = this.live_ && this.options.boundary;
        if (boundary) boundary(enc, 'before', x?.label ?? '');
        const pass = this.live_ && this.current ? this.pass(old,x,kind,mine) : old(x);
        if (boundary) {
          const end = pass.end.bind(pass);
          pass.end = () => { end(); boundary(enc, 'after', x?.label ?? ''); };
        }
        return pass;
      };
    }
    const finish = enc.finish.bind(enc); enc.finish = (x?: Any) => { const c = finish(x); this.holds.set(c, mine); return c; };
    return enc;
  }

  private stamped(x: Any, r: PassRecord): Any {
    const f = this.current!, seat = this.seat; if (!this.options.stamps || !seat) return x;
    // A pass has room for one clock. One that the engine stamps itself keeps it, and is counted here as without.
    if (x?.timestampWrites || seat.used >= PAIRS) { f.unstamped++; return x; }
    const k = seat.used++; this.slots.set(r, k);
    return { ...x, timestampWrites: { querySet: seat.set, beginningOfPassWriteIndex: 2 * k, endOfPassWriteIndex: 2 * k + 1 } };
  }
  private pass(begin: (x?: Any) => Any, x: Any, kind: 'compute' | 'render', mine: PassRecord[]): Any {
    const f = this.current!, drop = this.options.drop;
    const open = () => { const r: PassRecord = { name: x?.label ?? '', pipelines: [], kind, dispatches: 0, draws: 0, inFrame: this.inFrame, begin: 0n, end: 0n, ok: false }; f.passes.push(r); mine.push(r); return r; };
    if (kind === 'compute' && this.options.split && !x?.timestampWrites) return this.splitPass(begin, x, open);
    const r = open(), p = begin(this.stamped(x, r)); let left = false;
    if (this.inventory?.active) this.inventory.pass(r, p, x);
    const set = p.setPipeline.bind(p); p.setPipeline = (pipe: Any) => { const n = this.names.get(pipe) ?? pipe?.label ?? ''; if (n && !r.pipelines.includes(n)) r.pipelines.push(n); left = !!drop?.test(n); set(pipe); };
    const count = (name: string, note: (...a: number[]) => void) => { if (typeof p[name] !== 'function') return; const old = p[name].bind(p); p[name] = (...a: Any[]) => { if (left) return; note(...a); old(...a); }; };
    if (kind === 'compute') {
      count('dispatchWorkgroups', (a, b = 1, c = 1) => { r.dispatches++; f.dispatches++; f.groups += a! * b * c; });
      count('dispatchWorkgroupsIndirect', () => { r.dispatches++; f.dispatches++; f.indirect++; });
    } else {
      for (const n of ['draw', 'drawIndexed']) count(n, (a, b = 1) => { r.draws++; f.draws++; f.vertices += a! * b; });
      for (const n of ['drawIndirect', 'drawIndexedIndirect']) count(n, () => { r.draws++; f.draws++; f.indirect++; });
    }
    return p;
  }
  /** Stands in for a compute pass and gives each dispatch a real one, with the state it had. */
  private splitPass(begin: (x?: Any) => Any, x: Any, open: () => PassRecord): Any {
    const f = this.current!, groups = new Map<number, Any[]>(); let pipe: Any = null;
    const go = (name: string, a: Any[]) => {
      const n = this.names.get(pipe) ?? pipe?.label ?? ''; if (this.options.drop?.test(n)) return;
      const r = open(); r.pipelines.push(n); r.dispatches = 1; f.dispatches++; if (name === 'dispatchWorkgroups') f.groups += a[0] * (a[1] ?? 1) * (a[2] ?? 1); else f.indirect++;
      const p = begin(this.stamped(x, r)); p.setPipeline(pipe); for (const [i, g] of groups) p.setBindGroup(i, ...g); p[name](...a); p.end();
    };
    return { label: x?.label ?? '', setPipeline: (p: Any) => { pipe = p; }, setBindGroup: (i: number, ...g: Any[]) => { groups.set(i, g.map(v => ArrayBuffer.isView(v) ? (v as Any).slice() : Array.isArray(v) ? [...v] : v)); },
      dispatchWorkgroups: (...a: Any[]) => go('dispatchWorkgroups', a), dispatchWorkgroupsIndirect: (...a: Any[]) => go('dispatchWorkgroupsIndirect', a), pushDebugGroup() {}, popDebugGroup() {}, insertDebugMarker() {}, end() {} };
  }
}

/** Taps every device the page opens from now on, before the engine sees it: buffers and shaders made at the start count too. */
export function tapDevices(options: TapOptions, found: (tap: Tap, device: GPUDevice) => void): void {
  const proto = (globalThis as Any).GPUAdapter?.prototype; if (!proto) return; const old = proto.requestDevice;
  proto.requestDevice = async function (x?: Any) { const d = await old.call(this, x); found(new Tap(d, options), d); return d; };
}
