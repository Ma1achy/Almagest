/** What a page shows now: the one place where record, finds, words and what may be given away come together. The interface draws this and decides nothing. */
import type { Guide, Page, Reading } from './record';
import { readingsOf, type Book, type Find } from './keep';
import { VOICES, writer, type VoiceId, type Writer } from './text/maker';

export interface Shown { page: Page; find: Find; /** One paragraph for each thing learned, the first sight first. */ parts: { needs: Reading; text: string; source?: string }[]; beside: string | null; truth: 'known' | 'made' }
export type Leaf = { state: 'found'; shown: Shown } | { state: 'empty'; group: string; hint: string | null };
const writers = new WeakMap<Guide, Map<string, Writer>>();
export function writerOf(g: Guide, voice: string): Writer { const id = (voice in VOICES ? voice : 'naturalist') as VoiceId, m = writers.get(g) ?? new Map<string, Writer>(); writers.set(g, m); let w = m.get(id); if (!w) m.set(id, w = writer(g, id)); return w; }

/** A page as it stands, or null when nothing may be shown of it. */
export function leaf(g: Guide, page: Page, book: Book, all: readonly Guide[] = [g]): Leaf | null {
  const find = book.find(g.id, page.id), s = book.settings;
  if (!find) return page.hides || s.empty === 'none' ? null : { state: 'empty', group: page.group, hint: s.empty === 'hint' ? page.hints?.[0] ?? null : null };
  const w = writerOf(g, s.voice), got = new Set(readingsOf(find.got)), other = find.beside ? all.flatMap(q => q.pages).find(q => q.id === find.beside) : undefined;
  let parts = w.page(page.id).filter(p => got.has(p.needs));
  // Of a real kind three lines come at first sight, and one more with every thing learned after it; the rest wait in the sources.
  if (page.truth === 'known') { const plain = parts.filter(p => p.needs === 'plain').slice(0, 3); parts = [...plain, ...parts.filter(p => p.needs !== 'plain')]; }
  return { state: 'found', shown: { page, find, parts, beside: other ? w.beside(page.id, other) : null, truth: page.truth } };
}
/** The pages one may turn to, in the guide's own order. Things that hide are not there until found, and nobody is told that they are missing. */
export const leaves = (g: Guide, book: Book, all?: readonly Guide[]) => g.pages.map(p => ({ id: p.id, leaf: leaf(g, p, book, all) })).filter((q): q is { id: string; leaf: Leaf } => q.leaf !== null);
/** Is every page that is not hidden open? Said by the page itself, quietly; never as a number that runs. */
export const whole = (g: Guide, book: Book) => g.pages.every(p => p.hides || !!book.find(g.id, p.id));
