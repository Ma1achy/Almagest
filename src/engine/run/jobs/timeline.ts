import type { DearWork } from '../../../core/tape/dear';

export interface TimelineRow {
  maker: string;
  level: number | null;
  asked: number;
  begun: number;
  done: number;
  dropped: number;
  seen: number;
  seenMs: number;
  aheadMs: number;
  workMs: number;
  longestMs: number;
  waitedMs: number;
  firstAskedMs: number;
  firstBegunMs?: number;
  firstDoneMs?: number;
  lastDoneMs?: number;
  firstSeenMs?: number;
}

interface Kept { row: TimelineRow; ms: number; seen?: true }

export class WorkTimeline {
  private fromMs = 0;
  private readonly rows = new Map<string, TimelineRow>();
  private made = new WeakMap<object, Kept>();
  private readonly byKey = new Map<string, Kept>();
  private readonly works: (DearWork & { by: string })[] = [];

  restart(nowMs: number) {
    this.fromMs = nowMs;
    this.rows.clear();
    this.made = new WeakMap();
    this.byKey.clear();
    this.works.length = 0;
  }

  private row(maker: string, level: number | null, nowMs: number) {
    const key = maker + '/' + level;
    let row = this.rows.get(key);
    if (!row) this.rows.set(key, row = { maker, level, asked: 0, begun: 0, done: 0, dropped: 0, seen: 0, seenMs: 0, aheadMs: 0, workMs: 0, longestMs: 0, waitedMs: 0, firstAskedMs: nowMs - this.fromMs });
    return row;
  }

  asked(maker: string, level: number | null, nowMs: number) { this.row(maker, level, nowMs).asked++; }

  begun(maker: string, level: number | null, nowMs: number, waitedMs: number) {
    const row = this.row(maker, level, nowMs);
    row.begun++;
    row.waitedMs += waitedMs;
    row.firstBegunMs ??= nowMs - this.fromMs;
  }

  dropped(maker: string, level: number | null, nowMs: number) { this.row(maker, level, nowMs).dropped++; }

  done(maker: string, level: number | null, nowMs: number, { key, ms, value, ahead }: { key: string; ms: number; value: object; ahead: boolean }) {
    const row = this.row(maker, level, nowMs), kept: Kept = { row, ms };
    row.done++;
    row.workMs += ms;
    row.longestMs = Math.max(row.longestMs, ms);
    if (ahead) row.aheadMs += ms;
    row.firstDoneMs ??= nowMs - this.fromMs;
    row.lastDoneMs = nowMs - this.fromMs;
    this.made.set(value, kept);
    this.byKey.set(key, kept);
    if (!ArrayBuffer.isView(value)) for (const part of Object.values(value)) {
      if (!part || typeof part !== 'object') continue;
      this.made.set(part, kept);
      if ('page' in part && part.page && typeof part.page === 'object') this.made.set(part.page, kept);
    }
  }

  dear(by: string, works: readonly DearWork[]) { for (const work of works) this.works.push({ ...work, by }); }

  seen(what: object | string, nowMs: number) {
    const kept = typeof what === 'string' ? this.byKey.get(what) : this.made.get(what);
    if (!kept || kept.seen) return;
    kept.seen = true;
    kept.row.seenMs += kept.ms;
    kept.row.seen++;
    kept.row.firstSeenMs ??= nowMs - this.fromMs;
  }

  report(nowMs: number) {
    return { sinceMs: nowMs - this.fromMs, dear: this.works, rows: [...this.rows.values()].sort((a, b) => a.firstAskedMs - b.firstAskedMs) };
  }
}
