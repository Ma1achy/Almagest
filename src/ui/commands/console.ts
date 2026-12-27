import { buildVersion } from '../../core/build';
import type { LogOptions, MessageKind } from '../../core/messages';
import { AMBER, GREEN, GREY, RED, WHITE, fit, measure, withAlpha, type Dots } from '../../core/drawing/screen';
import type { Frame, Laid } from '../drawing/paint';

export interface Entry {
  readonly id: number;
  readonly text: string;
  readonly kind: MessageKind;
  when: number;
  at: number;
  ms: number;
  count: number;
  seen: boolean;
  tone?: 'green';
  act?: () => void;
  label?: string;
  actionId?: string;
}

export interface ConsoleMeta {
  version: () => string;
  graphics: () => string;
}

export const HOLD_MS: Readonly<Record<MessageKind, number>> = {
  error: 8000,
  warning: 7000,
  info: 5000,
  debug: 4000,
};
export const FADE_MS = 1500;
const MAX_HISTORY = 500;
const CLOSED_LINES = 6;
export const LINE_H = 11;

export const entryText = (e: Pick<Entry, 'text' | 'count'>): string =>
  e.count > 1 ? `${e.text} (×${e.count})` : e.text;

export class Console {
  readonly entries: Entry[] = [];
  open = false;
  input = '';
  scroll = 0;
  maxScroll = 0;
  debugOn = false;
  readonly sent: string[] = [];
  private sentAt = -1;
  private draft = '';
  private nextId = 1;
  private newlySeen = new Set<number>();
  meta: ConsoleMeta = { version: buildVersion, graphics: () => 'Unknown' };
  onChange?: () => void;
  history?: (d: Dots, c: Console, f: Frame, laid: Laid, actions: ConsoleActions, lines: Lines) => void;

  constructor(
    private readonly now: () => number = () => performance.now(),
    readonly wall: () => number = () => Date.now(),
  ) {}

  log(text: string, kind: MessageKind = 'info', opts: LogOptions = {}): Entry | null {
    const clean = text.replace(/\r\n?/g, '\n').trim();
    if (!clean) return null;
    const t = this.now(), w = this.wall(), ms = opts.ms ?? HOLD_MS[kind];
    const existing = this.entries.findIndex(e => e.text === clean && e.kind === kind);
    if (existing >= 0) {
      const e = this.entries.splice(existing, 1)[0]!;
      e.count++;
      e.at = t;
      e.when = w;
      e.ms = Math.max(e.ms, ms);
      if (opts.tone !== undefined) e.tone = opts.tone;
      if (opts.act) { e.act = opts.act; e.label = opts.label; e.actionId = opts.actionId; }
      if (kind === 'error' && !this.open) e.seen = false;
      this.entries.push(e);
      this.onChange?.();
      return e;
    }
    const entry: Entry = {
      id: this.nextId++,
      text: clean,
      kind,
      when: w,
      at: t,
      ms,
      count: 1,
      seen: kind !== 'error' || this.open,
      ...(opts.tone ? { tone: opts.tone } : {}),
      ...(opts.act ? { act: opts.act, label: opts.label, actionId: opts.actionId } : {}),
    };
    this.entries.push(entry);
    while (this.entries.length > MAX_HISTORY) {
      const drop = this.entries.findIndex(e => !(e.kind === 'error' && !e.seen));
      if (drop < 0) break;
      this.entries.splice(drop, 1);
    }
    this.onChange?.();
    return entry;
  }

  error(text: string, opts?: LogOptions) { return this.log(text, 'error', opts); }
  warn(text: string, opts?: LogOptions) { return this.log(text, 'warning', opts); }
  info(text: string, opts?: LogOptions) { return this.log(text, 'info', opts); }
  debug(text: string, opts?: LogOptions) { return this.log(text, 'debug', opts); }

  clearAction(actionId: string) {
    let changed = false;
    for (const e of this.entries) if (e.actionId === actionId && e.act) { e.act = undefined; e.label = undefined; e.actionId = undefined; changed = true; }
    if (changed) this.onChange?.();
  }

  /** Opacity in [0, 1] at monotonic time `t`. Unseen errors always stay at 1. */
  opacity(e: Entry, t = this.now()): number {
    if (this.open) return 1;
    if (e.kind === 'error' && !e.seen) return 1;
    if (e.kind === 'debug' && !this.debugOn) return 0;
    const age = t - e.at;
    if (age < e.ms) return 1;
    if (age >= e.ms + FADE_MS) return 0;
    return Math.max(0, 1 - (age - e.ms) / FADE_MS);
  }

  unseenErrors(): Entry[] {
    return this.entries.filter(e => e.kind === 'error' && !e.seen);
  }

  visible(t = this.now(), onlyErrors = false): Entry[] {
    const live = this.entries.filter(e => (!onlyErrors || e.kind === 'error') && this.opacity(e, t) > 0.02);
    if (this.open) return live;
    if (live.length <= CLOSED_LINES) return live;
    const unseen = live.filter(e => e.kind === 'error' && !e.seen);
    const others = live.filter(e => !(e.kind === 'error' && !e.seen));
    const room = Math.max(0, CLOSED_LINES - unseen.length);
    const keep = new Set([...unseen, ...others.slice(-room)]);
    return live.filter(e => keep.has(e));
  }

  latest(t = this.now()): Entry | null {
    const list = this.visible(t);
    return list.length ? list[list.length - 1]! : null;
  }

  dismissTransient(t = this.now()) {
    for (const e of this.entries) {
      if (e.kind === 'error' && !e.seen) continue;
      e.at = Math.min(e.at, t - e.ms - FADE_MS - 1);
    }
    this.onChange?.();
  }

  /** Milliseconds until the next fade step, or Infinity when idle. */
  nextTick(t = this.now()): number {
    if (this.open) return Infinity;
    let soon = Infinity;
    for (const e of this.entries) {
      if (e.kind === 'error' && !e.seen) continue;
      if (e.kind === 'debug' && !this.debugOn) continue;
      const age = t - e.at;
      if (age < e.ms) soon = Math.min(soon, Math.max(1, e.ms - age));
      else if (age < e.ms + FADE_MS) soon = Math.min(soon, 50);
    }
    return soon;
  }

  openWith(prefix = '') {
    this.open = true;
    this.input = prefix;
    this.scroll = 0;
    this.sentAt = -1;
    this.draft = prefix;
    this.newlySeen.clear();
    for (const e of this.entries) {
      if (e.kind === 'error' && !e.seen) { e.seen = true; this.newlySeen.add(e.id); }
    }
    this.onChange?.();
  }

  close() {
    if (!this.open) return;
    const t = this.now();
    for (const e of this.entries) {
      if (this.newlySeen.has(e.id)) e.at = t;
    }
    this.newlySeen.clear();
    this.open = false;
    this.input = '';
    this.scroll = 0;
    this.sentAt = -1;
    this.onChange?.();
  }

  scrollBy(lines: number) {
    const next = Math.max(0, Math.min(this.maxScroll, this.scroll + lines));
    if (next !== this.scroll) { this.scroll = next; this.onChange?.(); }
  }

  recall(delta: number) {
    if (!this.sent.length) { this.scrollBy(-delta * 3); return; }
    if (this.sentAt < 0) {
      if (delta >= 0) return;
      this.draft = this.input;
      this.sentAt = this.sent.length - 1;
    } else {
      const next = this.sentAt + delta;
      if (next >= this.sent.length) { this.sentAt = -1; this.input = this.draft; this.onChange?.(); return; }
      this.sentAt = Math.max(0, next);
    }
    this.input = this.sent[this.sentAt]!;
    this.onChange?.();
  }

  recordSent(line: string) {
    if (!line) return;
    if (this.sent[this.sent.length - 1] !== line) this.sent.push(line);
    if (this.sent.length > 50) this.sent.shift();
    this.sentAt = -1;
    this.draft = '';
  }

  clear() {
    this.entries.length = 0;
    this.scroll = 0;
    this.maxScroll = 0;
    this.newlySeen.clear();
    this.onChange?.();
  }

}


function wrapText(text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    if (!para) continue;
    let line = '';
    for (const word of para.split(/\s+/)) {
      if (!word) continue;
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= maxW) { line = next; continue; }
      if (line) out.push(line);
      line = measure(word) <= maxW ? word : fit(word, maxW);
    }
    if (line) out.push(line);
  }
  return out.length ? out : [''];
}

const colourOf = (e: Entry): number =>
  e.kind === 'error' ? RED : e.kind === 'warning' ? AMBER : e.kind === 'debug' ? GREY : e.tone === 'green' ? GREEN : WHITE;

export interface Visual { text: string; colour: number; opacity: number; entry: Entry; last: boolean }
export interface Lines { x: number; maxW: number; visuals: readonly Visual[] }

export interface ConsoleActions {
  copy(): void;
  exportLog(): void;
  clear(): void;
  close(): void;
}

export function paintConsole(
  d: Dots,
  c: Console,
  f: Frame,
  laid: Laid,
  actions: ConsoleActions,
  opts: { now?: number; onlyErrors?: boolean; reserveBottom?: number } = {},
): void {
  const t = opts.now, onlyErrors = !!opts.onlyErrors;
  const open = c.open && !onlyErrors;
  const list = open ? c.entries : c.visible(t, onlyErrors);
  if (!open && !list.length) return;

  const x = f.narrow ? 6 : 10;
  const maxW = Math.max(80, Math.min(open ? 380 : 300, (f.narrow ? f.W - 14 : f.cx - 72) - x));
  const bottomMargin = opts.reserveBottom ?? (f.narrow ? Math.max(16, f.H - f.cy + 88) : 16);

  const visuals: Visual[] = [];
  for (const e of list) {
    const op = open ? 1 : c.opacity(e, t);
    if (op <= 0.02) continue;
    const col = colourOf(e);
    const wrapped = wrapText(entryText(e), maxW);
    const shown = open ? wrapped : wrapped.slice(0, 4);
    shown.forEach((line, i) => visuals.push({ text: line, colour: col, opacity: op, entry: e, last: i === shown.length - 1 }));
  }

  if (open) { c.history?.(d, c, f, laid, actions, { x, maxW, visuals }); return; }

  const maxLines = Math.max(1, Math.min(12, Math.floor((f.H - bottomMargin - 16) / LINE_H)));
  const shown = visuals.slice(-maxLines);
  const bottomY = Math.min(f.H - 12, Math.max(12 + (shown.length - 1) * LINE_H, f.H - bottomMargin));
  const firstY = bottomY - (shown.length - 1) * LINE_H;

  for (let i = 0; i < shown.length; i++) {
    const v = shown[i]!, y = firstY + i * LINE_H;
    if (y < 6 || y + 9 > f.H) continue;
    const endX = d.text(v.text, x, y, withAlpha(v.colour, v.opacity));
    if (v.last && v.entry.act) drawEntryAction(d, v.entry, x, endX, y, maxW, f, laid);
  }
}

export function drawEntryAction(d: Dots, entry: Entry, leftX: number, endX: number, y: number, maxW: number, f: Frame, laid: Laid) {
  const label = entry.label ?? 'Retry', w = measure(label);
  const gap = 8;
  const ax = endX + gap + w + 6 <= leftX + maxW ? endX + gap : Math.max(leftX, leftX + maxW - w - 6);
  const ay = y;
  if (ax < 2 || ax + w + 4 > f.W || ay < 2 || ay + 11 > f.H) return;
  d.frame(ax - 2, ay - 2, w + 5, 11, WHITE);
  d.text(label, ax + 1, ay, GREEN);
  const zx = Math.max(0, ax - 3), zy = Math.max(0, ay - 3);
  laid.zones.push({
    id: entry.actionId ?? 'console-act-' + entry.id,
    label,
    x: zx,
    y: zy,
    w: Math.min(f.W - zx, w + 7),
    h: Math.min(f.H - zy, 13),
    act: entry.act!,
  });
}
