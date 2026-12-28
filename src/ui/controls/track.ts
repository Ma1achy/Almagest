import { attempt, failed, succeeded, type Result } from '../../core/result';
import { filmMoment, validMoment, type Moment } from '../../universe/time/clock';
import { STEP_SECONDS, STEPS } from './hands';
import { STILL, moves, same, type Move, type Source } from './pilot';

/** The view after a step, and the clock. `rate`: seconds of the scene in one of ours, 0 while it stands. */
export interface Mark { step: number; view: Record<string, unknown>; own: Record<string, unknown>; moment: string; rate: number }
export interface Track { version: 1;   scene: Record<string, unknown>; steps: number; said: [step: number, move: Move][]; marks: Mark[] }
export type Noted = Omit<Mark, 'step'>;
const EVERY = 10 * STEPS;
export const MOST = 600 * STEPS;
const APART_S = .1;
const held = (a: Move, b: Move) => !a.turn[0] && !a.turn[1] && !a.pan[0] && !a.pan[1] && !a.near && !a.zoom && same(a, b);

export class Recorder {
  readonly track: Track;
  private was: Move = STILL; private left: Noted;
  constructor(scene: Record<string, unknown>, now: Noted, private readonly betweenS: (a: string, b: string) => number) { this.track = { version: 1, scene, steps: 0, said: [], marks: [] }; this.left = now; this.mark(now); }
  private mark(n: Noted) { const t = this.track, m = t.marks.at(-1); if (m?.step === t.steps) t.marks.pop(); t.marks.push({ step: t.steps, ...n }); }
  before(now: Noted): void {
    const m = this.track.marks.at(-1)!, ours = this.betweenS(m.moment, now.moment) - m.rate * (this.track.steps - m.step) * STEP_SECONDS;
    if (now.rate !== m.rate || !m.rate && m.moment !== now.moment || Math.abs(ours) > APART_S * Math.max(1, m.rate) || !same(now.view, this.left.view) || !same(now.own, this.left.own)) this.mark(now);
  }
  after(m: Move, now: Noted): void {
    const t = this.track, n = t.steps++; this.left = now;
    if (!held(m, this.was)) { t.said.push([n, m]); this.was = m; }
    if (t.steps % EVERY === 0) { this.mark(now); while (t.steps > MOST + EVERY || t.marks.length > 8000 && t.steps > 2 * EVERY) this.cut(); }
  }
  private cut() {
    const t = this.track, i = t.marks.findIndex(m => m.step >= EVERY), by = t.marks[i]!.step, last = saidAt(t, by);
    t.marks = t.marks.slice(i).map(m => ({ ...m, step: m.step - by })); t.said = [[0, last], ...t.said.filter(s => s[0] > by).map(([n, m]): [number, Move] => [n - by, m])]; t.steps -= by;
  }
}
export function saidAt(t: Track, n: number): Move {
  let a = 0, b = t.said.length; while (a < b) { const m = (a + b) >> 1; if (t.said[m]![0] <= n) a = m + 1; else b = m; }
  const s = t.said[a - 1]; if (!s) return STILL;
  return s[0] === n || held(s[1], s[1]) ? s[1] : { ...s[1], turn: [0, 0], pan: [0, 0], near: 0, zoom: 0 };
}
export const quiet = (t: Track) => t.marks.length < 2 && !t.said.some(s => moves(s[1]));

export class Replay implements Source {
  step = 0; private at?: number; private rest = 0; private next = 0;
  constructor(readonly track: Track, private readonly put: (m: Mark) => void, private readonly seek?: (t: Moment) => void) {}
  get done() { return this.step >= this.track.steps; }
  one(): Move {
    const t = this.track;
    while (this.next < t.marks.length && t.marks[this.next]!.step <= this.step) this.put(t.marks[this.next++]!);
    const mark = t.marks[this.next - 1]!, move = saidAt(t, this.step++);
    if (mark.rate) this.seek?.(filmMoment(BigInt(mark.moment), this.step - mark.step, STEP_SECONDS, mark.rate));
    return move;
  }
  frame(now: number, each: (m: Move) => void): void {
    this.rest += Math.min(30, Math.max(0, now - (this.at ?? now)) * STEPS / 1000); this.at = now;
    for (let n = Math.floor(this.rest + 1e-6); n > 0 && !this.done; n--) { each(this.one()); this.rest--; }
    if (this.done) while (this.track.marks[this.next]?.step === this.step) this.put(this.track.marks[this.next++]!);
  }
  ahead() { const share = this.done || this.track.marks[this.next]?.step === this.step ? 0 : Math.min(1, Math.max(0, this.rest)), m = saidAt(this.track, this.step), k = (p: readonly [number, number]): [number, number] => [p[0] * share, p[1] * share]; return { move: { ...m, turn: k(m.turn), pan: k(m.pan), near: m.near * share, zoom: m.zoom * share }, dt: share * STEP_SECONDS }; }
}


const KIND = 'flight';
export const write = (t: Track): string => JSON.stringify({ almagest: KIND, ...t });
export const isFlight = (head: string) => head.startsWith(`{"almagest":"${KIND}"`);
const number = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x), two = (x: unknown): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every(number), record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const plain = (x: unknown, deep = 4): boolean => x === null || typeof x === 'string' || typeof x === 'boolean' || number(x) || deep > 0 && typeof x === 'object' && Object.values(x).every(v => plain(v, deep - 1));
type TrackFault = { kind: 'json'; cause: unknown } | { kind: 'flight'; field: string };
export function read(text: string): Result<Track, TrackFault> {
  const parsed = attempt(() => JSON.parse(text) as (Partial<Track> & { almagest?: string }) | null,
    cause => ({ kind: 'json', cause } as const));
  if (!parsed.ok) return parsed;
  const d = parsed.value;
  if (!d || d.almagest !== KIND || d.version !== 1 || !number(d.steps) || d.steps < 0 || d.steps > 2 * MOST || !record(d.scene) || !plain(d.scene, 9) || !Array.isArray(d.said) || !Array.isArray(d.marks) || !d.marks.length) return failed({ kind: 'flight', field: 'header' });
  const order = (l: readonly number[]) => l.every((n, i) => Number.isInteger(n) && n >= 0 && (!i || n >= l[i - 1]!));
  if (!d.marks.every(m => record(m) && record(m.view) && plain(m.view) && record(m.own) && plain(m.own) && number(m.rate) && validMoment(m.moment)) || !order(d.marks.map(m => m.step)) || d.marks[0]!.step !== 0) return failed({ kind: 'flight', field: 'marks' });
  if (!d.said.every(s => Array.isArray(s) && s.length === 2 && record(s[1]) && ['forward', 'right', 'up', 'roll', 'near', 'zoom'].every(k => number((s[1] as unknown as Record<string, unknown>)[k])) && two(s[1].turn) && two(s[1].pan) && (s[1].at === undefined || two(s[1].at))) || !order(d.said.map(s => s[0]))) return failed({ kind: 'flight', field: 'moves' });
  return succeeded<Track>({ version: 1, scene: d.scene, steps: d.steps, said: d.said.map(([n, m]) => [n, { ...STILL, ...m, fast: m.fast === true, glance: m.glance === true }]), marks: d.marks });
}
