import type { DearWork } from '../../../core/tape/dear';
import { ERROR_PX } from '../level/choose';

export const makerMs = new WeakMap<object, number>();
// source: OURS, when the hand itself began, on the clock of the thread that asked; a hand may hold what it was given behind other work
export const workedFromMs = new WeakMap<object, number>();
// source: OURS, when the question was read in the hand and when its answer was ready to be posted, on the clock of the thread that asked
export interface HandMarks { readonly receivedMs: number; readonly madeMs: number }
export const handMarks = new WeakMap<object, HandMarks>();
export const dearWork = new WeakMap<object, readonly DearWork[]>();

export interface WorkSample {
  maker: string;
  plannedMs?: number;
  level: number | null;
  made: number;
  ms: number;
  bytes: number;
  unsized: number;
  hits: number;
  guesses: number;
  used: number;
  kept: number;
  latePxS: number;
}

export function outsidePlan(plannedMs: number, actualMs: number) {
  return actualMs > 10 * plannedMs || plannedMs > 10 * actualMs;
}

export class WorkMeasures {
  private readonly rows = new Map<string, WorkSample>();
  private readonly unused = new WeakMap<object, { row?: WorkSample; firstUse?: () => void }>();
  private late: { row: WorkSample; px: number }[] = [];
  private batchMs = 0;
  private longestMs = 0;
  private leadMs?: number;
  private latePxS = 0;

  row(source: string, job: string, data: unknown, declaredLevel?: number) {
    const maker = source + '/' + job;
    const level = declaredLevel ?? (data && typeof data === 'object' && 'level' in data && typeof data.level === 'number' ? data.level : null);
    const key = maker + '/' + level;
    let row = this.rows.get(key);
    if (!row) this.rows.set(key, row = { maker, level, made: 0, ms: 0, bytes: 0, unsized: 0, hits: 0, guesses: 0, used: 0, kept: 0, latePxS: 0 });
    return row;
  }

  // source: a rocky world with soils took 123 to 316 ms for a page of relief that was planned at 12 from an icy one without; the work on a world is planned by what it took there, and on a new one by what it took on the last
  private readonly learnt = new Map<string, { last: number; worlds: WeakMap<object, Map<number | null, number>> }>();
  learn({ maker, level }: WorkSample, world: object, ms: number) {
    const kind = this.learnt.get(maker) ?? { last: ms, worlds: new WeakMap() }, levels = kind.worlds.get(world) ?? new Map<number | null, number>();
    const closer = (had: number | undefined) => had === undefined ? ms : (3 * had + ms) / 4;
    for (const at of level === null ? [null] : [level, null]) levels.set(at, closer(levels.get(at)));
    kind.last = levels.get(null)!;
    kind.worlds.set(world, levels);
    this.learnt.set(maker, kind);
  }
  tookMs({ maker, level }: WorkSample, world: object): number | undefined {
    const kind = this.learnt.get(maker), levels = kind?.worlds.get(world);
    return levels?.get(level) ?? levels?.get(null) ?? kind?.last;
  }

  made(row: WorkSample, value: object, ms: number, bytes: number | undefined, guessed: boolean, firstUse?: () => void) {
    this.batchMs += ms;
    this.longestMs = Math.max(this.longestMs, ms);
    row.ms += ms;
    if (bytes === undefined) row.unsized++;
    else row.bytes += bytes;
    row.made++;
    if (guessed) {
      row.guesses++;
      const guess = { row, firstUse };
      this.unused.set(value, guess);
      if (!ArrayBuffer.isView(value)) for (const part of Object.values(value)) {
        if (part && typeof part === 'object') this.unused.set(part, guess);
      }
    }
  }

  used(value: object) {
    const guess = this.unused.get(value);
    if (guess?.row) {
      guess.row.used++;
      guess.firstUse?.();
      delete guess.firstUse;
      delete guess.row;
    }
  }

  shown(lacking: Iterable<{ row: WorkSample; errorPx: number }>, hands = 1) {
    if (this.batchMs > 0) this.leadMs = Math.max(this.longestMs, this.batchMs / hands);
    this.longestMs = this.batchMs = 0;
    this.late = [];
    for (const { row, errorPx } of lacking) if (Number.isFinite(errorPx) && errorPx > ERROR_PX) this.late.push({ row, px: errorPx - ERROR_PX });
    return this.leadMs;
  }

  elapsed(ms: number) {
    for (const { row, px } of this.late) {
      const pxS = px * Math.max(0, ms) / 1000;
      row.latePxS += pxS;
      this.latePxS += pxS;
    }
  }

  report() {
    const makers = Array.from(this.rows.values(), row => ({
      ...row, ...row.made && row.plannedMs && outsidePlan(row.plannedMs, row.ms / row.made)
        ? { revise: 'Set the plan within a factor of ten of measured worker time.' } : {},
    }));
    let guesses = 0, used = 0, hits = 0, made = 0, kept = 0;
    for (const row of makers) {
      guesses += row.guesses; used += row.used; hits += row.hits; made += row.made; kept += row.kept;
    }
    return { makers, workMs: this.leadMs, latePxS: this.latePxS, made, kept, wasted: guesses - used, hits, hitShare: made + kept + hits ? hits / (made + kept + hits) : null,
      guesses, used, usedShare: guesses ? used / guesses : null };
  }
}
