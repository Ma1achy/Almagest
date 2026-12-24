// From raw stamps to answers. Passes overlap, so nothing here adds pass times up: a frame's time on the chip is the union of its
// passes, and overlap, gaps and what no stamp covers are lines of their own.
import { belongs } from './modules';
import { clockStep, median, round, spread, type Spread } from './stats';
import type { Bar, Burst, Profile, ProfileLine } from './schema';
import type { FrameRecord, PassRecord } from './tap';

export interface Lane { begin: number; end: number }
export interface Cover { /** First begin to last end. */ span: number; covered: number; overlap: number; gap: number; /** For each lane, the time when no other ran. */ alone: number[] }
export function cover(lanes: readonly Lane[]): Cover {
  const alone = lanes.map(() => 0); if (!lanes.length) return { span: 0, covered: 0, overlap: 0, gap: 0, alone };
  const at = [...new Set(lanes.flatMap(l => [l.begin, l.end]))].sort((a, b) => a - b); let covered = 0, overlap = 0;
  for (let i = 0; i + 1 < at.length; i++) {
    const a = at[i]!, b = at[i + 1]!, on: number[] = []; lanes.forEach((l, k) => { if (l.begin <= a && l.end >= b) on.push(k); });
    if (on.length) covered += b - a; if (on.length > 1) overlap += b - a; if (on.length === 1) alone[on[0]!]! += b - a;
  }
  const span = at[at.length - 1]! - at[0]!; return { span, covered, overlap, gap: span - covered, alone };
}

export const passName = (p: PassRecord) => p.name && p.pipelines.length ? `${p.name} (${p.pipelines.map(n => n.split('/').at(-1)).join(' + ')})` : p.name || p.pipelines.join(' + ') || 'empty pass';
const about = (p: PassRecord) => belongs(...p.pipelines, p.name);

/** Union of the passes of one frame in ms; null where a pass that should have a time has none, since the rest would look cheaper than it is. */
export function frameGpuMs(f: FrameRecord): number | null {
  const own = f.passes.filter(p => p.inFrame), ok = own.filter(p => p.ok); if (!ok.length || ok.length < own.length) return null;
  const from = ok.reduce((m, p) => p.begin < m ? p.begin : m, ok[0]!.begin); return round(cover(ok.map(p => ({ begin: Number(p.begin - from) / 1e6, end: Number(p.end - from) / 1e6 }))).covered);
}

export type Accounted = Pick<Profile, 'account' | 'passes' | 'modules' | 'timeline' | 'cpu' | 'bursts' | 'counters' | 'stamped' | 'dropped'>;
/** `costs`: ms from completion to completion of the same frames, where they were timed. */
export function account(frames: readonly FrameRecord[], costs: readonly number[] = [], cpuMs: readonly number[] = []): Accounted & { stampNs: number | null } {
  const byPass = new Map<string, { module: string; spans: number[]; alone: number[]; n: number }>(), byModule = new Map<string, { spans: number[]; alone: number[]; n: number }>();
  const covers: Cover[] = [], steps: number[] = [], bursts = new Map<string, Burst>(); let dropped = 0, stamped = 0, timeline: Bar[] = [];
  const note = (cause: string, x: Partial<Burst>, seen: Set<string>) => { let b = bursts.get(cause); if (!b) bursts.set(cause, b = { cause, count: 0, frames: 0, cpuMs: 0, gpuMs: 0, bytes: 0 });
    b.count++; b.cpuMs += x.cpuMs ?? 0; b.gpuMs += x.gpuMs ?? 0; b.bytes += x.bytes ?? 0; if (!seen.has(cause)) { seen.add(cause); b.frames++; } };
  const whole = frames.map(f => f.passes.filter(p => p.ok)), mid = median(whole.map(w => w.length)); let nearest = Infinity;
  frames.forEach((f, i) => {
    const seen = new Set<string>(), ok = whole[i]!; dropped += f.passes.length - ok.length;
    for (const c of f.compiles) note('shader compile', { cpuMs: c.background ? 0 : c.ms }, seen);
    for (const p of f.passes) { const b = p.inFrame ? about(p).burst : about(p).burst ?? 'between frames'; if (b) note(b, { gpuMs: p.ok ? Number(p.end - p.begin) / 1e6 : 0 }, seen); }
    if (!ok.length) return; stamped++;
    const from = ok.reduce((m, p) => p.begin < m ? p.begin : m, ok[0]!.begin), lanes = ok.map(p => ({ begin: Number(p.begin - from) / 1e6, end: Number(p.end - from) / 1e6 })), c = cover(lanes); covers.push(c);
    for (const p of ok) steps.push(Number(p.begin - from), Number(p.end - from));
    const pass = new Map<string, { module: string; lanes: Lane[]; alone: number }>(), module = new Map<string, { lanes: Lane[]; alone: number }>();
    ok.forEach((p, k) => {
      const n = passName(p), m = about(p).module; let a = pass.get(n); if (!a) pass.set(n, a = { module: m, lanes: [], alone: 0 }); a.lanes.push(lanes[k]!); a.alone += c.alone[k]!;
      let b = module.get(m); if (!b) module.set(m, b = { lanes: [], alone: 0 }); b.lanes.push(lanes[k]!);
    });
    for (const [n, a] of pass) { let t = byPass.get(n); if (!t) byPass.set(n, t = { module: a.module, spans: [], alone: [], n: 0 }); t.spans.push(cover(a.lanes).covered); t.alone.push(a.alone); t.n += a.lanes.length; }
    for (const [n, a] of module) {
      // Alone means without other modules: overlap inside one module is its own.
      const others = cover(ok.flatMap((p, k) => about(p).module === n ? [] : [lanes[k]!])).covered; let t = byModule.get(n); if (!t) byModule.set(n, t = { spans: [], alone: [], n: 0 });
      t.spans.push(cover(a.lanes).covered); t.alone.push(Math.max(0, c.covered - others)); t.n += a.lanes.length;
    }
    // The picture of a frame: the one nearest the usual number of passes and the usual time.
    const far = Math.abs(ok.length - mid); if (far < nearest) { nearest = far; timeline = ok.map((p, k) => ({ pass: passName(p), module: about(p).module, pipelines: p.pipelines, begin: round(lanes[k]!.begin), end: round(lanes[k]!.end) })); }
  });
  const line = (name: string, module: string, t: { spans: number[]; alone: number[]; n: number }): ProfileLine => ({ name, module, span: spread(t.spans)!, aloneMs: round(median(t.alone)), perFrame: round(t.n / frames.length, 2) });
  const order = (a: ProfileLine, b: ProfileLine) => b.span.p50 * Math.min(1, b.perFrame) - a.span.p50 * Math.min(1, a.perFrame), mids = (f: (c: Cover) => number) => median(covers.map(f)), sum = (f: (r: FrameRecord) => number) => round(frames.reduce((s, r) => s + f(r), 0) / Math.max(1, frames.length), 2);
  const frameMs = costs.length ? median(costs) : NaN;
  return {
    account: covers.length ? { frameMs: Number.isFinite(frameMs) ? round(frameMs) : round(mids(c => c.span)), coveredMs: round(mids(c => c.covered)), overlapMs: round(mids(c => c.overlap)), gapMs: round(mids(c => c.gap)), unaccountedMs: round(Math.max(0, (Number.isFinite(frameMs) ? frameMs : mids(c => c.span)) - mids(c => c.covered))) } : null,
    passes: [...byPass].map(([n, t]) => line(n, t.module, t)).sort(order), modules: [...byModule].map(([n, t]) => line(n, n, t)).sort(order), timeline,
    cpu: { frame: spread(cpuMs) as Spread | null, uploads: spread(frames.map(f => f.uploadMs)), submits: spread(frames.map(f => f.submitMs)) },
    bursts: [...bursts.values()].map(b => ({ ...b, cpuMs: round(b.cpuMs), gpuMs: round(b.gpuMs) })).sort((a, b) => b.gpuMs + b.cpuMs - a.gpuMs - a.cpuMs),
    counters: { passes: sum(f => f.passes.length), dispatches: sum(f => f.dispatches), workgroups: sum(f => f.groups), draws: sum(f => f.draws), vertices: sum(f => f.vertices), 'sized by the chip': sum(f => f.indirect), submissions: sum(f => f.submits), uploads: sum(f => f.uploads), 'bytes uploaded': sum(f => Object.values(f.bytes).reduce((a, b) => a + b, 0)), 'pipelines made': sum(f => f.compiles.length), 'passes without a stamp': sum(f => f.unstamped) },
    stamped, dropped, stampNs: clockStep(steps),
  };
}
