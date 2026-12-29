/**
 * Search and filter, one part for every list of the interface: a field, words that narrow the list, headings, and slips forgiven. It knows rows and words and nothing of what
 * they stand for; who uses it says which words an entry answers to.
 *
 *   const sift = new Sift(() => m.touch());
 *   sift.words = [{ id: 'film', name: 'Film', of: 'Kind' }, { id: '35mm', name: '35 mm', of: 'Format' }];
 *   rows = sift.rows(entries);            // entries: { row, words: ['film', '35mm'], also: 'kodak colour' }
 *
 * Words of one sort (`of`) widen each other, words of two sorts narrow: Film or Digital, and 35 mm.
 */
import type { Row } from './rows';
import { apart, forgiven } from '../search/spell';

export interface Word { id: string; name: string; /** Its sort; words without one are each a sort of their own. */ of?: string }
export interface Entry {
  /** The line. Its `image` is asked for with every drawing, so a small picture may come late, and only for lines in view. */ row: Row;
  /** Ids of the words it answers to. */ words?: readonly string[];
  /** Other names people have for it. */ also?: string;
  /** Shown while the line is lit for a moment. What it gives back undoes that. */ attempt?: () => () => void;
}

/** Lines under their headings: the groups in the order of their first line, each line where it was within its own. */
export function grouped(rows: readonly Row[]): Row[] {
  const all = new Map<string, Row[]>(); for (const r of rows) { const g = r.group ?? ''; all.set(g, [...all.get(g) ?? [], { ...r, apart: false }]); }
  return [...all].flatMap(([g, l]) => g ? [{ id: 'group-' + g, name: g, head: true }, ...l] : l);
}
const MISS = 9;
/** How well a text answers to what was typed: 0 best, 9 not at all. */
export function fitOf(text: string, typed: string): number {
  const n = text.toLowerCase(), t = typed.trim().toLowerCase(); if (!t) return 0; if (!n) return MISS;
  const parts = n.split(/[\s·,(/]+/), said = t.split(/\s+/);
  if (n.startsWith(t)) return 0; if (parts.some(w => w.startsWith(t))) return 1; if (said.every(w => n.includes(w))) return 2;
  const near = (w: string) => parts.some(p => p.startsWith(w) || p.length > 3 && apart(p, w, forgiven(w.length)) <= forgiven(w.length));
  return said.every(near) || forgiven(t.length) > 0 && apart(n, t, forgiven(t.length)) <= forgiven(t.length) ? 3 : MISS;
}
export class Sift {
  q = ''; words: readonly Word[] = []; private readonly on = new Set<string>(); private tried: { id: string; undo: () => void } | null = null;
  constructor(private readonly changed: () => void) {}
  type(q: string) { this.q = q.slice(0, 60); this.changed(); }
  /** One press puts a word on, the next takes it off. */
  press(id: string) { if (!this.on.delete(id) && this.words.some(w => w.id === id)) this.on.add(id); this.changed(); }
  has(id: string) { return this.on.has(id); }
  clear() { this.q = ''; this.on.clear(); this.changed(); }
  get chosen(): Word[] { return this.words.filter(w => this.on.has(w.id)); }
  /** Whether something that answers to these words stays, with `more` put on as well. */
  passes(words: readonly string[] = [], more?: Word): boolean {
    const sorts = new Map<string, string[]>(); for (const w of [...this.chosen, ...more ? [more] : []]) { const k = w.of ?? '\u0000' + w.id; sorts.set(k, [...sorts.get(k) ?? [], w.id]); }
    return [...sorts.values()].every(l => l.some(id => words.includes(id)));
  }
  /** What stays, the best first, without headings. */
  best(all: readonly Entry[]): Row[] { return all.filter(e => this.passes(e.words)).map(e => ({ r: e.row, s: Math.min(fitOf(e.row.name, this.q), fitOf(e.also ?? '', this.q) + (this.q ? 1 : 0)) })).filter(x => x.s < MISS).sort((a, b) => a.s - b.s).map(x => x.r); }
  rows(all: readonly Entry[]): Row[] { return grouped(this.best(all)); }
  /** Words that are on, or that would find something of their own beside those: the others need not be drawn. */
  open(all: readonly Entry[]): Word[] { return this.words.filter(w => this.on.has(w.id) || all.some(e => e.words?.includes(w.id) && this.passes(e.words, w))); }
  /** The line that is lit has rested: its attempt is shown, and the one before undone. */
  rest(e: Entry | undefined) { if (this.tried?.id === e?.row.id) return; this.leave(); if (e?.attempt) this.tried = { id: e.row.id, undo: e.attempt() }; }
  /** The list is left, or another line is lit: all as it was. */
  leave() { const t = this.tried; this.tried = null; t?.undo(); }
  /** The one that is shown was chosen: it stays. */
  keep() { this.tried = null; }
}
