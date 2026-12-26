/**
 * Errors of our own making: a pass the device refuses (validation), an exception while a frame is recorded. The device is healthy
 * after either, so it is kept. What happens instead:
 *
 * 1. The first refusal of a frame turns on careful frames: every pass is sent alone, inside error scopes of its own. So the next
 *    refusal names its pass and costs that pass only.
 * 2. A pass that failed twice is left out until the scene or a setting changes, and then gets one more try.
 *    Without it the picture is still true, or a stand-in takes its place, or there is no true picture (pass-graph.ts `without`): then the
 *    last whole one stays and the page says so. A refused frame is covered by that one at once: passes sent after the refused one have
 *    drawn from what an earlier frame left.
 * 3. An error that belongs to no pass, twice, stops the drawing until the view, scene or a setting changes.
 *
 * Every failure is said once in the console, with its full text. In normal running a frame costs nothing extra: no scope a pass, no
 * submission a pass.
 */

import { lastWords, refusedPipelines } from './last-words';
import { logMessage } from '../../core/messages';

/** Clean frames after which a careful renderer goes back to one submission a frame. */
export const CAREFUL_FRAMES = 60;
/** Failures of one pass after which it is left out. */
export const STRIKES = 2;
/** A stopped renderer tries a changed view at most this often. */
export const RETRY_MS = 500;
/** These put the picture on the screen. What the others are missed for is said where they are declared (pass-graph.ts `without`). */
const LAST = new Set(['compose-display', 'film']);
/** Texts kept for reports. */
const KEPT = 40;
/** What belongs to no pass. */
const FRAME = 'the frame';

/** A pass graph asks this before and around each pass (pass-graph.ts). */
export interface PassGuard {
  /** Whether the pass is left out. */
  skips(pass: string): boolean;
  run<T>(pass: string, encode: () => T): T;
}

export class Faults {
  /** Frames still to be drawn pass by pass. */
  careful = 0;
  /** For reports: refusals by the device, frames given up, passes left out so far. */
  refused = 0; dropped = 0; leftOut = 0;
  /** When the last of our own errors was seen: a loss right after one says nothing about the machine. */
  lastAt = -Infinity;
  /** Why nothing is drawn. */
  stopped = '';
  private strikes = new Map<string, number>();
  private out = new Map<string, string>();
  private said = new Set<string>();
  /** What the last careful frame was drawn with: a change made just after it failed counts as a change. */
  private frameAt = ''; private viewAt = '';
  private outAt = ''; private stoppedAt = ''; private triedAt = -Infinity;
  /** The pass being recorded, for errors thrown out of it. */
  private threw = new WeakMap<object, string>();

  constructor(private readonly tell: (text: string) => void = text => { console.error('[Almagest GPU]', text); logMessage(text, 'error'); },
    private readonly now: () => number = () => performance.now()) {}

  get passesOut(): string[] { return [...this.out.keys()]; }
  /** Why each pass is left out, in the device's own words. */
  get reasons(): Record<string, string> { return Object.fromEntries(this.out); }
  /** What was said, first to last: for reports, long after the console is gone. */
  readonly log: string[] = [];
  /** A frame must be recorded whole: no short cut through what an earlier one left. */
  get active(): boolean { return this.careful > 0 || this.out.size > 0; }

  /** Say something once; `what` tells it from other things where the text also holds a stack. */
  say(text: string, what = text): void { if (!this.said.has(what)) { this.said.add(what); if (this.log.length < KEPT) this.log.push(text); this.tell(text); } }

  /** Remember in which pass an error was thrown. */
  mark(error: unknown, pass: string): void { if (error && typeof error === 'object' && !this.threw.has(error)) this.threw.set(error, pass); }
  passOf(error: unknown): string | null {
    for (let e = error, i = 0; e && typeof e === 'object' && i < 5; e = (e as Error).cause, i++) { const p = this.threw.get(e); if (p) return p; }
    return null;
  }

  /** The device refused commands. Returns whether the next frame will differ from this one, so that it is worth drawing. */
  refuse(where: string, said: string): boolean {
    // The compiler's own words, where the device now only says that something is invalid.
    const message = [lastWords(said), ...(/invalid/i.test(said) ? refusedPipelines : [])].join('\n');
    this.refused++;
    const named = /^(?:Display frame, )?pass '(.+)'$/.exec(where)?.[1];
    // Some browsers put our label into the message; it is a hint for the reader, not a verdict: only a pass sent alone is judged.
    const hint = named ?? /PassEncoder "([^":]+)/.exec(message)?.[1];
    this.say(`The device refused ${named ? `pass '${named}'` : hint ? `the frame, at pass '${hint}'` : where || 'a command'}. ${message}`);
    const first = !this.careful;
    this.trouble();
    return named ? this.strike(named, message) : first;
  }

  /** An exception ended the recording of a frame: the frame is given up. */
  throw(error: unknown): boolean {
    this.dropped++;
    const pass = this.passOf(error);
    // The error as it was thrown: the scopes and the pass graph add words of their own.
    let cause = error; while (cause instanceof Error && cause.cause instanceof Error) cause = cause.cause;
    const message = error instanceof Error ? error.message : String(error);
    this.say(`Error while drawing ${pass ? `pass '${pass}'` : 'a frame'}: ${message}\n${cause instanceof Error ? cause.stack ?? '' : ''}`, `${pass}: ${(cause instanceof Error ? cause.message : message).replace(/^pass '[^']*': /, '')}`);
    this.trouble();
    if (this.strike(pass ?? FRAME, message) && !pass && this.strikes.get(FRAME)! >= STRIKES) this.stopped = message;
    return !this.stopped;
  }

  private trouble() { this.careful = CAREFUL_FRAMES; this.lastAt = this.now(); }
  private strike(pass: string, message: string): boolean {
    if (this.out.has(pass)) return false;
    const n = (this.strikes.get(pass) ?? 0) + 1;
    this.strikes.set(pass, n);
    if (n < STRIKES || pass === FRAME) return true;
    this.out.set(pass, message);
    this.leftOut++; this.outAt = this.frameAt;
    if (LAST.has(pass)) this.stopped = message;
    this.say(`Pass '${pass}' failed twice and is left out until the scene or a setting changes.`);
    return true;
  }

  /** The frame had no true picture for want of this pass, and nothing was put on the screen: no more frames until the view, the scene or a setting changes. */
  blank(pass: string): void {
    const why = [...this.out].find(([p]) => p === pass || p === `${pass}, plain`)?.[1] ?? [...this.out.values()][0] ?? '';
    this.stopped ||= `pass '${pass}' is left out${why ? `: ${why}` : ''}`;
  }

  /** A frame came back without any error. */
  clean(): void { if (this.careful && !--this.careful) for (const p of [...this.strikes.keys()]) if (!this.out.has(p)) this.strikes.delete(p); }

  /** Before a frame. `scene` names scene and settings; asked only after errors. True when passes come back: what they had made must be made again. */
  changed(scene: () => string): boolean {
    if (!this.active) { this.frameAt = ''; return false; }
    const key = this.frameAt = scene();
    if (!this.out.size) return false;
    if (!this.outAt) { this.outAt = key; return false; }
    if (key === this.outAt) return false;
    // One more failure is enough now, and it costs that pass alone.
    for (const p of this.out.keys()) this.strikes.set(p, STRIKES - 1);
    this.stopped = this.stoppedAt = '';
    this.out.clear(); this.outAt = '';
    this.careful = CAREFUL_FRAMES;
    return true;
  }

  /** Before a frame: whether to draw. `view` names scene, settings and camera; asked only after errors. */
  mayDraw(view: () => string): boolean {
    if (!this.stopped) { this.viewAt = this.active ? view() : ''; return true; }
    const now = this.now();
    if (!this.stoppedAt) { this.stoppedAt = this.viewAt || view(); this.triedAt = now; return false; }
    if (now - this.triedAt < RETRY_MS) return false;
    this.triedAt = now;
    if (view() === this.stoppedAt) return false;
    this.stopped = this.stoppedAt = '';
    this.strikes.set(FRAME, STRIKES - 1);
    // Another view may do without the pass; if not, one more refusal costs that pass alone.
    for (const p of [...this.out.keys()]) { this.out.delete(p); this.strikes.set(p, STRIKES - 1); this.careful = CAREFUL_FRAMES; }
    return true;
  }

  /** A new device or new resources: nothing is known against any pass. */
  reset(): void { this.careful = 0; this.strikes.clear(); this.out.clear(); this.stopped = this.stoppedAt = this.outAt = this.frameAt = this.viewAt = ''; }

  /** For one frame. `send` submits what is recorded so far; `scope` is the lease's. */
  guard(scope: <T>(label: string, run: () => T) => T, send: () => void): PassGuard {
    return {
      skips: pass => this.out.has(pass),
      run: (pass, encode) => {
        try {
          if (!this.careful) return encode();
          return scope(`pass '${pass}'`, () => { const made = encode(); send(); return made; });
        } catch (error) { this.mark(error, pass); throw error; }
      },
    };
  }
}
