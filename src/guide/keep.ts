/**
 * What is kept: which pages a picture has opened, what each has taught, and which picture is its plate. Never the text (it is made again from the
 * records) and never the pictures (the album has them). In the browser's own storage, one entry for each universe; a file holds the same.
 */
import { READINGS, VERSION, type Guide, type Page, type Reading } from './record';
import { learned, quality, type Before, type Picture } from './seen';

export interface Find {
  /** What it was called when found, for the day the record no longer has it. */ name: string; kind: string;
  /** Bit i: READINGS[i]. */ got: number;
  /** Moment of the first picture, as text of the clock; and of the last one that taught something. */ at: string; last?: string;
  /** Picture that is its plate, by its album id; and how good that is. */ plate: string; good: number;
  /** Page it is set beside: the first thing already found of a comparable size. */ beside?: string;
  /** Only seen in a picture that someone else took. */ theirs?: true;
  note?: string;
}
export type Empty = 'none' | 'blank' | 'hint';
export interface Settings { on: boolean; /** What a page not yet found shows: nothing, an empty frame, or a hint in it. */ empty: Empty; voice: string; drawing: boolean }
export const USUAL: Settings = { on: true, empty: 'blank', voice: 'naturalist', drawing: false };
export interface Kept { format: 1; /** Seed of the universe, as text. */ seed: string; /** Version of the record rules at the last change. */ version: number; settings: Settings; /** By guide, then by page. */ finds: Record<string, Record<string, Find>> }
export interface Store { get(key: string): string | null; set(key: string, value: string): void }
const KEY = 'rosse.guide.', LONG = 200;
export const bits = (r: readonly Reading[]) => r.reduce((a, q) => a | 1 << READINGS.indexOf(q), 0);
export const readingsOf = (got: number): Reading[] => READINGS.filter((_, i) => got >> i & 1);

/** For a quiet sign at the picture: nothing else is ever said unasked. */
export interface News { guide: string; page: string; name: string; opened: boolean; learned: Reading[]; /** This picture would make a better plate; the visitor decides. */ better: boolean }

export class Book {
  private kept: Kept; private more = new Map<string, Map<string, Before[]>>();
  constructor(private store: Store, readonly seed: string) {
    let k: Kept | null = null; const text = store.get(KEY + seed); if (text) try { k = check(JSON.parse(text)); } catch { store.set(`${KEY + seed}.broken`, text); }
    this.kept = k ?? { format: 1, seed, version: VERSION, settings: { ...USUAL }, finds: {} };
  }
  get settings(): Readonly<Settings> { return this.kept.settings; }
  set(s: Partial<Settings>) { this.kept.settings = { ...this.kept.settings, ...s }; this.save(); }
  find(guide: string, page: string): Readonly<Find> | undefined { return this.kept.finds[guide]?.[page]; }
  /** Finds of a guide that its record no longer has: shown at the end, under the name they had. */
  lost(g: Guide): [string, Find][] { const here = new Set(g.pages.map(p => p.id)); return Object.entries(this.kept.finds[g.id] ?? {}).filter(([id]) => !here.has(id)); }

  /**
   * A picture was taken. `guides`: the universe's and those of where the visitor is. `turnS` as in seen.ts. Free of side effects when the guide is off.
   */
  take(p: Picture, guides: readonly Guide[], o: { turnS?: (page: Page) => number | undefined; theirs?: boolean } = {}): News[] {
    if (!this.kept.settings.on) return [];
    const out: News[] = [], sizes = new Map<string, number>();
    for (const g of guides) for (const q of g.pages) if (q.size && this.find(g.id, q.id)) sizes.set(q.id, q.size);
    for (const g of guides) {
      const pages = new Map(g.pages.map(q => [q.id, q]));
      for (const s of p.sights) for (const id of [s.id, ...(s.kinds ?? []).map(k => `u/${k}`)]) {
        const page = pages.get(id); if (!page) continue;
        const old = this.find(g.id, id), before = this.more.get(g.id)?.get(id) ?? [], turn = o.turnS?.(page), got = learned(page, { ...s, id }, p, { sizeOf: q => sizes.get(q), ...(turn && { turnS: turn }), before }, !!old && !old.theirs);
        if (!got.length) continue;
        if (!o.theirs) { const m = this.more.get(g.id) ?? new Map<string, Before[]>(); m.set(id, [...before.slice(-3), { time: p.time, band: p.band }]); this.more.set(g.id, m); }
        // A friend's picture shows the place and teaches what is plain; the rest is for one's own.
        const mine = o.theirs ? got.filter(r => r === 'plain') : got, had = old?.got ?? 0, add = bits(mine) & ~had, good = quality(s, p), first = !old || !!old.theirs && !o.theirs;
        if (!first && !add) { if (!o.theirs && old && good > old.good * 1.25 + 0.05) out.push({ guide: g.id, page: id, name: page.name, opened: false, learned: [], better: true }); continue; }
        const beside = old?.beside ?? comparable(page, guides, sizes);
        (this.kept.finds[g.id] ??= {})[id] = { ...old, name: page.name, kind: page.kind, got: had | add, at: first ? String(p.time) : old!.at, ...(!first && { last: String(p.time) }), plate: first ? p.id : old!.plate, good: first ? good : old!.good, ...(beside && { beside }), ...(o.theirs ? { theirs: true as const } : { theirs: undefined }) };
        if (!o.theirs) delete this.kept.finds[g.id]![id]!.theirs;
        out.push({ guide: g.id, page: id, name: page.name, opened: first, learned: readingsOf(add), better: !first && good > old!.good * 1.25 + 0.05 });
      }
    }
    if (out.some(n => n.opened || n.learned.length)) this.save();
    return out;
  }
  /** The visitor chooses another picture for a page, or writes a line under it. */
  plate(guide: string, page: string, picture: string, good = 0) { const f = this.kept.finds[guide]?.[page]; if (f) { f.plate = picture; f.good = good; this.save(); } }
  note(guide: string, page: string, note: string) { const f = this.kept.finds[guide]?.[page]; if (f) { if (note.trim()) f.note = note.trim().slice(0, 500); else delete f.note; this.save(); } }
  forget(guide: string, page?: string) { if (page) delete this.kept.finds[guide]?.[page]; else delete this.kept.finds[guide]; this.save(); }

  export(): string { return JSON.stringify(this.kept); }
  /** Joins a file to what is here: nothing is lost, the earlier first picture stays. Throws on anything that is not such a file. */
  import(text: string): number {
    if (text.length > 2e7) throw new RangeError('The file is too large'); const k = check(JSON.parse(text)); if (k.seed !== this.seed) throw new RangeError('This guide is of another universe'); let n = 0;
    for (const [g, pages] of Object.entries(k.finds)) for (const [id, f] of Object.entries(pages)) {
      const here = (this.kept.finds[g] ??= {}), old = here[id];
      if (!old) { here[id] = f; n++; continue; }
      const own = old.theirs && !f.theirs ? f : f.theirs && !old.theirs ? old : BigInt(f.at) < BigInt(old.at) ? f : old, note = old.note ?? f.note; here[id] = { ...own, got: old.got | f.got, ...(note && { note }) };
    }
    this.save(); return n;
  }
  private save() { this.kept.version = VERSION; this.store.set(KEY + this.seed, JSON.stringify(this.kept)); }
}
function comparable(p: Page, guides: readonly Guide[], sizes: ReadonlyMap<string, number>): string | undefined {
  if (!p.size) return undefined; let best: string | undefined, d = 7;
  for (const g of guides) if (g.layer === p.layer) for (const q of g.pages) { const s = sizes.get(q.id); if (!s || q.id === p.id) continue; const r = s > p.size ? s / p.size : p.size / s; if (r < d && r >= 1.5) { d = r; best = q.id; } }
  return best;
}
/** Files come from strangers: every field is looked at, and what is not known is dropped. */
export function check(x: unknown): Kept {
  const bad = (s: string): never => { throw new TypeError(`Not a guide: ${s}`); }, obj = (v: unknown, s: string) => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : bad(s), str = (v: unknown, s: string, most = LONG) => typeof v === 'string' && v.length <= most ? v : bad(s);
  const k = obj(x, 'no object'); if (k.format !== 1) bad('format'); const seed = str(k.seed, 'seed'), s = obj(k.settings ?? {}, 'settings'), finds: Kept['finds'] = Object.create(null) as Kept['finds']; let n = 0;
  for (const [g, pages] of Object.entries(obj(k.finds, 'finds'))) {
    const to: Record<string, Find> = Object.create(null) as Record<string, Find>; finds[str(g, 'guide')] = to;
    for (const [id, v] of Object.entries(obj(pages, 'pages'))) {
      if (++n > 200000) bad('too many'); const f = obj(v, 'find'), at = str(f.at, 'time', 40); if (!/^-?\d+$/.test(at)) bad('time'); const got = f.got; if (!Number.isInteger(got) || (got as number) < 0 || (got as number) >= 1 << READINGS.length) bad('readings');
      to[str(id, 'page')] = { name: str(f.name, 'name'), kind: str(f.kind, 'kind'), got: got as number, at, plate: str(f.plate, 'plate'), good: typeof f.good === 'number' && f.good >= 0 && f.good <= 1 ? f.good : 0, ...(typeof f.last === 'string' && /^-?\d{1,40}$/.test(f.last) && { last: f.last }), ...(typeof f.beside === 'string' && f.beside.length < LONG && { beside: f.beside }), ...(f.theirs === true && { theirs: true as const }), ...(typeof f.note === 'string' && { note: f.note.slice(0, 500) }) };
    }
  }
  return { format: 1, seed, version: Number.isInteger(k.version) ? k.version as number : 0, finds, settings: { on: s.on !== false, empty: s.empty === 'none' || s.empty === 'hint' ? s.empty : 'blank', voice: typeof s.voice === 'string' ? s.voice.slice(0, 20) : USUAL.voice, drawing: s.drawing === true } };
}
