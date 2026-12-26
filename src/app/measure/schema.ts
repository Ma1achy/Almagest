// What a run writes. One file a run, plain JSON; a reader refuses another version.
import type { Comparison } from './compare';
import type { Contention, State } from './contention';
import type { Difference, Flicker, Ghost } from './picture';
import type { FpsSummary, Misses, Spread } from './stats';

export const SCHEMA = 'almagest.measure', VERSION = 2;

export interface Machine {
  /** Name the system gives its graphics chip ("Apple M3 Pro"), or the browser's where there is no other. Budgets belong to it. */ gpu: string;
  adapter: 'hardware' | 'software'; vendor: string; architecture: string;
  os: string; browser: string; cores: number; /** Load of the processors when it began and ended; null if unknown. */ load: [number | null, number | null];
  dpr: number; refreshHz: number | null; features: string[];
}
export interface Clock { /** Step of the page's clock, ms. */ pageMs: number; /** Step of the chip's stamps, ns; null without stamps. */ stampNs: number | null }
export interface Build { name: string; commit: string | null; dirty: boolean | null }
export interface Size { width: number; height: number }

export interface FrameNumbers {
  /** ms from one completion to the next, sent when at most one frame is in flight (free), or between display callbacks (display). */ cost: Spread | null;
  /** Pictures a second from frame costs: median and the worst hundredth (1% low). */ fps: FpsSummary;
  /** ms from the pose being set to the completion of its frame. Free running hides this, so it stands by itself. */ latency: Spread | null;
  cpu: Spread | null; /** Union of the passes' stamps. */ gpu: Spread | null;
  misses: Misses[]; longestStallMs: number | null; drawn: number; asked: number;
}
export interface Quality {
  /** Each kept frame against the settled one. */ frames: { index: number; moving: boolean; error: Difference; ghost: Ghost | null; flicker: Flicker | null; files: { shown: string; reference: string; difference: string } | null }[];
  /** Worst over the frames. */ moving: QualityLine | null; still: QualityLine | null;
}
export interface QualityLine { over2: number; seen: number; strong: number; detail: number | null; ghost: number | null; flicker: number | null }
export interface Memory { liveBytes: number; peakBytes: number; owners: Record<string, number> }
export interface Uploads { perFrame: Spread | null; by: Record<string, number> }

export interface Run {
  id: string; scene: string; /** Universe address of the place (UnG ... / UnS ...). */ address: string; move: string; arm: 'A' | 'B' | null; group: number | null; build: string; settings: Record<string, unknown>; size: Size;
  /** Resolution really drawn by the engine (accounting for internal render scale). */ drawnSize: Size;
  drive: 'free' | 'display' | 'replay'; pace: 'whole' | 'paced'; status: 'ok' | 'not ready' | 'failed' | 'void'; why: string | null;
  frames: FrameNumbers | null; load: { firstMs: number | null; settledMs: number | null } | null;
  /** Median milliseconds by part (GPU modules/passes when stamped, else CPU). */ partsMs: Record<string, number> | null;
  /** Plain-English names of engine parts still loading or refining; empty when settled. */ stillLoading: string[];
  memory: Memory | null; uploads: Uploads | null; quality: Quality | null; counters: Record<string, number> | null;
  /** Frame by frame, by index. */ raw: { cost: (number | null)[]; latency: (number | null)[]; cpu: (number | null)[]; gpu: (number | null)[]; upload: number[] } | null;
}
export interface CompareRecord extends Comparison { scene: string; move: string; a: string; b: string; quality: { a: QualityLine | null; b: QualityLine | null } }

export interface Bar { pass: string; module: string; pipelines: string[]; /** ms from the frame's first stamp. */ begin: number; end: number }
export interface ProfileLine { name: string; module: string; /** Spread over frames of the time its stamps span; these overlap and do not add up. */ span: Spread; /** Median time when nothing else of ours ran. */ aloneMs: number; perFrame: number }
export interface Burst { cause: string; count: number; frames: number; cpuMs: number; gpuMs: number; bytes: number }
export interface Profile {
  scene: string; move: string; size: Size; frames: number;
  /** Median ms of a frame: what passes cover, what two or more cover at once, gaps between them, and the rest of the frame no stamp accounts for; that is below zero where two frames in flight overlap on the chip. */
  account: { frameMs: number; coveredMs: number; overlapMs: number; gapMs: number; unaccountedMs: number } | null;
  passes: ProfileLine[]; modules: ProfileLine[]; timeline: Bar[]; cpu: Record<string, Spread | null>; bursts: Burst[]; counters: Record<string, number>;
  /** Frames with stamps, and stamps thrown away (backwards, zero, no room). */ stamped: number; dropped: number;
  switches: { name: string; how: 'setting' | 'dropped passes'; frameMs: number | null; verdict: Comparison['typical'] }[];
  sizes: { width: number; height: number; medianMs: number }[]; perMegapixelMs: number | null; fixedMs: number | null;
  heat: { file: string; unit: string; p50: number; p99: number; most: number;
    frame?: ReturnType<import('./frame-resources').FrameResources['report']> | null;
    rows?: ReturnType<typeof import('../../engine/volume/march-view').marchWork>['rows'];
    time?: { file: string; maxMs: number; hottest: string } | null } | null;
}
export interface Overhead { off: Comparison['typical'] | null; stamps: Comparison['typical'] | null }

export interface Result {
  schema: typeof SCHEMA; version: typeof VERSION; id: string; at: string; seconds: number;
  scenes: string; machine: Machine; clock: Clock; builds: Build[]; chip: Contention & { useBefore: number | null };
  runs: Run[]; compares: CompareRecord[]; profiles: Profile[]; overhead: Overhead | null; notes: string[];
}

// ---- reading

type Check = (v: unknown, at: string, faults: string[]) => void;
const kind = (name: string): Check => (v, at, f) => { if (typeof v !== name || (name === 'number' && !Number.isFinite(v))) f.push(`${at}: not a ${name}`); };
const num = kind('number'), str = kind('string'), bool = kind('boolean'), any: Check = () => {};
const none = (c: Check): Check => (v, at, f) => { if (v !== null) c(v, at, f); };
const list = (c: Check): Check => (v, at, f) => { if (!Array.isArray(v)) f.push(`${at}: not a list`); else v.forEach((x, i) => c(x, `${at}[${i}]`, f)); };
const table = (c: Check): Check => (v, at, f) => { if (typeof v !== 'object' || !v || Array.isArray(v)) f.push(`${at}: not a table`); else for (const [k, x] of Object.entries(v)) c(x, `${at}.${k}`, f); };
const one = (...of: unknown[]): Check => (v, at, f) => { if (!of.includes(v)) f.push(`${at}: ${JSON.stringify(v)} is none of ${of.join(', ')}`); };
const shape = (s: Record<string, Check>): Check => (v, at, f) => { if (typeof v !== 'object' || !v) { f.push(`${at}: not an object`); return; } for (const [k, c] of Object.entries(s)) c((v as Record<string, unknown>)[k], `${at}.${k}`, f); };

const spread = shape({ n: num, p50: num, p95: num, p99: num, worst: num }), fps = shape({ median: none(num), worstHundredth: none(num) }), size = shape({ width: num, height: num }), miss = shape({ hz: num, frames: num, missed: num, share: num, longestRun: num });
const verdict = shape({ word: one('faster', 'slower', 'cannot tell'), percent: none(num), lo: none(num), hi: none(num), level: num, groups: num, groupsFor5: none(num), why: str });
const quality = shape({ over2: num, seen: num, strong: num, detail: none(num), ghost: none(num), flicker: none(num) });
const pline = shape({ name: str, module: str, span: spread, aloneMs: num, perFrame: num });
const run = shape({ id: str, scene: str, address: str, move: str, arm: one('A', 'B', null), group: none(num), build: str, settings: table(any), size, drawnSize: size, drive: one('free', 'display', 'replay'), pace: one('whole', 'paced'),
  status: one('ok', 'not ready', 'failed', 'void'), why: none(str),
  frames: none(shape({ cost: none(spread), fps, latency: none(spread), cpu: none(spread), gpu: none(spread), misses: list(miss), longestStallMs: none(num), drawn: num, asked: num })),
  load: none(shape({ firstMs: none(num), settledMs: none(num) })), partsMs: none(table(num)), stillLoading: list(str),
  memory: none(shape({ liveBytes: num, peakBytes: num, owners: table(num) })), uploads: none(shape({ perFrame: none(spread), by: table(num) })),
  quality: none(shape({ frames: list(shape({ index: num, moving: bool })), moving: none(quality), still: none(quality) })), counters: none(table(num)),
  raw: none(shape({ cost: list(none(num)), latency: list(none(num)), cpu: list(none(num)), gpu: list(none(num)), upload: list(num) })) });
const result = shape({ schema: one(SCHEMA), version: one(VERSION), id: str, at: str, seconds: num, scenes: str,
  machine: shape({ gpu: str, adapter: one('hardware', 'software'), vendor: str, architecture: str, os: str, browser: str, cores: num, load: list(none(num)), dpr: num, refreshHz: none(num), features: list(str) }),
  clock: shape({ pageMs: num, stampNs: none(num) }), builds: list(shape({ name: str, commit: none(str), dirty: none(bool) })),
  chip: shape({ state: one('clean', 'contended', 'unknown'), why: list(str), bestMs: none(num), slowdown: none(num), driftPercent: none(num), useBefore: none(num) }),
  runs: list(run), compares: list(shape({ scene: str, move: str, a: str, b: str, typical: verdict, tail: verdict, quality: shape({ a: none(quality), b: none(quality) }) })),
  profiles: list(shape({ scene: str, move: str, size, frames: num, account: none(shape({ frameMs: num, coveredMs: num, overlapMs: num, gapMs: num, unaccountedMs: num })), passes: list(pline), modules: list(pline),
    timeline: list(shape({ pass: str, module: str, begin: num, end: num })), cpu: table(none(spread)), bursts: list(shape({ cause: str, count: num, frames: num, cpuMs: num, gpuMs: num, bytes: num })), counters: table(num), stamped: num, dropped: num,
    switches: list(shape({ name: str, how: str, frameMs: none(num), verdict })), sizes: list(shape({ width: num, height: num, medianMs: num })), perMegapixelMs: none(num), fixedMs: none(num),
    heat: none(shape({ file: str, unit: str, p50: num, p99: num, most: num })) })),
  overhead: none(shape({ off: none(verdict), stamps: none(verdict) })), notes: list(str) });

/** Faults of a value that should be a Result; empty when it is one. */
export function faults(v: unknown): string[] { const f: string[] = []; result(v, 'result', f); return f; }
export function read(json: string): Result { const v: unknown = JSON.parse(json), f = faults(v); if (f.length) throw Error(`not a result of version ${VERSION}: ${f.slice(0, 5).join('; ')}`); return v as Result; }

// ---- what may be said of it

export type Number = 'times' | 'tails' | 'compare' | 'passes' | 'counters' | 'pictures';
/** Which numbers of a run mean something: the table of docs/bench.md. */
export function trust(what: Number, r: { adapter: Machine['adapter']; chip: State; pace: Run['pace'] }): { ok: boolean; why: string } {
  if (what === 'counters' || what === 'pictures') return { ok: true, why: '' };
  if (r.adapter === 'software') return { ok: false, why: 'drawn by the processor: says nothing about speed' };
  if (r.pace === 'paced') return { ok: false, why: 'the guard sent the work piece by piece' };
  if (what === 'compare') return { ok: true, why: r.chip === 'clean' ? '' : 'others used the chip: sign only' };
  return r.chip === 'clean' ? { ok: true, why: '' } : { ok: false, why: r.chip === 'contended' ? 'others used the chip' : 'not known whether others used the chip' };
}
/** Why two results may not be set against each other; empty if they may. Two results are never one interleaved comparison: only budgets and trends read this. */
export function apart(a: Result, b: Result): string[] {
  const out: string[] = [], differ = (what: string, x: unknown, y: unknown) => { if (JSON.stringify(x) !== JSON.stringify(y)) out.push(`${what}: ${x} and ${y}`); };
  differ('graphics chip', a.machine.gpu, b.machine.gpu); differ('adapter', a.machine.adapter, b.machine.adapter); differ('browser', a.machine.browser.split('.')[0], b.machine.browser.split('.')[0]);
  differ('scene set', a.scenes, b.scenes); differ('state of the chip', a.chip.state, b.chip.state);
  if (a.chip.state !== 'clean' && a.chip.state === b.chip.state) out.push(`both ${a.chip.state}`);
  return out;
}

// ---- budgets

export interface Budget { p95Ms: number; p99Ms: number; missShare60: number; over2: number; detail: number; ghost: number; memoryMb: number }
/** By machine, then by "scene/move", "scene" or "*": the closest wins, field by field. A machine without a line has no budget: it is never guessed from another. */
export interface Budgets { version: 1; size: Size; machines: Record<string, Record<string, Partial<Budget>>> }
export interface BudgetLine { what: keyof Budget; limit: number; value: number | null; state: 'within' | 'over' | 'not judged'; why: string }
export function judgeBudget(r: Result, run: Run, budgets: Budgets): BudgetLine[] {
  const m = budgets.machines[r.machine.gpu]; if (!m) return [];
  const b: Partial<Budget> = { ...m['*'], ...m[run.scene], ...m[`${run.scene}/${run.move}`] }, q = run.quality?.moving ?? run.quality?.still ?? null;
  const values: Record<keyof Budget, [number | null, Number]> = { p95Ms: [run.frames?.cost?.p95 ?? null, 'tails'], p99Ms: [run.frames?.cost?.p99 ?? null, 'tails'], missShare60: [run.frames?.misses.find(x => x.hz === 60)?.share ?? null, 'tails'],
    over2: [q?.over2 ?? null, 'pictures'], detail: [q?.detail ?? null, 'pictures'], ghost: [q?.ghost ?? null, 'pictures'], memoryMb: [run.memory ? run.memory.peakBytes / 2 ** 20 : null, 'counters'] };
  const drawn = run.drawnSize ?? run.size;
  const small = drawn.width < budgets.size.width || drawn.height < budgets.size.height;
  return (Object.keys(b) as (keyof Budget)[]).map(what => {
    const [value, type] = values[what], limit = b[what]!, t = trust(type, { adapter: r.machine.adapter, chip: r.chip.state, pace: run.pace }), line = { what, limit, value };
    if (value === null) return { ...line, state: 'not judged' as const, why: 'not measured' };
    if (!t.ok) return { ...line, state: 'not judged' as const, why: t.why };
    if (small) return { ...line, state: 'not judged' as const, why: `drawn at ${drawn.width} x ${drawn.height}` };
    return { ...line, state: (what === 'detail' ? value >= limit : value <= limit) ? 'within' as const : 'over' as const, why: '' };
  });
}
