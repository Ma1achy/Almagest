import type { Row } from './rows';
import { apart, forgiven } from '../search/spell';

export interface Word { id: string; name: string; of?: string; also?: string }
export interface Entry {
  row: Row;
  words?: readonly string[];
  also?: string;
  attempt?: () => () => void;
}

export function grouped(rows: readonly Row[]): Row[] {
  const all = new Map<string, Row[]>(); for (const r of rows) { const g = r.group ?? ''; all.set(g, [...all.get(g) ?? [], { ...r, apart: false }]); }
  return [...all].flatMap(([g, l]) => g ? [{ id: 'group-' + g, name: g, head: true }, ...l] : l);
}
const MISS = 9;
export function fitOf(text: string, typed: string): number {
  const n = text.toLowerCase(), t = typed.trim().toLowerCase(); if (!t) return 0; if (!n) return MISS;
  const parts = n.split(/[\s·,(/]+/), said = t.split(/\s+/);
  if (n.startsWith(t)) return 0; if (parts.some(w => w.startsWith(t))) return 1; if (said.every(w => n.includes(w))) return 2;
  const near = (w: string) => parts.some(p => p.startsWith(w) || p.length > 3 && apart(p, w, forgiven(w.length)) <= forgiven(w.length));
  return said.every(near) || forgiven(t.length) > 0 && apart(n, t, forgiven(t.length)) <= forgiven(t.length) ? 3 : MISS;
}
export class Sift {
  q = ''; words: readonly Word[] = []; private readonly set = new Map<string, boolean>(); private tried: { id: string; undo: () => void } | null = null;
  constructor(private readonly changed: () => void) {}
  type(q: string) { this.q = q.slice(0, 60); this.changed(); }
  press(id: string) { if (!this.set.delete(id) && this.words.some(w => w.id === id)) this.set.set(id, true); this.changed(); }
  deny(id: string) { if (this.isNot(id)) this.set.delete(id); else if (this.words.some(w => w.id === id)) this.set.set(id, false); this.changed(); }
  isNot(id: string) { return this.set.get(id) === false; }
  dropLast(): boolean { const l = [...this.set.keys()].at(-1); if (l === undefined) return false; this.set.delete(l); this.changed(); return true; }
  get chips(): { word: Word; not: boolean }[] { return [...this.set].flatMap(([id, on]) => { const word = this.words.find(w => w.id === id); return word ? [{ word, not: !on }] : []; }); }
  has(id: string) { return this.set.get(id) === true; }
  clear() { this.q = ''; this.set.clear(); this.changed(); }
  get chosen(): Word[] { return this.words.filter(w => this.has(w.id)); }
  passes(words: readonly string[] = [], more?: Word, less?: string): boolean {
    if (words.some(id => id !== less && this.isNot(id))) return false;
    const sorts = new Map<string, string[]>(); for (const w of [...this.chosen.filter(c => c.id !== less), ...more ? [more] : []]) { const k = w.of ?? '\u0000' + w.id; sorts.set(k, [...sorts.get(k) ?? [], w.id]); }
    return [...sorts.values()].every(l => l.some(id => words.includes(id)));
  }
  best(all: readonly Entry[], less?: string): Row[] { return all.filter(e => this.passes(e.words, undefined, less)).map(e => ({ r: e.row, s: Math.min(fitOf(e.row.name, this.q), fitOf(e.also ?? '', this.q) + (this.q ? 1 : 0)) })).filter(x => x.s < MISS).sort((a, b) => a.s - b.s).map(x => x.r); }
  rows(all: readonly Entry[]): Row[] { return grouped(this.best(all)); }
  open(all: readonly Entry[]): Word[] { return this.words.filter(w => this.set.has(w.id) || all.some(e => e.words?.includes(w.id) && this.passes(e.words, w))); }
  count(all: readonly Entry[], w: Word): number { return all.filter(e => e.words?.includes(w.id) && this.passes(e.words, w)).length; }
  meant(typed = this.q): Word[] { const t = typed.trim(); return !t ? [] : this.words.filter(w => !this.set.has(w.id)).map(w => ({ w, s: Math.min(fitOf(w.name, t), w.also ? fitOf(w.also, t) + 1 : MISS) })).filter(x => x.s < 3).sort((a, b) => a.s - b.s).map(x => x.w); }
  empties(all: readonly Entry[]): Word | null { return this.best(all).length ? null : this.chips.find(c => this.best(all, c.word.id).length)?.word ?? null; }
  rest(e: Entry | undefined) { if (this.tried?.id === e?.row.id) return; this.leave(); if (e?.attempt) this.tried = { id: e.row.id, undo: e.attempt() }; }
  leave() { const t = this.tried; this.tried = null; t?.undo(); }
  keep() { this.tried = null; }
}
